import type { WebContainer } from '@webcontainer/api';
import { map, type MapStore } from 'nanostores';
import * as nodePath from 'path-browserify';
import type { BoltAction } from '~/types/actions';
import { createScopedLogger } from '~/utils/logger';
import { unreachable } from '~/utils/unreachable';
import type { ActionCallbackData } from './message-parser';

const logger = createScopedLogger('ActionRunner');

export type ActionStatus = 'pending' | 'running' | 'complete' | 'aborted' | 'failed';

export type BaseActionState = BoltAction & {
  status: Exclude<ActionStatus, 'failed'>;
  abort: () => void;
  executed: boolean;
  abortSignal: AbortSignal;
  output?: string;
  exitCode?: number | null;
  longRunning?: boolean;
};

export type FailedActionState = BoltAction &
  Omit<BaseActionState, 'status'> & {
    status: Extract<ActionStatus, 'failed'>;
    error: string;
  };

export type ActionState = BaseActionState | FailedActionState;

type BaseActionUpdate = Partial<
  Pick<BaseActionState, 'status' | 'abort' | 'executed' | 'output' | 'exitCode' | 'longRunning'>
>;

export type ActionStateUpdate =
  | BaseActionUpdate
  | (Omit<BaseActionUpdate, 'status'> & { status: 'failed'; error: string });

type ActionsMap = MapStore<Record<string, ActionState>>;

export interface AgentLogEntry {
  id: string;
  type: 'command' | 'output' | 'error' | 'info' | 'file' | 'tool';
  text: string;
  actionId?: string;
  createdAt: number;
}

export interface ProjectFileSnapshot {
  path: string;
  content: string;
  isBinary: boolean;
}

export interface ActionRunnerCallbacks {
  onLog?: (entry: Omit<AgentLogEntry, 'id' | 'createdAt'>) => void;
  getProjectFiles?: () => ProjectFileSnapshot[];
}

const MAX_SHELL_OUTPUT = 40_000;
const COMMAND_TIMEOUT_MS = 180_000;
const DEV_SERVER_GRACE_MS = 9_000;

const LONG_RUNNING_PATTERN =
  /(^|[;&|]\s*)(npm\s+(run\s+)?(dev|start)|pnpm\s+(run\s+)?(dev|start)|yarn\s+(dev|start)|bun\s+(run\s+)?(dev|start)|npx\s+(vite|next\s+dev|serve|remix)|vite(\s|$)|next\s+dev|nuxt\s+dev|astro\s+dev|remix\s+vite:dev|http-server|serve(\s|$)|node\s+\S*(server|index|app)\.(js|mjs|cjs))(\s|$|[;&|])/;

const ANSI_PATTERN = /\u001B\[[0-?]*[ -/]*[@-~]|\u001B\][^\u0007]*\u0007/g;

export function stripAnsi(value: string): string {
  return value.replace(ANSI_PATTERN, '');
}

export function isLongRunningCommand(command: string): boolean {
  return LONG_RUNNING_PATTERN.test(command.trim());
}

