import { redactSecrets } from '~/lib/.server/crypto.server';
import type { ProviderKind } from '~/lib/.server/data.server';

export interface ProviderCredentials {
  provider: ProviderKind;
  apiKey?: string | null;
  baseUrl?: string | null;
}

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export type ProviderStreamEvent =
  | { type: 'text'; text: string }
  | { type: 'done'; finishReason: 'stop' | 'length'; usage?: { promptTokens?: number; completionTokens?: number } };

export class ProviderError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ProviderError';
    this.status = status;
  }
}

export const PROVIDER_LABELS: Record<ProviderKind, string> = {
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  google: 'Google Gemini',
  groq: 'Groq',
  openrouter: 'OpenRouter',
  ollama: 'Ollama',
};

export function isProviderKind(value: unknown): value is ProviderKind {
  return typeof value === 'string' && value in PROVIDER_LABELS;
}

function requireKey(creds: ProviderCredentials): string {
  if (!creds.apiKey) {
    throw new ProviderError(400, `${PROVIDER_LABELS[creds.provider]} API key is missing. Add it in Provider Settings.`);
  }

  return creds.apiKey;
}

export function ollamaAllowedHosts(): string[] {
  const extra = (process.env.HERA_OLLAMA_ALLOWED_HOSTS || '')
    .split(',')
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean);

  return ['localhost', '127.0.0.1', '::1', 'host.docker.internal', ...extra];
}

/** Validates an Ollama base URL against an allowlist to prevent server-side request forgery. */
export function normalizeOllamaBaseUrl(raw?: string | null): string {
  const value = (raw || 'http://127.0.0.1:11434').trim().replace(/\/+$/, '');
  let url: URL;

  try {
    url = new URL(value);
  } catch {
    throw new ProviderError(400, 'Ollama base URL is not a valid URL.');
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new ProviderError(400, 'Ollama base URL must use http or https.');
  }

  if (url.username || url.password) {
    throw new ProviderError(400, 'Ollama base URL must not contain credentials.');
  }

  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');

  if (!ollamaAllowedHosts().includes(host)) {
    throw new ProviderError(
      400,
      `Ollama host "${host}" is not allowed. Add it to HERA_OLLAMA_ALLOWED_HOSTS to use a remote Ollama server.`,
    );
  }

  return `${url.protocol}//${url.host}${url.pathname.replace(/\/+$/, '')}`;
}

function openAiCompatibleBase(creds: ProviderCredentials): string {
  switch (creds.provider) {
    case 'openai':
      return 'https://api.openai.com/v1';
    case 'groq':
      return 'https://api.groq.com/openai/v1';
    case 'openrouter':
      return 'https://openrouter.ai/api/v1';
    case 'ollama':
      return `${normalizeOllamaBaseUrl(creds.baseUrl)}/v1`;
    default:
      throw new ProviderError(400, 'Unsupported provider');
  }
}

function friendlyHttpError(creds: ProviderCredentials, status: number, body: string): ProviderError {
  const label = PROVIDER_LABELS[creds.provider];
  let detail = '';

  try {
    const parsed = JSON.parse(body);
    detail = parsed?.error?.message || parsed?.message || parsed?.error || '';
  } catch {
    detail = body;
  }

  detail = redactSecrets(String(detail || ''))
    .replace(/\s+/g, ' ')
    .slice(0, 240);

  if (status === 401 || status === 403) {
    return new ProviderError(401, `${label} rejected the API key. Update it in Provider Settings.`);
  }

  if (status === 429) {
    return new ProviderError(429, `${label} rate limit reached. Wait a moment and try again.`);
  }

  if (status === 404) {
    return new ProviderError(
      404,
      `${label} could not find that model or endpoint. Check the model name in Project Settings.`,
    );
  }

  if (status === 400) {
    return new ProviderError(400, `${label} rejected the request${detail ? `: ${detail}` : '.'}`);
  }

  if (status >= 500) {
    return new ProviderError(502, `${label} is temporarily unavailable (HTTP ${status}). Try again shortly.`);
  }

  return new ProviderError(502, `${label} request failed (HTTP ${status})${detail ? `: ${detail}` : '.'}`);
}

async function safeFetch(creds: ProviderCredentials, url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (error: any) {
    if (error?.name === 'AbortError') {
      throw error;
    }

    throw new ProviderError(
      502,
      `Could not reach ${PROVIDER_LABELS[creds.provider]}. Check your network connection${creds.provider === 'ollama' ? ' and Ollama base URL' : ''}.`,
    );
  }
}

