import { useStore } from '@nanostores/react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Panel, PanelGroup, PanelResizeHandle, type ImperativePanelHandle } from 'react-resizable-panels';
import {
  CodeMirrorEditor,
  type EditorDocument,
  type EditorSettings,
  type OnChangeCallback as OnEditorChange,
  type OnSaveCallback as OnEditorSave,
  type OnScrollCallback as OnEditorScroll,
} from '~/components/editor/codemirror/CodeMirrorEditor';
import { IconButton } from '~/components/ui/IconButton';
import { PanelHeader } from '~/components/ui/PanelHeader';
import { PanelHeaderButton } from '~/components/ui/PanelHeaderButton';
import { shortcutEventEmitter } from '~/lib/hooks';
import type { FileMap } from '~/lib/stores/files';
import { themeStore } from '~/lib/stores/theme';
import { workbenchStore } from '~/lib/stores/workbench';
import { classNames } from '~/utils/classNames';
import { WORK_DIR } from '~/utils/constants';
import { renderLogger } from '~/utils/logger';
import { isMobile } from '~/utils/mobile';
import { AgentLog } from './AgentLog';
import { FileBreadcrumb } from './FileBreadcrumb';
import { FileTree } from './FileTree';
import { Terminal, type TerminalRef } from './terminal/Terminal';

interface EditorPanelProps {
  files?: FileMap;
  unsavedFiles?: Set<string>;
  editorDocument?: EditorDocument;
  selectedFile?: string | undefined;
  isStreaming?: boolean;
  onEditorChange?: OnEditorChange;
  onEditorScroll?: OnEditorScroll;
  onFileSelect?: (value?: string) => void;
  onFileSave?: OnEditorSave;
  onFileReset?: () => void;
}

const MAX_TERMINALS = 3;
const DEFAULT_TERMINAL_SIZE = 28;
const DEFAULT_EDITOR_SIZE = 100 - DEFAULT_TERMINAL_SIZE;

const editorSettings: EditorSettings = { tabSize: 2 };

