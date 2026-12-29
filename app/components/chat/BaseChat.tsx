import type { Message } from 'ai';
import React, { type RefCallback } from 'react';
import { ClientOnly } from 'remix-utils/client-only';
import { IconButton } from '~/components/ui/IconButton';
import { classNames } from '~/utils/classNames';
import { Messages } from './Messages.client';
import { SendButton } from './SendButton.client';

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
      <div ref={ref} className="flex flex-col h-full w-full min-w-0 bg-hera-elements-background-depth-1">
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
            <div className="h-full flex flex-col items-center justify-center px-6 py-10 text-center">
              <img src="/hera-logo.svg" alt="" className="w-12 h-12 mb-4" />
              <h1 className="text-2xl font-semibold text-hera-elements-textPrimary mb-2">
                {projectName ? `What should we build in ${projectName}?` : 'What should we build?'}
              </h1>
              <p className="text-sm text-hera-elements-textSecondary max-w-md">
                Describe your application. Hera plans, writes the files, runs your project in an isolated browser sandbox and shows a live
                preview.
              </p>
              <div className="mt-6 flex flex-col gap-2 w-full max-w-md">
                {EXAMPLE_PROMPTS.map((examplePrompt, index) => (
                  <button
                    key={index}
                    type="button"
                    disabled={disabled}
                    onClick={(event) => sendMessage?.(event, examplePrompt.text)}
                    className="group flex items-center justify-between w-full gap-2 px-4 py-2.5 rounded-xl border border-hera-elements-borderColor bg-hera-elements-background-depth-2 text-sm text-hera-elements-textSecondary hover:text-hera-elements-textPrimary hover:border-hera-elements-borderColorActive transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <span className="text-left">{examplePrompt.text}</span>
                    <span className="i-ph:arrow-bend-down-left shrink-0" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
        <div className="shrink-0 px-4 pb-4 pt-2">
          <div className="relative w-full max-w-chat mx-auto">
            <div className="border border-hera-elements-borderColor bg-hera-elements-prompt-background rounded-xl overflow-hidden shadow-sm focus-within:border-hera-elements-borderColorActive transition-colors">
              <textarea
                ref={textareaRef}
                className="w-full pl-4 pt-3.5 pr-14 focus:outline-none resize-none text-sm leading-relaxed text-hera-elements-textPrimary placeholder-hera-elements-textTertiary bg-transparent"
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
                style={{ minHeight: TEXTAREA_MIN_HEIGHT, maxHeight: 220 }}
                placeholder={disabled ? 'Select a provider and model to start…' : 'Ask Hera to build or change anything…'}
                translate="no"
                disabled={disabled}
              />
              <ClientOnly>
                {() => (
                  <SendButton
                    show={input.length > 0 || isStreaming}
                    isStreaming={isStreaming}
                    onClick={(event) => {
                      if (isStreaming) {
                        handleStop?.();

                        return;
                      }

                      sendMessage?.(event);
                    }}
                  />
                )}
              </ClientOnly>
              <div className="flex justify-between items-center text-sm px-4 pb-2.5 pt-1">
                <div className="flex gap-1 items-center">
                  <IconButton
                    title="Enhance prompt"
                    disabled={input.length === 0 || enhancingPrompt || disabled}
                    className={classNames({
                      'opacity-100!': enhancingPrompt,
                      'text-hera-elements-item-contentAccent! pr-1.5 enabled:hover:bg-hera-elements-item-backgroundAccent!': promptEnhanced,
                    })}
                    onClick={() => enhancePrompt?.()}
                  >
                    {enhancingPrompt ? (
                      <>
                        <div className="i-svg-spinners:90-ring-with-bg text-hera-elements-loader-progress text-xl" />
                        <div className="ml-1.5 text-xs">Enhancing…</div>
                      </>
                    ) : (
                      <>
                        <div className="i-hera:stars text-xl" />
                        {promptEnhanced && <div className="ml-1.5 text-xs">Prompt enhanced</div>}
                      </>
                    )}
                  </IconButton>
                </div>
                {input.length > 3 ? (
                  <div className="hidden sm:block text-xs text-hera-elements-textTertiary">
                    <kbd className="kdb">Shift</kbd> + <kbd className="kdb">Return</kbd> for new line
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  },
);
