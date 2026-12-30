import { atom, map, type MapStore, type ReadableAtom, type WritableAtom } from 'nanostores';
import * as nodePath from 'path-browserify';
import type { EditorDocument, ScrollPosition } from '~/components/editor/codemirror/CodeMirrorEditor';
import {
  ActionRunner,
  type ActionState,
  type AgentLogEntry,
  type ProjectFileSnapshot,
} from '~/lib/runtime/action-runner';
import type { ActionCallbackData, ArtifactCallbackData } from '~/lib/runtime/message-parser';
import { webcontainer } from '~/lib/webcontainer';
import type { ITerminal } from '~/types/terminal';
import { WORK_DIR } from '~/utils/constants';
import { isIgnoredProjectPath, MAX_PROJECT_FILE_BYTES, relativeProjectPath } from '~/utils/projectFiles';
import { unreachable } from '~/utils/unreachable';
import { EditorStore } from './editor';
import { FilesStore, type FileMap } from './files';
import { PreviewsStore } from './previews';
import { TerminalStore } from './terminal';

export interface ArtifactState {
  id: string;
  title: string;
  closed: boolean;
  runner: ActionRunner;
}

export type ArtifactUpdateState = Pick<ArtifactState, 'title' | 'closed'>;

type Artifacts = MapStore<Record<string, ArtifactState>>;

export type WorkbenchViewType = 'code' | 'preview';

export interface WorkspaceFileInput {
  path: string;
  content: string;
  isBinary?: boolean;
}

const MAX_LOG_ENTRIES = 600;
let logSequence = 0;

export class WorkbenchStore {
  #previewsStore = new PreviewsStore(webcontainer);
  #filesStore = new FilesStore(webcontainer);
  #editorStore = new EditorStore(this.#filesStore);
  #terminalStore = new TerminalStore(webcontainer);

  artifacts: Artifacts = import.meta.hot?.data.artifacts ?? map({});
  agentLogs: WritableAtom<AgentLogEntry[]> = atom<AgentLogEntry[]>([]);

  showWorkbench: WritableAtom<boolean> = import.meta.hot?.data.showWorkbench ?? atom(false);
  currentView: WritableAtom<WorkbenchViewType> = import.meta.hot?.data.currentView ?? atom('code');
  bottomPanelTab: WritableAtom<'terminal' | 'logs'> = atom<'terminal' | 'logs'>('terminal');
  unsavedFiles: WritableAtom<Set<string>> = import.meta.hot?.data.unsavedFiles ?? atom(new Set<string>());
  modifiedFiles = new Set<string>();
  artifactIdList: string[] = [];

  constructor() {
    if (import.meta.hot) {
      import.meta.hot.data.artifacts = this.artifacts;
      import.meta.hot.data.unsavedFiles = this.unsavedFiles;
      import.meta.hot.data.showWorkbench = this.showWorkbench;
      import.meta.hot.data.currentView = this.currentView;
    }
  }

  get previews() {
    return this.#previewsStore.previews;
  }

  get files() {
    return this.#filesStore.files;
  }

  get currentDocument(): ReadableAtom<EditorDocument | undefined> {
    return this.#editorStore.currentDocument;
  }

  get selectedFile(): ReadableAtom<string | undefined> {
    return this.#editorStore.selectedFile;
  }

  get firstArtifact(): ArtifactState | undefined {
    return this.#getArtifact(this.artifactIdList[0]);
  }

  get filesCount(): number {
    return this.#filesStore.filesCount;
  }

  get showTerminal() {
    return this.#terminalStore.showTerminal;
  }

  toggleTerminal(value?: boolean) {
    this.#terminalStore.toggleTerminal(value);
  }

  attachTerminal(terminal: ITerminal) {
    this.#terminalStore.attachTerminal(terminal);
  }

  onTerminalResize(cols: number, rows: number) {
    this.#terminalStore.onTerminalResize(cols, rows);
  }

  /* ----------------------------- Agent logs ----------------------------- */

