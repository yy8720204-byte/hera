import { useState } from 'react';
import { toast } from 'react-toastify';
import { apiFetch } from '~/lib/auth';
import { createScopedLogger } from '~/utils/logger';

const logger = createScopedLogger('usePromptEnhancement');

export interface EnhanceContext {
  projectId?: string;
  providerId?: string | null;
  model?: string | null;
}

export function usePromptEnhancer() {
  const [enhancingPrompt, setEnhancingPrompt] = useState(false);
  const [promptEnhanced, setPromptEnhanced] = useState(false);

  const resetEnhancer = () => {
    setEnhancingPrompt(false);
    setPromptEnhanced(false);
  };

  const enhancePrompt = async (input: string, setInput: (value: string) => void, context: EnhanceContext = {}) => {
    if (!input.trim() || enhancingPrompt) {
      return;
    }

    setEnhancingPrompt(true);
    setPromptEnhanced(false);

    const originalInput = input;

    try {
      const response = await apiFetch('/api/enhancer', {
        method: 'POST',
        body: JSON.stringify({
          message: input,
          projectId: context.projectId,
          providerId: context.providerId || undefined,
          model: context.model || undefined,
        }),
      });

      if (!response.ok || !response.body) {
        let message = `Could not enhance the prompt (status ${response.status}).`;

        try {
          const data = await response.json();

          if (data?.error) {
            message = data.error;
          }
        } catch {
          // non-JSON error
        }

        throw new Error(message);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let enhanced = '';
      let failed = false;

      setInput('');

      while (true) {
        const { value, done } = await reader.read();

        if (done) {
          break;
        }

        enhanced += decoder.decode(value, { stream: true });

        if (enhanced.trim()) {
          setInput(enhanced);
        }
      }

      enhanced += decoder.decode();

      if (!enhanced.trim()) {
        failed = true;
        setInput(originalInput);
        toast.error('The provider returned an empty enhanced prompt.');
      } else {
        setInput(enhanced.trim());
        setPromptEnhanced(true);
      }

      if (failed) {
        logger.warn('Empty enhanced prompt');
      }
    } catch (error) {
      logger.error(error);
      setInput(originalInput);
      toast.error(error instanceof Error ? error.message : 'Could not enhance the prompt.');
    } finally {
      setEnhancingPrompt(false);
    }
  };

  return { enhancingPrompt, promptEnhanced, enhancePrompt, resetEnhancer };
}
