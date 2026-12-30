import type { Message } from 'ai';
import { useCallback, useState } from 'react';
import { StreamingMessageParser } from '~/lib/runtime/message-parser';
import { workbenchStore } from '~/lib/stores/workbench';
import { createScopedLogger } from '~/utils/logger';

const logger = createScopedLogger('useMessageParser');

/** Message ids starting with this prefix were restored from saved history (already applied to the workspace). */
export const HISTORY_MESSAGE_PREFIX = 'history-';

let replayingHistory = false;

const messageParser = new StreamingMessageParser({
  callbacks: {
    onArtifactOpen: (data) => {
      logger.trace('onArtifactOpen', data);

      if (replayingHistory) {
        workbenchStore.addArtifact(data);

        return;
      }

      workbenchStore.showWorkbench.set(true);
      workbenchStore.addArtifact(data);
    },
    onArtifactClose: (data) => {
      logger.trace('onArtifactClose');

      workbenchStore.updateArtifact(data, { closed: true });
    },
    onActionOpen: (data) => {
      logger.trace('onActionOpen', data.action);

      // we only add shell actions when the close tag got parsed because only then we have the content
      if (replayingHistory) {
        // History actions are recorded when they close (so the content is complete) and never executed.
        return;
      }

      if (data.action.type !== 'shell') {
        workbenchStore.addAction(data);
      }
    },
    onActionClose: (data) => {
      logger.trace('onActionClose', data.action);

      if (replayingHistory) {
        workbenchStore.addHistoricalAction({ ...data, actionId: normalizeHistoricalActionId(data) });

        return;
      }

      if (data.action.type === 'shell') {
        workbenchStore.addAction(data);
      }

      workbenchStore.runAction(data);
    },
  },
});

/*
 * The parser numbers action ids sequentially per message; use a content-based key when recording history
 * so repeated parses (e.g. dev HMR resets) are idempotent.
 */
function normalizeHistoricalActionId(data: {
  messageId: string;
  actionId: string;
  action: { type: string; filePath?: string };
}): string {
  if (data.action.type === 'file' || data.action.type === 'delete' || data.action.type === 'read') {
    return `${data.action.type}:${data.action.filePath || ''}`;
  }

  return `h-${data.actionId}`;
}

export function useMessageParser() {
  const [parsedMessages, setParsedMessages] = useState<{ [key: number]: string }>({});

  const parseMessages = useCallback((messages: Message[], isLoading: boolean) => {
    let reset = false;

    if (import.meta.env.DEV && !isLoading) {
      reset = true;
      messageParser.reset();
    }

    for (const [index, message] of messages.entries()) {
      if (message.role === 'assistant') {
        const isHistory = typeof message.id === 'string' && message.id.startsWith(HISTORY_MESSAGE_PREFIX);

        replayingHistory = isHistory;

        let newParsedContent = '';

        try {
          newParsedContent = messageParser.parse(message.id, message.content);
        } finally {
          replayingHistory = false;
        }

        setParsedMessages((prevParsed) => ({
          ...prevParsed,
          [index]: !reset ? (prevParsed[index] || '') + newParsedContent : newParsedContent,
        }));
      }
    }
  }, []);

  return { parsedMessages, parseMessages };
}