  appendAgentLog(entry: Omit<AgentLogEntry, 'id' | 'createdAt'>) {
    const next: AgentLogEntry = { ...entry, id: `log-${++logSequence}`, createdAt: Date.now() };
    const current = this.agentLogs.get();
    const updated = [...current, next];

    this.agentLogs.set(updated.length > MAX_LOG_ENTRIES ? updated.slice(updated.length - MAX_LOG_ENTRIES) : updated);
  }

  clearAgentLogs() {
    this.agentLogs.set([]);
  }

  /* --------------------------- Project files sync ----------------------- */

  /** Returns all live project text files keyed by workspace-relative path. */
  getProjectFiles(): ProjectFileSnapshot[] {
    const files = this.#filesStore.files.get();
    const result: ProjectFileSnapshot[] = [];

    for (const [fullPath, dirent] of Object.entries(files)) {
      if (!dirent || dirent.type !== 'file') {
        continue;
      }

      const path = relativeProjectPath(fullPath, WORK_DIR);

      if (isIgnoredProjectPath(path)) {
        continue;
      }

      result.push({ path, content: dirent.isBinary ? '' : dirent.content, isBinary: dirent.isBinary });
    }

    return result.sort((a, b) => a.path.localeCompare(b.path));
  }

  /** Files eligible for persistence/export: text files within size limits. */
  getSyncableFiles(): WorkspaceFileInput[] {
    return this.getProjectFiles()
      .filter((file) => !file.isBinary && new TextEncoder().encode(file.content).length <= MAX_PROJECT_FILE_BYTES)
      .map((file) => ({ path: file.path, content: file.content, isBinary: false }));
  }

  /** Clears transient workspace state when switching projects. */
  resetForProject() {
    this.artifacts.set({});
    this.artifactIdList = [];
    this.clearAgentLogs();
    this.unsavedFiles.set(new Set());
    this.#editorStore.selectedFile.set(undefined);
    this.#editorStore.documents.set({});
    this.#filesStore.getFileModifications();
    this.modifiedFiles.clear();
    this.showWorkbench.set(false);
    this.currentView.set('code');
  }

  /** Writes persisted project files into the WebContainer after clearing the workspace directory. */
  async loadProjectIntoWorkspace(files: WorkspaceFileInput[]) {
    const container = await webcontainer;

    this.resetForProject();

    try {
      const existing = await container.fs.readdir(WORK_DIR);

      for (const entry of existing) {
        await container.fs
          .rm(nodePath.posix.join(WORK_DIR, entry), { recursive: true, force: true })
          .catch(() => undefined);
      }
    } catch {
      // Directory may not exist yet on a fresh container.
    }

    for (const file of files) {
      if (file.isBinary || isIgnoredProjectPath(file.path)) {
        continue;
      }

      const target = nodePath.posix.join(WORK_DIR, file.path);
      const folder = nodePath.posix.dirname(target);

      if (folder && folder !== WORK_DIR) {
        await container.fs.mkdir(folder, { recursive: true }).catch(() => undefined);
      }

      await container.fs.writeFile(target, file.content ?? '');
    }

    if (files.length === 0) {
      await container.fs.mkdir(WORK_DIR, { recursive: true }).catch(() => undefined);
    }
  }

  /* ----------------------------- Artifacts ------------------------------ */

  setDocuments(files: FileMap) {
    this.#editorStore.setDocuments(files);

    if (this.#filesStore.filesCount > 0 && this.currentDocument.get() === undefined) {
      for (const [filePath, dirent] of Object.entries(files)) {
        if (dirent?.type === 'file') {
          this.setSelectedFile(filePath);
          break;
        }
      }
    }
  }

  setShowWorkbench(show: boolean) {
    this.showWorkbench.set(show);
  }

  setCurrentDocumentContent(newContent: string) {
    const filePath = this.currentDocument.get()?.filePath;

    if (!filePath) {
      return;
    }

    const originalContent = this.#filesStore.getFile(filePath)?.content;
    const unsavedChanges = originalContent !== undefined && originalContent !== newContent;

    this.#editorStore.updateFile(filePath, newContent);

    const currentDocument = this.currentDocument.get();

    if (currentDocument) {
      const previousUnsavedFiles = this.unsavedFiles.get();

      if (unsavedChanges && previousUnsavedFiles.has(currentDocument.filePath)) {
        return;
      }

      const newUnsavedFiles = new Set(previousUnsavedFiles);

      if (unsavedChanges) {
        newUnsavedFiles.add(currentDocument.filePath);
      } else {
        newUnsavedFiles.delete(currentDocument.filePath);
      }

      this.unsavedFiles.set(newUnsavedFiles);
    }
  }

