import type { Message } from 'ai';
import { useChat } from 'ai/react';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import { getFreshIdToken } from '~/lib/auth';
import { useMessageParser, usePromptEnhancer, useShortcuts, useSnapScroll } from '~/lib/hooks';
import { chatStore } from '~/lib/stores/chat';
import { workbenchStore } from '~/lib/stores/workbench';
import { fileModificationsToHTML } from '~/utils/diff';
import { createScopedLogger, renderLogger } from '~/utils/logger';
import { BaseChat } from './BaseChat';

const logger = createScopedLogger('Chat');

export const AGENT_FEEDBACK_PREFIX = '[HERA_AGENT_FEEDBACK]';

const MAX_FEEDBACK_ROUNDS = 3;

export function isAgentFeedbackMessage(message: Pick<Message, 'role' | 'content'>): boolean {
  return (
    message.role === 'user' && typeof message.content === 'string' && message.content.startsWith(AGENT_FEEDBACK_PREFIX)
  );
}

function errorMessageFromUnknown(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  const trimmed = raw.trim();

  if (!trimmed) {
    return 'There was an error processing your request.';
  }

  // The AI SDK wraps JSON error bodies as the plain message, but tolerate JSON strings too.
  try {
    const parsed = JSON.parse(trimmed);

    if (parsed && typeof parsed === 'object' && typeof parsed.error === 'string') {
      return parsed.error;
    }
  } catch {
    // not JSON
  }

  return trimmed;
}

export interface ChatProps {
  projectId: string;
  projectName?: string;
  initialMessages: Message[];
  providerId: string | null;
  model: string | null;
  aiReady: boolean;
  initialPrompt?: string;
  onInitialPromptConsumed?: () => void;
  storeMessageHistory: (messages: Message[]) => void | Promise<void>;
}