/** Fetches available models and validates the credentials in the process. */
export async function listProviderModels(creds: ProviderCredentials): Promise<string[]> {
  if (creds.provider === 'ollama') {
    const base = normalizeOllamaBaseUrl(creds.baseUrl);
    const response = await safeFetch(creds, `${base}/api/tags`, { method: 'GET' });

    if (!response.ok) {
      throw friendlyHttpError(creds, response.status, await response.text().catch(() => ''));
    }

    const data = (await response.json()) as { models?: Array<{ name?: string }> };

    return (data.models || [])
      .map((model) => model.name || '')
      .filter(Boolean)
      .sort();
  }

  const apiKey = requireKey(creds);

  if (creds.provider === 'anthropic') {
    const response = await safeFetch(creds, 'https://api.anthropic.com/v1/models?limit=100', {
      headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
    });

    if (!response.ok) {
      throw friendlyHttpError(creds, response.status, await response.text().catch(() => ''));
    }

    const data = (await response.json()) as { data?: Array<{ id?: string }> };

    return (data.data || [])
      .map((model) => model.id || '')
      .filter(Boolean)
      .sort();
  }

  if (creds.provider === 'google') {
    const response = await safeFetch(
      creds,
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}&pageSize=200`,
      { method: 'GET' },
    );

    if (!response.ok) {
      throw friendlyHttpError(creds, response.status, await response.text().catch(() => ''));
    }

    const data = (await response.json()) as {
      models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
    };

    return (data.models || [])
      .filter(
        (model) => !model.supportedGenerationMethods || model.supportedGenerationMethods.includes('generateContent'),
      )
      .map((model) => (model.name || '').replace(/^models\//, ''))
      .filter(Boolean)
      .sort();
  }

  // OpenAI, Groq, OpenRouter — OpenAI-compatible model listing.
  const base = openAiCompatibleBase(creds);
  const response = await safeFetch(creds, `${base}/models`, {
    headers: { Authorization: `Bearer ${apiKey}` },
  });

  if (!response.ok) {
    throw friendlyHttpError(creds, response.status, await response.text().catch(() => ''));
  }

  const data = (await response.json()) as { data?: Array<{ id?: string }> };
  let ids = (data.data || []).map((model) => model.id || '').filter(Boolean);

  if (creds.provider === 'openai') {
    ids = ids.filter(
      (id) =>
        /^(gpt-|o\d|chatgpt-)/.test(id) &&
        !/embedding|tts|whisper|dall-e|audio|realtime|search|transcribe|moderation/i.test(id),
    );
  }

  return ids.sort().slice(0, 300);
}

/** Validates credentials against the provider and returns the model list. */
export async function validateProvider(creds: ProviderCredentials): Promise<string[]> {
  try {
    return await listProviderModels(creds);
  } catch (error) {
    if (error instanceof ProviderError) {
      throw error;
    }

    throw new ProviderError(
      502,
      `${labelSafe(creds)} validation failed: ${redactSecrets(String((error as Error)?.message || error)).slice(0, 200)}`,
    );
  }
}

function labelSafe(creds: ProviderCredentials) {
  return PROVIDER_LABELS[creds.provider] || 'Provider';
}

/* ------------------------------------------------------------------ */
/* Streaming chat completions                                          */
/* ------------------------------------------------------------------ */

async function* sseDataEvents(response: Response): AsyncGenerator<string> {
  if (!response.body) {
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let dataLines: string[] = [];

  const flush = (): string | null => {
    if (dataLines.length === 0) {
      return null;
    }

    const payload = dataLines.join('\n');
    dataLines = [];

    return payload;
  };

  while (true) {
    const { done, value } = await reader.read();

    if (done) {
      break;
    }

    buffer += decoder.decode(value, { stream: true });

    let newlineIndex: number;

    while ((newlineIndex = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, newlineIndex).replace(/\r$/, '');
      buffer = buffer.slice(newlineIndex + 1);

      if (line === '') {
        const payload = flush();

        if (payload !== null) {
          yield payload;
        }

        continue;
      }

      if (line.startsWith(':')) {
        continue;
      }

      if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).replace(/^ /, ''));
      } else if (line.startsWith('event:')) {
        // Event type is carried in the JSON payload for Anthropic; keep data lines only.
      }
    }
  }

  const tail = flush();

  if (tail !== null) {
    yield tail;
  }
}

function normalizeTurns(messages: ChatTurn[]): ChatTurn[] {
  const merged: ChatTurn[] = [];

  for (const message of messages) {
    if (!message || (message.role !== 'user' && message.role !== 'assistant')) {
      continue;
    }

    const content = typeof message.content === 'string' ? message.content : '';
    const last = merged[merged.length - 1];

    if (last && last.role === message.role) {
      last.content += `\n\n${content}`;
    } else {
      merged.push({ role: message.role, content });
    }
  }

  // Some providers require the conversation to start with a user turn.
  while (merged.length > 0 && merged[0].role !== 'user') {
    merged.shift();
  }

  return merged.length > 0 ? merged : [{ role: 'user', content: 'Continue.' }];
}

function parseUsageNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

async function* streamOpenAiCompatible(
  creds: ProviderCredentials,
  model: string,
  system: string,
  turns: ChatTurn[],
  maxTokens: number,
  signal?: AbortSignal,
): AsyncGenerator<ProviderStreamEvent> {
  const apiKey = creds.provider === 'ollama' ? creds.apiKey || '' : requireKey(creds);
  const base = openAiCompatibleBase(creds);
  const headers: Record<string, string> = { 'content-type': 'application/json' };

  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  if (creds.provider === 'openrouter') {
    headers['HTTP-Referer'] = process.env.HERA_PUBLIC_URL || 'http://localhost:5173';
    headers['X-Title'] = 'Hera AI';
  }

  const isOpenAiReasoning = creds.provider === 'openai' && /^o\d/.test(model);

  const body: Record<string, unknown> = {
    model,
    stream: true,
    messages: [
      { role: isOpenAiReasoning ? 'developer' : 'system', content: system },
      ...turns.map((turn) => ({ role: turn.role, content: turn.content })),
    ],
  };

  // Most OpenAI-compatible endpoints accept max_tokens; newer OpenAI reasoning models use max_completion_tokens.
  if (isOpenAiReasoning) {
    body.max_completion_tokens = maxTokens;
  } else {
    body.max_tokens = maxTokens;
  }

  const response = await safeFetch(creds, `${base}/chat/completions`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal,
  });

  if (!response.ok) {
    throw friendlyHttpError(creds, response.status, await response.text().catch(() => ''));
  }

  let finishReason: 'stop' | 'length' = 'stop';
  let usage: { promptTokens?: number; completionTokens?: number } | undefined;
  let finished = false;

  for await (const payload of sseDataEvents(response)) {
    if (payload === '[DONE]') {
      break;
    }

    let parsed: any;

    try {
      parsed = JSON.parse(payload);
    } catch {
      continue;
    }

    if (parsed.error) {
      throw new ProviderError(
        502,
        `${labelSafe(creds)} stream error: ${redactSecrets(String(parsed.error.message || parsed.error)).slice(0, 240)}`,
      );
    }

    const choice = parsed.choices?.[0];
    const delta = choice?.delta?.content;

    if (typeof delta === 'string' && delta.length > 0) {
      yield { type: 'text', text: delta };
    }

    if (choice?.finish_reason === 'length') {
      finishReason = 'length';
    } else if (choice?.finish_reason && choice.finish_reason !== 'length') {
      finishReason = finishReason === 'length' ? 'length' : 'stop';
    }

    if (parsed.usage) {
      usage = {
        promptTokens: parseUsageNumber(parsed.usage.prompt_tokens ?? parsed.usage.input_tokens),
        completionTokens: parseUsageNumber(parsed.usage.completion_tokens ?? parsed.usage.output_tokens),
      };
    }

    if (choice?.finish_reason) {
      finished = true;
    }
  }

  void finished;
  yield { type: 'done', finishReason, usage };
}

async function* streamAnthropic(
  creds: ProviderCredentials,
  model: string,
  system: string,
  turns: ChatTurn[],
  maxTokens: number,
  signal?: AbortSignal,
): AsyncGenerator<ProviderStreamEvent> {
  const apiKey = requireKey(creds);
  const response = await safeFetch(creds, 'https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      system,
      max_tokens: maxTokens,
      stream: true,
      messages: turns.map((turn) => ({ role: turn.role, content: turn.content })),
    }),
    signal,
  });

  if (!response.ok) {
    throw friendlyHttpError(creds, response.status, await response.text().catch(() => ''));
  }

  let finishReason: 'stop' | 'length' = 'stop';
  const usage: { promptTokens?: number; completionTokens?: number } = {};

  for await (const payload of sseDataEvents(response)) {
    let parsed: any;

    try {
      parsed = JSON.parse(payload);
    } catch {
      continue;
    }

    if (parsed.type === 'error') {
      throw new ProviderError(
        502,
        `Anthropic stream error: ${redactSecrets(String(parsed.error?.message || '')).slice(0, 240)}`,
      );
    }

    if (parsed.type === 'message_start') {
      usage.promptTokens = parseUsageNumber(parsed.message?.usage?.input_tokens);
    }

    if (
      parsed.type === 'content_block_delta' &&
      parsed.delta?.type === 'text_delta' &&
      typeof parsed.delta.text === 'string'
    ) {
      yield { type: 'text', text: parsed.delta.text };
    }

    if (parsed.type === 'message_delta') {
      const stop = parsed.delta?.stop_reason;

      if (stop === 'max_tokens') {
        finishReason = 'length';
      }

      if (parsed.usage?.output_tokens !== undefined) {
        usage.completionTokens = parseUsageNumber(parsed.usage.output_tokens);
      }
    }
  }

  yield { type: 'done', finishReason, usage };
}

async function* streamGoogle(
  creds: ProviderCredentials,
  model: string,
  system: string,
  turns: ChatTurn[],
  maxTokens: number,
  signal?: AbortSignal,
): AsyncGenerator<ProviderStreamEvent> {
  const apiKey = requireKey(creds);
  const modelId = model.replace(/^models\//, '');
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`;
  const contents = () =>
    turns.map((turn) => ({ role: turn.role === 'assistant' ? 'model' : 'user', parts: [{ text: turn.content }] }));

  let response = await safeFetch(creds, url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: system ? { parts: [{ text: system }] } : undefined,
      contents: contents(),
      generationConfig: { maxOutputTokens: maxTokens },
    }),
    signal,
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => '');

    /*
     * Some Gemini preview models reject systemInstruction / developer instructions.
     * Retry once with the instructions folded into the first user turn.
     */
    if (response.status === 400 && /developer instruction|system_?instruction/i.test(detail) && system) {
      const fallbackTurns = turns.map((turn, index) =>
        index === 0 && turn.role === 'user' ? { ...turn, content: `${system}\n\n${turn.content}` } : turn,
      );

      response = await safeFetch(creds, url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          contents: fallbackTurns.map((turn) => ({
            role: turn.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: turn.content }],
          })),
          generationConfig: { maxOutputTokens: maxTokens },
        }),
        signal,
      });

      if (!response.ok) {
        throw friendlyHttpError(creds, response.status, await response.text().catch(() => ''));
      }
    } else {
      throw friendlyHttpError(creds, response.status, detail);
    }
  }

  let finishReason: 'stop' | 'length' = 'stop';
  let usage: { promptTokens?: number; completionTokens?: number } | undefined;

  for await (const payload of sseDataEvents(response)) {
    let parsed: any;

    try {
      parsed = JSON.parse(payload);
    } catch {
      continue;
    }

    if (parsed.error) {
      throw new ProviderError(
        502,
        `Google Gemini error: ${redactSecrets(String(parsed.error.message || '')).slice(0, 240)}`,
      );
    }

    const candidate = parsed.candidates?.[0];
    const parts = candidate?.content?.parts;

    if (Array.isArray(parts)) {
      for (const part of parts) {
        if (typeof part?.text === 'string' && part.text.length > 0) {
          yield { type: 'text', text: part.text };
        }
      }
    }

    if (candidate?.finishReason === 'MAX_TOKENS') {
      finishReason = 'length';
    }

    if (parsed.usageMetadata) {
      usage = {
        promptTokens: parseUsageNumber(parsed.usageMetadata.promptTokenCount),
        completionTokens: parseUsageNumber(parsed.usageMetadata.candidatesTokenCount),
      };
    }
  }

  yield { type: 'done', finishReason, usage };
}

export interface StreamChatOptions {
  model: string;
  system: string;
  turns: ChatTurn[];
  maxTokens?: number;
  signal?: AbortSignal;
}

/** Streams a chat completion from any supported provider as normalized events. */
export function streamProviderChat(
  creds: ProviderCredentials,
  options: StreamChatOptions,
): AsyncGenerator<ProviderStreamEvent> {
  const maxTokens = options.maxTokens ?? 8192;
  const turns = normalizeTurns(options.turns);

  if (!options.model || typeof options.model !== 'string') {
    throw new ProviderError(400, 'No model selected for this project.');
  }

  switch (creds.provider) {
    case 'openai':
    case 'groq':
    case 'openrouter':
    case 'ollama':
      return streamOpenAiCompatible(creds, options.model, options.system, turns, maxTokens, options.signal);
    case 'anthropic':
      return streamAnthropic(creds, options.model, options.system, turns, maxTokens, options.signal);
    case 'google':
      return streamGoogle(creds, options.model, options.system, turns, maxTokens, options.signal);
    default:
      throw new ProviderError(400, 'Unsupported provider');
  }
}
