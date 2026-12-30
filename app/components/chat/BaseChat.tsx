import type { Message } from 'ai';
import React, { type RefCallback } from 'react';
import { ClientOnly } from 'remix-utils/client-only';
import { toast } from 'react-toastify';
import { IconButton } from '~/components/ui/IconButton';
import { Messages } from './Messages.client';

interface BaseChatProps {
  textareaRef?: React.RefObject<HTMLTextAreaElement> | undefined;
  messageRef?: RefCallback<HTMLDivElement> | undefined;
  scrollRef?: RefCallback<HTMLDivElement> | undefined;
  chatStarted?: boolean;
  isStreaming?: boolean;
  messages?: Message[];
  enhancingPrompt?: boolean;
  promptEnhanced?: boolean;
  input?: string;
  handleStop?: () => void;
  sendMessage?: (event: React.UIEvent, messageInput?: string) => void;
  handleInputChange?: (event: React.ChangeEvent<HTMLTextAreaElement>) => void;
  enhancePrompt?: () => void;
  disabled?: boolean;
  projectName?: string;
}

const EXAMPLE_PROMPTS = [
  { text: 'Build a responsive todo app with React, Vite and Tailwind CSS' },
  { text: 'Create a landing page for a coffee subscription with pricing and testimonials' },
  { text: 'Build a markdown notes app with local storage and search' },
  { text: 'Make a memory card game with a scoreboard and animations' },
  { text: 'Build an expense tracker with charts and category filters' },
];

const TEXTAREA_MIN_HEIGHT = 64;

export const BaseChat = React.forwardRef<HTMLDivElement, BaseChatProps>(
  (
    {
      textareaRef,
      messageRef,
      scrollRef,
      chatStarted = false,
      isStreaming = false,
      enhancingPrompt = false,
      promptEnhanced = false,
      messages,
      input = '',
      sendMessage,
      handleInputChange,
      enhancePrompt,
      handleStop,
      disabled = false,
      projectName,
    },
    ref,
  ) => {
    return (
      <div ref={ref} className="flex flex-col h-full w-full min-w-0 bg-[#050505] text-white">
        <div ref={scrollRef} className="flex-1 overflow-y-auto overflow-x-hidden">
          {chatStarted ? (
            <ClientOnly>
              {() => (
                <Messages
                  ref={messageRef}
                  className="flex flex-col w-full flex-1 max-w-chat px-4 pt-6 pb-6 mx-auto"
                  messages={messages}
                  isStreaming={isStreaming}
                />
              )}
            </ClientOnly>
          ) : (
            <div className="h-full flex flex-col items-center justify-center px-4 sm:px-6 py-10 text-center">
              <img src="/hera-logo.svg" alt="Hera" className="w-16 h-auto mb-4" />
              <h1 className="text-2xl sm:text-3xl font-semibold text-white mb-2">
                {projectName ? `What should we build in ${projectName}?` : 'What should we build?'}
              </h1>
              <p className="text-sm text-white/60 max-w-md leading-relaxed">
                Describe your application. Hera plans, writes the files, runs your project in an isolated browser sandbox and shows a live
                preview.
              </p>
              <div className="mt-7 flex flex-col gap-3 w-full max-w-lg">
                {EXAMPLE_PROMPTS.map((examplePrompt, index) => (
                  <button
                    key={index}
                    type="button"
                    disabled={disabled}
                    onClick={(event) => sendMessage?.(event, examplePrompt.text)}
                    className="group flex items-center justify-between w-full gap-3 px-4 py-4 rounded-2xl border border-[#2c2c2e] bg-[#151515] text-sm sm:text-base text-white/75 hover:text-white hover:border-[#168BFF]/60 transition-colors cursor-pointer disabled:opacity-50 text-left"
                  >
                    <span>{examplePrompt.text}</span>
                    <span className="i-ph:arrow-bend-down-left text-lg text-white/40 group-hover:text-white shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Bolt-style composer */}
        <div className="shrink-0 px-3 sm:px-4 pb-4 pt-2">
          <div className="w-full max-w-2xl mx-auto rounded-2xl border border-[#2c2c2e] bg-[#151515] shadow-[0_12px_40px_rgba(0,0,0,0.35)]">
            <textarea
              ref={textareaRef}
              className="w-full px-4 pt-4 pb-1 bg-transparent border-0 outline-none resize-none text-base leading-relaxed text-white placeholder:text-white/45"
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  if (event.shiftKey) {
                    return;
                  }

                  event.preventDefault();
                  sendMessage?.(event);
                }
              }}
              value={input}
              onChange={(event) => handleInputChange?.(event)}
              style={{ minHeight: 72, maxHeight: 220 }}
              placeholder={disabled ? 'Select a provider and model to start…' : 'Ask Hera to build or change anything…'}
              translate="no"
              disabled={disabled}
            />
            <div className="flex items-center justify-between px-3 pb-3 pt-1">
              <button
                type="button"
                title="Attach file — Coming soon"
                onClick={() => toast.info('Attach file — Coming soon')}
                className="w-7 h-7 rounded-md bg-transparent border-0 text-white/60 hover:text-white cursor-pointer flex items-center justify-center"
              >
                <span className="i-ph:plus text-lg" />
              </button>
              <ClientOnly>
                {() => (
                  <IconButton
                    title="Enhance prompt"
                    disabled={input.length === 0 || enhancingPrompt || disabled}
                    onClick={() => enhancePrompt?.()}
                    className="text-white/60 hover:text-white"
                  >
                    {enhancingPrompt ? (
                      <span className="i-svg-spinners:90-ring-with-bg text-lg" />
                    ) : (
                      <span className="i-hera:stars text-lg" />
                    )}
                  </IconButton>
                )}
              </ClientOnly>
              <button
                type="button"
                aria-label={isStreaming ? 'Stop generating' : 'Send message'}
                disabled={!isStreaming && (input.length === 0 || disabled)}
                onClick={(event) => {
                  if (isStreaming) {
                    handleStop?.();

                    return;
                  }
                  sendMessage?.(event);
                }}
                className="w-10 h-10 rounded-xl bg-[#168BFF] hover:bg-[#0B63F6] disabled:opacity-40 text-white border-0 cursor-pointer flex items-center justify-center transition-colors"
              >
                {isStreaming ? (
                  <span className="i-ph:stop text-base" />
                ) : (
                  <span className="i-ph:arrow-right text-lg" />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  },
);