  setCurrentDocumentScrollPosition(position: ScrollPosition) {
    const editorDocument = this.currentDocument.get();

    if (!editorDocument) {
      return;
    }

    this.#editorStore.updateScrollPosition(editorDocument.filePath, position);
  }

  setSelectedFile(filePath: string | undefined) {
    this.#editorStore.setSelectedFile(filePath);
  }

  async saveFile(filePath: string) {
    const documents = this.#editorStore.documents.get();
    const document = documents[filePath];

    if (document === undefined) {
      return;
    }

    await this.#filesStore.saveFile(filePath, document.value);

    const newUnsavedFiles = new Set(this.unsavedFiles.get());
    newUnsavedFiles.delete(filePath);

    this.unsavedFiles.set(newUnsavedFiles);
  }

  async saveCurrentDocument() {
    const currentDocument = this.currentDocument.get();

    if (currentDocument === undefined) {
      return;
    }

    await this.saveFile(currentDocument.filePath);
  }

  resetCurrentDocument() {
    const currentDocument = this.currentDocument.get();

    if (currentDocument === undefined) {
      return;
    }

    const { filePath } = currentDocument;
    const file = this.#filesStore.getFile(filePath);

    if (!file) {
      return;
    }

    this.setCurrentDocumentContent(file.content);
  }

  async saveAllFiles() {
    for (const filePath of this.unsavedFiles.get()) {
      await this.saveFile(filePath);
    }
  }

  getFileModifcations() {
    return this.#filesStore.getFileModifications();
  }

  resetAllFileModifications() {
    this.#filesStore.resetFileModifications();
  }

