import { WORK_DIR } from '~/utils/constants';
import { getSystemPrompt } from './prompts';
import { listProjectFiles } from '~/lib/.server/data.server';
import { streamProviderChat, type ChatTurn, type ProviderCredentials, type ProviderStreamEvent } from './providers';

export type { ProviderStreamEvent };

export interface WireMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export interface ProjectContextInput {
  projectName?: string;
  manifest?: unknown;
}

const MAX_MESSAGES = 200;
const MAX_MESSAGE_CHARS = 200_000;

/** Validates and normalizes the messages array sent by the browser. */
export function sanitizeMessages(input: unknown): WireMessage[] {
  if (!Array.isArray(input)) {
    return [];
  }

  const messages: WireMessage[] = [];

  for (const raw of input.slice(-MAX_MESSAGES)) {
    if (!raw || typeof raw !== 'object') {
      continue;
    }

    const role = (raw as any).role;
    const content = (raw as any).content;

    if ((role !== 'user' && role !== 'assistant') || typeof content !== 'string' || content.length === 0) {
      continue;
    }

    messages.push({ role, content: content.slice(0, MAX_MESSAGE_CHARS) });
  }

  return messages;
}

export function buildProjectContext(projectName: string, paths: string[]): string {
  const cleanPaths = paths
    .filter((path) => typeof path === 'string' && path.length > 0 && path.length < 300)
    .slice(0, 500);

  const listing = cleanPaths.length > 0 ? cleanPaths.join('\n') : '(the project is currently empty)';

  return `<project_context>
  Project name: ${projectName || 'Untitled project'}
  Workspace root: ${WORK_DIR}
  Current project files (${cleanPaths.length}):
${listing}
  Note: file contents are not shown here. Use a read action to fetch a file before editing it when you are unsure of its exact content. The listing may not include node_modules or .git.
</project_context>`;
}

export async function resolveProjectManifest(
  uid: string,
  projectId: string,
  projectName: string,
  clientManifest: unknown,
): Promise<string> {
  let paths: string[] = [];

  if (Array.isArray(clientManifest)) {
    paths = clientManifest
      .filter((path): path is string => typeof path === 'string')
      .map((path) => path.replace(/^\.\//, ''));
  }

  if (paths.length === 0) {
    try {
      const files = await listProjectFiles(uid, projectId);
      paths = files.map((file) => file.path);
    } catch {
      paths = [];
    }
  }

  return buildProjectContext(projectName, paths);
}

export function buildSystemPrompt(projectContext: string): string {
  return getSystemPrompt(WORK_DIR, projectContext);
}

export interface ProviderStreamOptions {
  creds: ProviderCredentials;
  model: string;
  system: string;
  messages: WireMessage[];
  maxTokens?: number;
  signal?: AbortSignal;
}

/** Converts client messages into provider turns (drops leading assistant turns, keeps order). */
export function toProviderTurns(messages: WireMessage[]): ChatTurn[] {
  const turns: ChatTurn[] = [];

  for (const message of messages) {
    if (message.role === 'user' || message.role === 'assistant') {
      turns.push({ role: message.role, content: message.content });
    }
  }

  while (turns.length > 0 && turns[0].role !== 'user') {
    turns.shift();
  }

  return turns;
}

export function streamChat(options: ProviderStreamOptions): AsyncGenerator<ProviderStreamEvent> {
  return streamProviderChat(options.creds, {
    model: options.model,
    system: options.system,
    turns: toProviderTurns(options.messages),
    maxTokens: options.maxTokens,
    signal: options.signal,
  });
}