/** Normalizes an agent-supplied path and rejects anything that could escape the project workspace. */
export function sanitizeActionPath(filePath: string): string {
  const normalized = (filePath || '').replace(/\\/g, '/').replace(/^\.\//, '').trim();

  if (!normalized || normalized.startsWith('/') || normalized.includes('\0')) {
    throw new Error(`Invalid file path: "${filePath}"`);
  }

  const segments = normalized.split('/');

  if (segments.some((segment) => segment === '..' || segment === '.')) {
    throw new Error(`Invalid file path: "${filePath}"`);
  }

  return segments.filter(Boolean).join('/');
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<{ timedOut: true } | { timedOut: false; value: T }> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve({ timedOut: true }), ms);

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve({ timedOut: false, value });
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

export class ActionRunner {
  #webcontainer: Promise<WebContainer>;
  #currentExecutionPromise: Promise<void> = Promise.resolve();
  #abortRequested = false;
  #callbacks: ActionRunnerCallbacks;

  actions: ActionsMap = map({});

  constructor(webcontainerPromise: Promise<WebContainer>, callbacks: ActionRunnerCallbacks = {}) {
    this.#webcontainer = webcontainerPromise;
    this.#callbacks = callbacks;
  }

  addAction(data: ActionCallbackData) {
    const { actionId } = data;

    const actions = this.actions.get();
    const action = actions[actionId];

    if (action) {
      // action already added
      return;
    }

    const abortController = new AbortController();

    this.actions.setKey(actionId, {
      ...data.action,
      status: 'pending',
      executed: false,
      abort: () => {
        abortController.abort();
        this.#updateAction(actionId, { status: 'aborted' });
      },
      abortSignal: abortController.signal,
    });

    this.#currentExecutionPromise.then(() => {
      const current = this.actions.get()[actionId];

      if (current && current.status === 'pending') {
        this.#updateAction(actionId, { status: 'running' });
      }
    });
  }

  async runAction(data: ActionCallbackData) {
    const { actionId } = data;
    const action = this.actions.get()[actionId];

    if (!action) {
      unreachable(`Action ${actionId} not found`);
    }

    if (action.executed) {
      return;
    }

    this.#updateAction(actionId, { ...action, ...data.action, executed: true });

    this.#currentExecutionPromise = this.#currentExecutionPromise
      .then(() => {
        return this.#executeAction(actionId, data);
      })
      .catch((error) => {
        logger.error('Action failed:', error);
      });
  }

  /** Records an action from restored chat history as already completed, without executing it. */
  hydrateAction(data: ActionCallbackData) {
    const { actionId } = data;
    const actions = this.actions.get();

    if (actions[actionId]) {
      return;
    }

    this.actions.setKey(actionId, {
      ...data.action,
      status: 'complete',
      executed: true,
      abort: () => undefined,
      abortSignal: new AbortController().signal,
    });
  }

  /** Aborts every pending and running action and kills any spawned processes. */
  abortAll() {
    this.#abortRequested = true;

    const actions = this.actions.get();

    for (const [actionId, action] of Object.entries(actions)) {
      if (action.status === 'pending' || action.status === 'running') {
        action.abort();

        if (action.status === 'running') {
          this.#updateAction(actionId, { status: 'aborted' });
        }
      }
    }

    this.#callbacks.onLog?.({ type: 'info', text: 'All running agent actions were aborted by the user.' });
  }

  /** True while any action is pending or running. */
  hasActiveActions(): boolean {
    return Object.values(this.actions.get()).some(
      (action) => action.status === 'pending' || action.status === 'running',
    );
  }

  getActionStates(): ActionState[] {
    return Object.values(this.actions.get());
  }

  async #executeAction(actionId: string, data?: ActionCallbackData) {
    const action = this.actions.get()[actionId];

    if (!action) {
      return;
    }

    if (action.abortSignal.aborted) {
      this.#updateAction(actionId, { status: 'aborted' });

      return;
    }

    this.#updateAction(actionId, { status: 'running' });

    try {
      switch (action.type) {
        case 'shell': {
          await this.#runShellAction(actionId, action);
          break;
        }
        case 'file': {
          await this.#runFileAction(actionId, action);
          break;
        }
        case 'delete': {
          await this.#runDeleteAction(actionId, action);
          break;
        }
        case 'read': {
          await this.#runReadAction(actionId, action);
          break;
        }
        case 'search': {
          await this.#runSearchAction(actionId, action);
          break;
        }
        default: {
          throw new Error(`Unsupported action type: ${(data?.action as any)?.type || 'unknown'}`);
        }
      }

      this.#updateAction(actionId, { status: action.abortSignal.aborted ? 'aborted' : 'complete' });
    } catch (error: any) {
      if (action.abortSignal.aborted) {
        this.#updateAction(actionId, { status: 'aborted' });

        return;
      }

      const message = error?.message || 'Action failed';
      this.#callbacks.onLog?.({ type: 'error', text: message, actionId });
      this.#updateAction(actionId, { status: 'failed', error: message });

      // Do not rethrow as unhandled; the failed state is consumed by the feedback loop.
      logger.error(`Action ${actionId} failed: ${message}`);
    }
  }

  async #runShellAction(actionId: string, action: ActionState) {
    if (action.type !== 'shell') {
      unreachable('Expected shell action');
    }

    const command = action.content.trim();

    if (!command) {
      return;
    }

    const webcontainer = await this.#webcontainer;
    const longRunning = isLongRunningCommand(command);

    this.#callbacks.onLog?.({ type: 'command', text: `$ ${command}` });
    this.#callbacks.onLog?.({
      type: 'info',
      text: longRunning ? 'Starting long-running process (dev server)...' : 'Running command...',
    });

    const process = await webcontainer.spawn('jsh', ['-c', command], {
      env: { npm_config_yes: 'true', CI: '1', NO_COLOR: '1' },
    });

    let output = '';
    let outputSinceLastCheck = '';
    let exitCode: number | null = null;
    let finished = false;

    const kill = () => {
      try {
        process.kill();
      } catch {
        // process already exited
      }
    };

    action.abortSignal.addEventListener('abort', kill);

    const reader = process.output
      .pipeTo(
        new WritableStream({
          write: (data) => {
            const text = stripAnsi(String(data));

            if (!text) {
              return;
            }

            output = (output + text).slice(-MAX_SHELL_OUTPUT);
            outputSinceLastCheck = (outputSinceLastCheck + text).slice(-4_000);
            this.#callbacks.onLog?.({ type: 'output', text });
          },
        }),
      )
      .catch(() => undefined);

    const exitPromise = process.exit.then((code) => {
      finished = true;
      exitCode = code;

      return code;
    });

    try {
      if (longRunning) {
        const devReadyPattern =
          /(Local:\s*https?:\/\/|ready in \d+|server (is )?(running|listening)|Listening on|started server)/i;
        const startedAt = Date.now();

        while (!finished && !action.abortSignal.aborted && Date.now() - startedAt < DEV_SERVER_GRACE_MS) {
          if (devReadyPattern.test(outputSinceLastCheck)) {
            break;
          }

          await new Promise((resolve) => setTimeout(resolve, 200));
        }

        if (!finished && !action.abortSignal.aborted) {
          // Dev server is up and intentionally stays alive; don't block the action queue.
          const lastOutput = output.trim().slice(-6000);
          this.#setActionOutput(actionId, lastOutput, null, true);

          return;
        }

        if (finished && exitCode !== 0) {
          throw new Error(`Command failed with exit code ${exitCode}`);
        }

        return;
      }

      const result = await withTimeout(exitPromise, COMMAND_TIMEOUT_MS);

      if (result.timedOut) {
        kill();

        // Give the process a moment to die, then continue.
        await Promise.race([exitPromise.catch(() => undefined), new Promise((resolve) => setTimeout(resolve, 1500))]);
        throw new Error(`Command timed out after ${Math.round(COMMAND_TIMEOUT_MS / 1000)}s and was terminated.`);
      }

      await reader;

      const trimmed = output.trim();

      if (exitCode !== 0) {
        const tail = trimmed.slice(-3000);
        throw new Error(`Command failed with exit code ${exitCode}${tail ? `\n${tail}` : ''}`);
      }

      this.#setActionOutput(actionId, trimmed.slice(-6000), exitCode, false);
    } finally {
      action.abortSignal.removeEventListener('abort', kill);
    }
  }

  #setActionOutput(actionId: string, output: string, exitCode: number | null, longRunning: boolean) {
    this.#updateAction(actionId, { output, exitCode, longRunning });
  }

  async #runFileAction(actionId: string, action: ActionState) {
    if (action.type !== 'file') {
      unreachable('Expected file action');
    }

    const webcontainer = await this.#webcontainer;
    const filePath = sanitizeActionPath(action.filePath);
    let folder = nodePath.dirname(filePath);

    folder = folder.replace(/\/+$/g, '');

    if (folder !== '.') {
      await webcontainer.fs.mkdir(folder, { recursive: true });
    }

    await webcontainer.fs.writeFile(filePath, action.content);
    this.#callbacks.onLog?.({ type: 'file', text: `Wrote ${filePath} (${action.content.length} chars)` });
    logger.debug(`File written ${filePath}`);
  }

  async #runDeleteAction(actionId: string, action: ActionState) {
    if (action.type !== 'delete') {
      unreachable('Expected delete action');
    }

    const webcontainer = await this.#webcontainer;
    const filePath = sanitizeActionPath(action.filePath);

    await webcontainer.fs.rm(filePath, { force: true, recursive: true });
    this.#callbacks.onLog?.({ type: 'file', text: `Deleted ${filePath}` });
  }

  async #runReadAction(actionId: string, action: ActionState) {
    if (action.type !== 'read') {
      unreachable('Expected read action');
    }

    const webcontainer = await this.#webcontainer;
    const filePath = sanitizeActionPath(action.filePath);

    try {
      const content = await webcontainer.fs.readFile(filePath, 'utf-8');
      const truncated = content.length > 40_000 ? `${content.slice(0, 40_000)}\n...[truncated]` : content;
      this.#updateAction(actionId, { output: `File: ${filePath}\n\`\`\`\n${truncated}\n\`\`\`` });
      this.#callbacks.onLog?.({ type: 'tool', text: `Read ${filePath} (${content.length} chars)` });
    } catch {
      this.#updateAction(actionId, { output: `File not found or unreadable: ${filePath}` });
      this.#callbacks.onLog?.({ type: 'tool', text: `Read failed: ${filePath}` });
    }
  }

  async #runSearchAction(actionId: string, action: ActionState) {
    if (action.type !== 'search') {
      unreachable('Expected search action');
    }

    const query = (action.query || '').trim();

    if (!query) {
      this.#updateAction(actionId, { output: 'Search failed: empty query.' });
      return;
    }

    const files = this.#callbacks.getProjectFiles?.() || [];
    const needle = query.toLowerCase();
    const matches: string[] = [];
    const maxMatches = 60;

    outer: for (const file of files) {
      if (file.isBinary) {
        continue;
      }

      const lines = file.content.split('\n');

      for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
        if (lines[lineIndex].toLowerCase().includes(needle)) {
          matches.push(`${file.path}:${lineIndex + 1}: ${lines[lineIndex].trim().slice(0, 200)}`);

          if (matches.length >= maxMatches) {
            break outer;
          }
        }
      }
    }

    this.#updateAction(actionId, {
      output:
        matches.length > 0
          ? `Search results for "${query}" (${matches.length}):\n${matches.join('\n')}`
          : `No matches found for "${query}".`,
    });
    this.#callbacks.onLog?.({ type: 'tool', text: `Searched "${query}" — ${matches.length} match(es)` });
  }

  #updateAction(id: string, newState: ActionStateUpdate) {
    const actions = this.actions.get();

    this.actions.setKey(id, { ...actions[id], ...newState });
  }
}
