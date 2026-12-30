import { useStore } from '@nanostores/react';
import { AnimatePresence, motion } from 'framer-motion';
import { computed } from 'nanostores';
import { memo, useEffect, useRef, useState } from 'react';
import { createHighlighter, type BundledLanguage, type BundledTheme, type HighlighterGeneric } from 'shiki';
import type { ActionState } from '~/lib/runtime/action-runner';
import { workbenchStore, type ArtifactState } from '~/lib/stores/workbench';
import { classNames } from '~/utils/classNames';
import { cubicEasingFn } from '~/utils/easings';

const highlighterOptions = {
  langs: ['shell'],
  themes: ['light-plus', 'dark-plus'],
};

const shellHighlighter: HighlighterGeneric<BundledLanguage, BundledTheme> =
  import.meta.hot?.data.shellHighlighter ?? (await createHighlighter(highlighterOptions));

if (import.meta.hot) {
  import.meta.hot.data.shellHighlighter = shellHighlighter;
}

interface ArtifactProps {
  messageId: string;
}

export const Artifact = memo(({ messageId }: ArtifactProps) => {
  const artifacts = useStore(workbenchStore.artifacts);
  const artifact = artifacts[messageId];

  if (!artifact) {
    return null;
  }

  return <ArtifactCard artifact={artifact} messageId={messageId} />;
});

