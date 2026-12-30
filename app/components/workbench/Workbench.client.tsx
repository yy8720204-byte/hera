import { useStore } from '@nanostores/react';
import { motion, type HTMLMotionProps, type Variants } from 'framer-motion';
import { computed } from 'nanostores';
import { memo, useCallback, useEffect } from 'react';
import { toast } from 'react-toastify';
import {
  type OnChangeCallback as OnEditorChange,
  type OnScrollCallback as OnEditorScroll,
} from '~/components/editor/codemirror/CodeMirrorEditor';
import { IconButton } from '~/components/ui/IconButton';
import { PanelHeaderButton } from '~/components/ui/PanelHeaderButton';
import { Slider, type SliderOptions } from '~/components/ui/Slider';
import { workbenchStore, type WorkbenchViewType } from '~/lib/stores/workbench';
import { cubicEasingFn } from '~/utils/easings';
import { renderLogger } from '~/utils/logger';
import { EditorPanel } from './EditorPanel';
import { sandboxAvailable } from '~/lib/webcontainer';
import { Preview } from './Preview';

interface WorkspaceProps {
  chatStarted?: boolean;
  isStreaming?: boolean;
}

const viewTransition = { ease: cubicEasingFn };

const sliderOptions: SliderOptions<WorkbenchViewType> = {
  left: {
    value: 'code',
    text: 'Code',
  },
  right: {
    value: 'preview',
    text: 'Preview',
  },
};

const contentVariants = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
} satisfies Variants;

export const Workbench = memo(({ chatStarted, isStreaming }: WorkspaceProps) => {
  renderLogger.trace('Workbench');

  const hasPreview = useStore(computed(workbenchStore.previews, (previews) => previews.length > 0));
  const selectedFile = useStore(workbenchStore.selectedFile);
  const currentDocument = useStore(workbenchStore.currentDocument);
  const unsavedFiles = useStore(workbenchStore.unsavedFiles);
  const files = useStore(workbenchStore.files);
  const selectedView = useStore(workbenchStore.currentView);
  const logs = useStore(workbenchStore.agentLogs);

  const setSelectedView = (view: WorkbenchViewType) => {
    workbenchStore.currentView.set(view);
  };

  useEffect(() => {
    if (hasPreview) {
      workbenchStore.currentView.set('preview');
    }
  }, [hasPreview]);

  useEffect(() => {
    workbenchStore.setDocuments(files);
  }, [files]);

  const onEditorChange = useCallback<OnEditorChange>((update) => {
    workbenchStore.setCurrentDocumentContent(update.content);
  }, []);

  const onEditorScroll = useCallback<OnEditorScroll>((position) => {
    workbenchStore.setCurrentDocumentScrollPosition(position);
  }, []);

  const onFileSelect = useCallback((filePath: string | undefined) => {
    workbenchStore.setSelectedFile(filePath);
  }, []);

  const onFileSave = useCallback(() => {
    workbenchStore.saveCurrentDocument().catch(() => {
      toast.error('Failed to update file content');
    });
  }, []);

  const onFileReset = useCallback(() => {
    workbenchStore.resetCurrentDocument();
  }, []);

  const openBottomTab = (tab: 'terminal' | 'logs') => {
    workbenchStore.bottomPanelTab.set(tab);
    workbenchStore.toggleTerminal(true);

    if (selectedView !== 'code') {
      workbenchStore.currentView.set('code');
    }
  };

  if (!chatStarted) {
    return null;
  }

  return (
    <motion.div
      initial="initial"
      animate="animate"
      variants={contentVariants}
      className="h-full w-full min-w-0 min-h-0 flex flex-col bg-hera-elements-background-depth-2 overflow-hidden"
    >
      <div className="flex items-center gap-1 px-3 h-11 shrink-0 border-b border-hera-elements-borderColor bg-hera-elements-background-depth-2">
        <Slider selected={selectedView} options={sliderOptions} setSelected={setSelectedView} />
        <div className="flex-1" />
        <PanelHeaderButton
          className="mr-1 text-sm"
          onClick={() => openBottomTab('logs')}
          title="Open the agent activity log"
        >
          <div className="i-ph:list-checks" />
          Agent log
          {logs.length > 0 && (
            <span className="ml-1 text-[10px] px-1.5 py-0.5 rounded-full bg-hera-elements-item-backgroundActive leading-none">
              {logs.length}
            </span>
          )}
        </PanelHeaderButton>
        <PanelHeaderButton
          className="mr-1 text-sm"
          onClick={() => openBottomTab('terminal')}
          title="Toggle terminal (Ctrl/Cmd + J)"
        >
          <div className="i-ph:terminal" />
          Terminal
        </PanelHeaderButton>
        <IconButton
          icon="i-ph:x-circle"
          className="-mr-1"
          size="xl"
          title="Hide workspace panel"
          onClick={() => {
            workbenchStore.showWorkbench.set(false);
          }}
        />
      </div>
      {!sandboxAvailable && (
        <div className="px-3 py-2 text-xs border-b border-[#292929] bg-[#151515] text-amber-200/90 shrink-0">
          Sandbox unavailable on this device — live preview and terminal are disabled. Code, chat, file saving and ZIP
          export still work.
        </div>
      )}
      <div className="relative flex-1 min-h-0 overflow-hidden">
        <View
          initial={{ x: selectedView === 'code' ? 0 : '-100%' }}
          animate={{ x: selectedView === 'code' ? 0 : '-100%' }}
        >
          <EditorPanel
            editorDocument={currentDocument}
            isStreaming={isStreaming}
            selectedFile={selectedFile}
            files={files}
            unsavedFiles={unsavedFiles}
            onFileSelect={onFileSelect}
            onEditorScroll={onEditorScroll}
            onEditorChange={onEditorChange}
            onFileSave={onFileSave}
            onFileReset={onFileReset}
          />
        </View>
        <View
          initial={{ x: selectedView === 'preview' ? 0 : '100%' }}
          animate={{ x: selectedView === 'preview' ? 0 : '100%' }}
        >
          <Preview />
        </View>
      </div>
    </motion.div>
  );
});

interface ViewProps extends HTMLMotionProps<'div'> {
  children: JSX.Element;
}

const View = memo(({ children, ...props }: ViewProps) => {
  return (
    <motion.div className="absolute inset-0" transition={viewTransition} {...props}>
      {children}
    </motion.div>
  );
});