export const EditorPanel = memo(
  ({
    files,
    unsavedFiles,
    editorDocument,
    selectedFile,
    isStreaming,
    onFileSelect,
    onEditorChange,
    onEditorScroll,
    onFileSave,
    onFileReset,
  }: EditorPanelProps) => {
    renderLogger.trace('EditorPanel');

    const theme = useStore(themeStore);
    const showTerminal = useStore(workbenchStore.showTerminal);
    const bottomTab = useStore(workbenchStore.bottomPanelTab);
    const logs = useStore(workbenchStore.agentLogs);

    const terminalRefs = useRef<Array<TerminalRef | null>>([]);
    const terminalPanelRef = useRef<ImperativePanelHandle>(null);
    const terminalToggledByShortcut = useRef(false);

    const [activeTerminal, setActiveTerminal] = useState(0);
    const [terminalCount, setTerminalCount] = useState(1);

    const activeFileSegments = useMemo(() => {
      if (!editorDocument) {
        return undefined;
      }

      return editorDocument.filePath.split('/');
    }, [editorDocument]);

    const activeFileUnsaved = useMemo(() => {
      return editorDocument !== undefined && unsavedFiles?.has(editorDocument.filePath);
    }, [editorDocument, unsavedFiles]);

    useEffect(() => {
      const unsubscribeFromEventEmitter = shortcutEventEmitter.on('toggleTerminal', () => {
        terminalToggledByShortcut.current = true;
      });

      const unsubscribeFromThemeStore = themeStore.subscribe(() => {
        for (const ref of Object.values(terminalRefs.current)) {
          ref?.reloadStyles();
        }
      });

      return () => {
        unsubscribeFromEventEmitter();
        unsubscribeFromThemeStore();
      };
    }, []);

    useEffect(() => {
      const { current: terminal } = terminalPanelRef;

      if (!terminal) {
        return;
      }

      const isCollapsed = terminal.isCollapsed();

      if (!showTerminal && !isCollapsed) {
        terminal.collapse();
      } else if (showTerminal && isCollapsed) {
        terminal.resize(DEFAULT_TERMINAL_SIZE);
      }

      terminalToggledByShortcut.current = false;
    }, [showTerminal]);

    const selectBottomTab = (tab: 'terminal' | 'logs') => {
      workbenchStore.bottomPanelTab.set(tab);

      if (terminalPanelRef.current?.isCollapsed()) {
        terminalPanelRef.current.expand();
      }

      workbenchStore.toggleTerminal(true);
    };

    const addTerminal = () => {
      if (terminalCount < MAX_TERMINALS) {
        setTerminalCount(terminalCount + 1);
        setActiveTerminal(terminalCount);
      }
    };

    return (
      <PanelGroup direction="vertical">
        <Panel defaultSize={showTerminal ? DEFAULT_EDITOR_SIZE : 100} minSize={20}>
          <PanelGroup direction="horizontal">
            <Panel defaultSize={20} minSize={10} collapsible>
              <div className="flex flex-col border-r border-hera-elements-borderColor h-full">
                <PanelHeader>
                  <div className="i-ph:tree-structure-duotone shrink-0" />
                  Files
                </PanelHeader>
                <FileTree
                  className="h-full"
                  files={files}
                  hideRoot
                  unsavedFiles={unsavedFiles}
                  rootFolder={WORK_DIR}
                  selectedFile={selectedFile}
                  onFileSelect={onFileSelect}
                />
              </div>
            </Panel>
            <PanelResizeHandle />
            <Panel className="flex flex-col" defaultSize={80} minSize={20}>
              <PanelHeader className="overflow-x-auto">
                {activeFileSegments?.length && (
                  <div className="flex items-center flex-1 text-sm">
                    <FileBreadcrumb pathSegments={activeFileSegments} files={files} onFileSelect={onFileSelect} />
                    {activeFileUnsaved && (
                      <div className="flex gap-1 ml-auto -mr-1.5">
                        <PanelHeaderButton onClick={onFileSave}>
                          <div className="i-ph:floppy-disk-duotone" />
                          Save
                        </PanelHeaderButton>
                        <PanelHeaderButton onClick={onFileReset}>
                          <div className="i-ph:clock-counter-clockwise-duotone" />
                          Reset
                        </PanelHeaderButton>
                      </div>
                    )}
                  </div>
                )}
              </PanelHeader>
              <div className="h-full flex-1 overflow-hidden">
                <CodeMirrorEditor
                  theme={theme}
                  editable={!isStreaming && editorDocument !== undefined}
                  settings={editorSettings}
                  doc={editorDocument}
                  autoFocusOnDocumentChange={!isMobile()}
                  onScroll={onEditorScroll}
                  onChange={onEditorChange}
                  onSave={onFileSave}
                />
              </div>
            </Panel>
          </PanelGroup>
        </Panel>
        <PanelResizeHandle />
        <Panel
          ref={terminalPanelRef}
          defaultSize={showTerminal ? DEFAULT_TERMINAL_SIZE : 0}
          minSize={12}
          collapsible
          onExpand={() => {
            if (!terminalToggledByShortcut.current) {
              workbenchStore.toggleTerminal(true);
            }
          }}
          onCollapse={() => {
            if (!terminalToggledByShortcut.current) {
              workbenchStore.toggleTerminal(false);
            }
          }}
        >
          <div className="h-full">
            <div className="bg-hera-elements-terminals-background h-full flex flex-col">
              <div className="flex items-center bg-hera-elements-background-depth-2 border-y border-hera-elements-borderColor gap-1.5 min-h-[36px] p-1.5">
                <button
                  type="button"
                  className={classNames(
                    'flex items-center text-xs cursor-pointer gap-1.5 px-3 py-1.5 h-full whitespace-nowrap rounded-full border-0',
                    {
                      'bg-hera-elements-terminals-buttonBackground text-hera-elements-textPrimary':
                        bottomTab === 'terminal',
                      'bg-transparent text-hera-elements-textSecondary hover:text-hera-elements-textPrimary':
                        bottomTab !== 'terminal',
                    },
                  )}
                  onClick={() => selectBottomTab('terminal')}
                >
                  <div className="i-ph:terminal-window-duotone text-base" />
                  Terminal
                </button>
                <button
                  type="button"
                  className={classNames(
                    'flex items-center text-xs cursor-pointer gap-1.5 px-3 py-1.5 h-full whitespace-nowrap rounded-full border-0',
                    {
                      'bg-hera-elements-terminals-buttonBackground text-hera-elements-textPrimary':
                        bottomTab === 'logs',
                      'bg-transparent text-hera-elements-textSecondary hover:text-hera-elements-textPrimary':
                        bottomTab !== 'logs',
                    },
                  )}
                  onClick={() => selectBottomTab('logs')}
                >
                  <div className="i-ph:list-checks text-base" />
                  Agent log
                  {logs.length > 0 && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-hera-elements-item-backgroundActive leading-none">
                      {logs.length}
                    </span>
                  )}
                </button>

                {bottomTab === 'terminal' ? (
                  <>
                    <div className="w-px h-4 bg-hera-elements-borderColor mx-1" />
                    {Array.from({ length: terminalCount }, (_, index) => {
                      const isActive = activeTerminal === index;

                      return (
                        <button
                          key={index}
                          className={classNames(
                            'text-xs cursor-pointer px-2.5 py-1.5 whitespace-nowrap rounded-md border-0',
                            {
                              'bg-hera-elements-background-depth-3 text-hera-elements-textPrimary': isActive,
                              'bg-transparent text-hera-elements-textSecondary hover:bg-hera-elements-terminals-buttonBackground':
                                !isActive,
                            },
                          )}
                          onClick={() => setActiveTerminal(index)}
                        >
                          {terminalCount > 1 ? `Shell ${index + 1}` : 'Shell'}
                        </button>
                      );
                    })}
                    {terminalCount < MAX_TERMINALS && <IconButton icon="i-ph:plus" size="md" onClick={addTerminal} />}
                  </>
                ) : (
                  <span className="text-[11px] text-hera-elements-textTertiary ml-1">
                    Commands, file operations and tool results
                  </span>
                )}

                <div className="ml-auto flex items-center gap-1">
                  {bottomTab === 'logs' && logs.length > 0 && (
                    <button
                      type="button"
                      className="text-[11px] px-2.5 py-1 rounded-md bg-transparent border-0 text-hera-elements-textSecondary hover:text-hera-elements-textPrimary cursor-pointer"
                      onClick={() => workbenchStore.clearAgentLogs()}
                    >
                      Clear
                    </button>
                  )}
                  <IconButton
                    icon="i-ph:caret-down"
                    title="Collapse panel"
                    size="md"
                    onClick={() => workbenchStore.toggleTerminal(false)}
                  />
                </div>
              </div>

              <div className={classNames('flex-1 min-h-0', { hidden: bottomTab !== 'terminal' })}>
                {Array.from({ length: terminalCount }, (_, index) => {
                  const isActive = activeTerminal === index;

                  return (
                    <Terminal
                      key={index}
                      className={classNames('h-full overflow-hidden', {
                        hidden: !isActive,
                      })}
                      ref={(ref) => {
                        terminalRefs.current[index] = ref;
                      }}
                      onTerminalReady={(terminal) => workbenchStore.attachTerminal(terminal)}
                      onTerminalResize={(cols, rows) => workbenchStore.onTerminalResize(cols, rows)}
                      theme={theme}
                    />
                  );
                })}
              </div>
              <div className={classNames('flex-1 min-h-0', { hidden: bottomTab !== 'logs' })}>
                <AgentLog />
              </div>
            </div>
          </div>
        </Panel>
      </PanelGroup>
    );
  },
);