const ArtifactCard = memo(({ artifact, messageId }: { artifact: ArtifactState; messageId: string }) => {
  const userToggledActions = useRef(false);
  const [showActions, setShowActions] = useState(false);

  const actions = useStore(
    computed(artifact.runner.actions, (actions) => {
      return Object.values(actions);
    }),
  );

  const toggleActions = () => {
    userToggledActions.current = true;
    setShowActions(!showActions);
  };

  useEffect(() => {
    if (actions.length && !showActions && !userToggledActions.current) {
      setShowActions(true);
    }
  }, [actions]);

  const failedCount = actions.filter((action) => action.status === 'failed').length;

  return (
    <div className="artifact border border-hera-elements-borderColor flex flex-col overflow-hidden rounded-lg w-full transition-border duration-150">
      <div className="flex">
        <button
          type="button"
          className="flex items-stretch bg-hera-elements-artifacts-background hover:bg-hera-elements-artifacts-backgroundHover w-full overflow-hidden border-0 cursor-pointer"
          onClick={() => {
            // Bring the workbench forward (the latest actions are shown in the agent log).
            workbenchStore.showWorkbench.set(true);
          }}
          data-artifact-message={messageId}
        >
          <div className="px-5 p-3.5 w-full text-left">
            <div className="w-full text-hera-elements-textPrimary font-medium leading-5 text-sm">{artifact.title}</div>
            <div className="text-hera-elements-textSecondary text-xs mt-0.5">
              {artifact.closed
                ? `Click to open workspace${failedCount > 0 ? ` · ${failedCount} action${failedCount === 1 ? '' : 's'} failed` : ''}`
                : 'Hera is working…'}
            </div>
          </div>
        </button>
        <div className="bg-hera-elements-artifacts-borderColor w-[1px]" />
        <AnimatePresence>
          {actions.length > 0 && (
            <motion.button
              type="button"
              initial={{ width: 0 }}
              animate={{ width: 'auto' }}
              exit={{ width: 0 }}
              transition={{ duration: 0.15, ease: cubicEasingFn }}
              className="bg-hera-elements-artifacts-background hover:bg-hera-elements-artifacts-backgroundHover border-0 cursor-pointer"
              onClick={toggleActions}
            >
              <div className="p-4">
                <div className={showActions ? 'i-ph:caret-up-bold' : 'i-ph:caret-down-bold'}></div>
              </div>
            </motion.button>
          )}
        </AnimatePresence>
      </div>
      <AnimatePresence>
        {showActions && actions.length > 0 && (
          <motion.div
            className="actions"
            initial={{ height: 0 }}
            animate={{ height: 'auto' }}
            exit={{ height: '0px' }}
            transition={{ duration: 0.15 }}
          >
            <div className="bg-hera-elements-artifacts-borderColor h-[1px]" />
            <div className="p-5 text-left bg-hera-elements-actions-background">
              <ActionList actions={actions} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
});

interface ShellCodeBlockProps {
  classsName?: string;
  code: string;
}

function ShellCodeBlock({ classsName, code }: ShellCodeBlockProps) {
  return (
    <div
      className={classNames('text-xs overflow-x-auto', classsName)}
      dangerouslySetInnerHTML={{
        __html: shellHighlighter.codeToHtml(code, {
          lang: 'shell',
          theme: 'dark-plus',
        }),
      }}
    ></div>
  );
}

interface ActionListProps {
  actions: ActionState[];
}

const actionVariants = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0 },
};

function describeAction(action: ActionState) {
  switch (action.type) {
    case 'file': {
      return (
        <>
          Write{' '}
          <code className="bg-hera-elements-artifacts-inlineCode-background text-hera-elements-artifacts-inlineCode-text px-1.5 py-1 rounded-md">
            {action.filePath}
          </code>
        </>
      );
    }
    case 'delete': {
      return (
        <>
          Delete{' '}
          <code className="bg-hera-elements-artifacts-inlineCode-background text-hera-elements-artifacts-inlineCode-text px-1.5 py-1 rounded-md">
            {action.filePath}
          </code>
        </>
      );
    }
    case 'read': {
      return (
        <>
          Read{' '}
          <code className="bg-hera-elements-artifacts-inlineCode-background text-hera-elements-artifacts-inlineCode-text px-1.5 py-1 rounded-md">
            {action.filePath}
          </code>
        </>
      );
    }
    case 'search': {
      return (
        <>
          Search for{' '}
          <code className="bg-hera-elements-artifacts-inlineCode-background text-hera-elements-artifacts-inlineCode-text px-1.5 py-1 rounded-md">
            {action.query || action.content}
          </code>
        </>
      );
    }
    case 'shell': {
      return <span>Run command</span>;
    }
    default: {
      return <span>Action</span>;
    }
  }
}

const ActionList = memo(({ actions }: ActionListProps) => {
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
      <ul className="list-none space-y-2.5">
        {actions.map((action, index) => {
          const { status, type } = action;
          const isLast = index === actions.length - 1;
          const errorText =
            status === 'failed' ? (action as Extract<ActionState, { status: 'failed' }>).error : undefined;

          return (
            <motion.li
              key={index}
              variants={actionVariants}
              initial="hidden"
              animate="visible"
              transition={{
                duration: 0.2,
                ease: cubicEasingFn,
              }}
            >
              <div className="flex items-center gap-1.5 text-sm">
                <div className={classNames('text-lg', getIconColor(action.status))}>
                  {status === 'running' ? (
                    <div className="i-svg-spinners:90-ring-with-bg"></div>
                  ) : status === 'pending' ? (
                    <div className="i-ph:circle-duotone"></div>
                  ) : status === 'complete' ? (
                    <div className="i-ph:check"></div>
                  ) : status === 'failed' || status === 'aborted' ? (
                    <div className="i-ph:x"></div>
                  ) : null}
                </div>
                <div className="flex-1 min-w-0 break-words">{describeAction(action)}</div>
              </div>
              {type === 'shell' && (
                <ShellCodeBlock
                  classsName={classNames('mt-1', {
                    'mb-3.5': !isLast,
                  })}
                  code={action.content}
                />
              )}
              {errorText && (
                <div className="mt-1 ml-7 text-xs text-red-300 whitespace-pre-wrap break-words">{errorText}</div>
              )}
            </motion.li>
          );
        })}
      </ul>
    </motion.div>
  );
});

function getIconColor(status: ActionState['status']) {
  switch (status) {
    case 'pending': {
      return 'text-hera-elements-textTertiary';
    }
    case 'running': {
      return 'text-hera-elements-loader-progress';
    }
    case 'complete': {
      return 'text-hera-elements-icon-success';
    }
    case 'aborted': {
      return 'text-hera-elements-textSecondary';
    }
    case 'failed': {
      return 'text-hera-elements-icon-error';
    }
    default: {
      return undefined;
    }
  }
}