export const ChatImpl = memo(
  ({
    projectId,
    projectName,
    initialMessages,
    providerId,
    model,
    aiReady,
    initialPrompt,
    onInitialPromptConsumed,
    storeMessageHistory,
  }: ChatProps) => {
    renderLogger.trace('Chat');

    useShortcuts();

    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const [chatStarted, setChatStarted] = useState(initialMessages.length > 0);
    const [messageRef, scrollRef] = useSnapScroll();

    // Stable objects mutated before every request so useChat always sends a fresh token / body.
    const chatHeadersRef = useRef<Record<string, string>>({});
    const chatBodyRef = useRef<Record<string, unknown>>({
      projectId,
      providerId,
      model,
      manifest: [],
    });

    const isLoadingRef = useRef(false);
    const isAbortedRef = useRef(false);
    const feedbackRoundsRef = useRef(0);
    const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const mountedRef = useRef(true);

    useEffect(() => {
      mountedRef.current = true;

      return () => {
        mountedRef.current = false;

        if (feedbackTimerRef.current) {
          clearTimeout(feedbackTimerRef.current);
        }
      };
    }, []);

    useEffect(() => {
      chatBodyRef.current.projectId = projectId;
      chatBodyRef.current.providerId = providerId;
      chatBodyRef.current.model = model;
    }, [projectId, providerId, model]);

    // Keep the latest auth token in the headers sent by useChat.
    useEffect(() => {
      let cancelled = false;

      const refresh = async () => {
        try {
          const token = await getFreshIdToken();
          chatHeadersRef.current.Authorization = `Bearer ${token}`;
          chatBodyRef.current = { ...chatBodyRef.current };
        } catch (error) {
          if (!cancelled) {
            logger.warn('Could not refresh auth token', error);
          }
        }
      };

      refresh();

      const interval = setInterval(refresh, 10 * 60 * 1000);

      return () => {
        cancelled = true;
        clearInterval(interval);
      };
    }, []);

    const fillChatBody = useCallback(() => {
      chatBodyRef.current.projectId = projectId;
      chatBodyRef.current.providerId = providerId;
      chatBodyRef.current.model = model;
      chatBodyRef.current.manifest = workbenchStore
        .getProjectFiles()
        .map((file) => file.path)
        .slice(0, 600);
    }, [projectId, providerId, model]);

    const refreshAuth = useCallback(async (): Promise<boolean> => {
      try {
        const token = await getFreshIdToken();
        chatHeadersRef.current.Authorization = `Bearer ${token}`;

        return true;
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Your session has expired. Please sign in again.');

        return false;
      }
    }, []);

    const { messages, isLoading, input, handleInputChange, setInput, stop, append } = useChat({
      api: '/api/chat',
      headers: chatHeadersRef.current,
      body: chatBodyRef.current,
      initialMessages,
      initialInput: initialPrompt,
      onError: (error) => {
        const message = errorMessageFromUnknown(error);
        logger.error('Request failed\n\n', error);
        toast.error(message);
      },
      onFinish: (message) => {
        logger.debug('Finished streaming');
        isLoadingRef.current = false;

        if (!isAbortedRef.current) {
          scheduleFeedback(message.id);
        }
      },
    });

    useEffect(() => {
      isLoadingRef.current = isLoading;
    }, [isLoading]);

    const scheduleFeedback = async (messageId: string) => {
      if (feedbackTimerRef.current) {
        clearTimeout(feedbackTimerRef.current);
      }

      feedbackTimerRef.current = setTimeout(async () => {
        if (!mountedRef.current || isAbortedRef.current || feedbackRoundsRef.current >= MAX_FEEDBACK_ROUNDS) {
          return;
        }

        try {
          await workbenchStore.waitForActionsToSettle(messageId);

          // Wait for useChat to finish its loading cycle before starting a follow-up request.
          const waitStart = Date.now();

          while (
            (isLoadingRef.current || workbenchStore.getRunner(messageId)?.hasActiveActions()) &&
            Date.now() - waitStart < 180_000
          ) {
            await new Promise((resolve) => setTimeout(resolve, 150));
          }

          if (!mountedRef.current || isAbortedRef.current || feedbackRoundsRef.current >= MAX_FEEDBACK_ROUNDS) {
            return;
          }

          const feedback = workbenchStore.buildAgentFeedback(messageId);

          if (!feedback) {
            return;
          }

          feedbackRoundsRef.current += 1;
          fillChatBody();

          if (!chatHeadersRef.current.Authorization) {
            await refreshAuth();
          }

          logger.debug(`Sending agent feedback (round ${feedbackRoundsRef.current})`);

          await append({ role: 'user', content: feedback });
        } catch (error) {
          logger.error('Auto-feedback failed', error);
        }
      }, 350);
    };

    const { enhancingPrompt, promptEnhanced, enhancePrompt, resetEnhancer } = usePromptEnhancer();
    const { parsedMessages, parseMessages } = useMessageParser();

    const TEXTAREA_MAX_HEIGHT = chatStarted ? 400 : 200;

    useEffect(() => {
      chatStore.setKey('started', initialMessages.length > 0);
    }, []);

    /*
     * When a visitor hits Enter in the landing page prompt box, immediately send that prompt
     * as the first user message in the newly opened workspace (instead of only prefilling it).
     */
    const initialPromptSentRef = useRef(false);

    useEffect(() => {
      if (!initialPrompt || !aiReady || initialPromptSentRef.current || initialMessages.length > 0) {
        return;
      }

      initialPromptSentRef.current = true;
      onInitialPromptConsumed?.();
      void append({ role: 'user', content: initialPrompt });
    }, [initialPrompt, aiReady, initialMessages.length, append, onInitialPromptConsumed]);

    useEffect(() => {
      parseMessages(messages, isLoading);
    }, [messages, isLoading, parseMessages]);

    // Persist the conversation whenever it changes and no stream is in flight.
    useEffect(() => {
      if (isLoading || messages.length === 0) {
        return;
      }

      Promise.resolve(storeMessageHistory(messages)).catch((error) => {
        logger.error('Could not persist messages', error);
        toast.error(error instanceof Error ? error.message : 'Could not save chat history.');
      });
    }, [messages, isLoading]);

    const scrollTextArea = () => {
      const textarea = textareaRef.current;

      if (textarea) {
        textarea.scrollTop = textarea.scrollHeight;
      }
    };

    const abort = () => {
      isAbortedRef.current = true;

      if (feedbackTimerRef.current) {
        clearTimeout(feedbackTimerRef.current);
        feedbackTimerRef.current = null;
      }

      stop();
      chatStore.setKey('aborted', true);
      workbenchStore.abortAllActions();
    };

    useEffect(() => {
      const textarea = textareaRef.current;

      if (textarea) {
        textarea.style.height = 'auto';

        const scrollHeight = textarea.scrollHeight;

        textarea.style.height = `${Math.min(scrollHeight, TEXTAREA_MAX_HEIGHT)}px`;
        textarea.style.overflowY = scrollHeight > TEXTAREA_MAX_HEIGHT ? 'auto' : 'hidden';
      }
    }, [input, textareaRef]);

    const sendMessage = async (_event: React.UIEvent, messageInput?: string) => {
      const _input = (messageInput ?? input).trim();

      if (_input.length === 0 || isLoading) {
        return;
      }

      if (!aiReady) {
        toast.error('Select a provider and model before sending a prompt.');
        return;
      }

      if (feedbackTimerRef.current) {
        clearTimeout(feedbackTimerRef.current);
        feedbackTimerRef.current = null;
      }

      await workbenchStore.saveAllFiles();

      if (!(await refreshAuth())) {
        return;
      }

      fillChatBody();

      const fileModifications = workbenchStore.getFileModifcations();

      isAbortedRef.current = false;
      feedbackRoundsRef.current = 0;
      chatStore.setKey('aborted', false);

      if (!chatStarted) {
        chatStore.setKey('started', true);
        setChatStarted(true);
        workbenchStore.setShowWorkbench(true);
      }

      const content =
        fileModifications !== undefined ? `${fileModificationsToHTML(fileModifications)}\n\n${_input}` : _input;

      /**
       * After sending a new message we reset all modifications since the model
       * should now be aware of all the changes.
       */
      if (fileModifications !== undefined) {
        workbenchStore.resetAllFileModifications();
      }

      setInput('');
      resetEnhancer();
      textareaRef.current?.blur();

      await append({ role: 'user', content });
    };

    const visibleMessages = messages
      .map((message, i) => {
        if (message.role === 'user') {
          return message;
        }

        return {
          ...message,
          content: parsedMessages[i] || '',
        };
      })
      .filter((message) => !isAgentFeedbackMessage(message));

    return (
      <BaseChat
        textareaRef={textareaRef}
        input={input}
        chatStarted={chatStarted}
        isStreaming={isLoading}
        enhancingPrompt={enhancingPrompt}
        promptEnhanced={promptEnhanced}
        sendMessage={sendMessage}
        messageRef={messageRef}
        scrollRef={scrollRef}
        handleInputChange={handleInputChange}
        handleStop={abort}
        disabled={!aiReady}
        projectName={projectName}
        messages={visibleMessages}
        enhancePrompt={() => {
          if (!aiReady) {
            toast.error('Select a provider and model before enhancing a prompt.');
            return;
          }

          enhancePrompt(
            input,
            (value) => {
              setInput(value);
              scrollTextArea();
            },
            { projectId, providerId, model },
          );
        }}
      />
    );
  },
);