  /** Creates a new empty file through the WebContainer filesystem (which updates the file tree via the watcher). */
  async createFile(relativePath: string, content = '') {
    const container = await webcontainer;
    const clean = relativePath.replace(/^\.?\//, '').trim();

    if (!clean || clean.split('/').some((segment) => segment === '..' || segment === '')) {
      throw new Error('Enter a valid relative file path.');
    }

    const target = nodePath.posix.join(WORK_DIR, clean);
    const folder = nodePath.posix.dirname(target);

    if (folder !== WORK_DIR) {
      await container.fs.mkdir(folder, { recursive: true });
    }

    await container.fs.writeFile(target, content);
    this.setSelectedFile(target);
  }

  async deleteFile(fullPath: string) {
    const container = await webcontainer;

    if (!fullPath.startsWith(`${WORK_DIR}/`)) {
      throw new Error('Invalid file path.');
    }

    await container.fs.rm(fullPath, { recursive: true, force: true });

    if (this.selectedFile.get() === fullPath) {
      this.setSelectedFile(undefined);
    }
  }

  async renameFile(fullPath: string, newRelativePath: string) {
    const container = await webcontainer;
    const clean = newRelativePath.replace(/^\.?\//, '').trim();

    if (!clean || clean.split('/').some((segment) => segment === '..' || segment === '')) {
      throw new Error('Enter a valid relative file path.');
    }

    const target = nodePath.posix.join(WORK_DIR, clean);

    if (target === fullPath) {
      return;
    }

    await container.fs.rename(fullPath, target);
    this.setSelectedFile(target);
  }

  /* ----------------------------- Feedback loop -------------------------- */

  getRunner(messageId: string): ActionRunner | undefined {
    return this.#getArtifact(messageId)?.runner;
  }

  async waitForActionsToSettle(messageId: string, timeoutMs = 180_000): Promise<void> {
    const runner = this.getRunner(messageId);

    if (!runner) {
      return;
    }

    const startedAt = Date.now();

    // Give React a tick to add actions that were parsed right at the end of the stream.
    await new Promise((resolve) => setTimeout(resolve, 250));

    while (runner.hasActiveActions() && Date.now() - startedAt < timeoutMs) {
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }

  /**
   * Builds a structured feedback message for the agent from tool results / failures of an artifact,
   * or returns null when there is nothing actionable to send back.
   */
  buildAgentFeedback(messageId: string): string | null {
    const artifact = this.#getArtifact(messageId);

    if (!artifact) {
      return null;
    }

    const actions: ActionState[] = artifact.runner.getActionStates();

    if (actions.length === 0) {
      return null;
    }

    const lines: string[] = [];
    const errorPattern =
      /\b(error|failed|failure|cannot find|can't find|not found|is not defined|module not found|syntaxerror|typeerror|referenceerror|eaddrinuse|eacces|command not found|unexpected|exception)\b/i;

    for (const action of actions) {
      if (action.type === 'read' || action.type === 'search') {
        if (action.status === 'complete' || action.status === 'failed') {
          const result = action.output || (action.status === 'failed' ? action.error : '') || 'No result.';
          lines.push(`[${action.type}] ${result}`);
        }

        continue;
      }

      if (action.status === 'failed') {
        if (action.type === 'shell') {
          lines.push(
            `[shell] \`${action.content.trim().split('\n')[0].slice(0, 160)}\` FAILED:\n${(action.error || action.output || 'Unknown error').slice(0, 3500)}`,
          );
        } else if (action.type === 'file' || action.type === 'delete') {
          lines.push(`[${action.type}] ${action.filePath} FAILED: ${action.error || 'Unknown error'}`);
        }

        continue;
      }

      if (action.type === 'shell' && action.status === 'complete') {
        const output = action.output || '';

        if (action.longRunning && errorPattern.test(output.slice(-2500))) {
          lines.push(`[dev server] Output reported possible errors:\n${output.slice(-2500)}`);
        }
      }
    }

    if (lines.length === 0) {
      return null;
    }

    const body = lines.join('\n\n').slice(0, 12_000);

    return `[HERA_AGENT_FEEDBACK]\nExecution results from your previous actions:\n\n${body}\n\nContinue: fix any errors, complete missing work, or (if everything is correct) give the final summary of changed files and remaining issues. Use another <heraArtifact> only if further changes are needed.`;
  }

  abortAllActions() {
    for (const artifact of Object.values(this.artifacts.get())) {
      artifact.runner.abortAll();
    }
  }

  addArtifact({ messageId, title, id }: ArtifactCallbackData) {
    const artifact = this.#getArtifact(messageId);

    if (artifact) {
      return;
    }

    if (!this.artifactIdList.includes(messageId)) {
      this.artifactIdList.push(messageId);
    }

    this.artifacts.setKey(messageId, {
      id,
      title,
      closed: false,
      runner: new ActionRunner(webcontainer, {
        onLog: (entry) => this.appendAgentLog(entry),
        getProjectFiles: () => this.getProjectFiles(),
      }),
    });
  }

  updateArtifact({ messageId }: ArtifactCallbackData, state: Partial<ArtifactUpdateState>) {
    const artifact = this.#getArtifact(messageId);

    if (!artifact) {
      return;
    }

    this.artifacts.setKey(messageId, { ...artifact, ...state });
  }

  async addAction(data: ActionCallbackData) {
    const { messageId } = data;

    const artifact = this.#getArtifact(messageId);

    if (!artifact) {
      unreachable('Artifact not found');
    }

    artifact.runner.addAction(data);
  }

  async runAction(data: ActionCallbackData) {
    const { messageId } = data;

    const artifact = this.#getArtifact(messageId);

    if (!artifact) {
      unreachable('Artifact not found');
    }

    artifact.runner.runAction(data);
  }

  /** Records an action parsed from restored history as completed without running it against the workspace. */
  addHistoricalAction(data: ActionCallbackData) {
    const artifact = this.#getArtifact(data.messageId);

    if (!artifact) {
      return;
    }

    artifact.runner.hydrateAction(data);
  }

  #getArtifact(id: string) {
    const artifacts = this.artifacts.get();
    return artifacts[id];
  }
}

export const workbenchStore = new WorkbenchStore();
