export type ProviderKind = 'openai' | 'anthropic' | 'google' | 'groq' | 'openrouter' | 'ollama';

export interface ProjectRecord {
  id: string;
  ownerUid: string;
  name: string;
  description: string;
  providerId: string | null;
  model: string | null;
  fileCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface PublicProvider {
  id: string;
  provider: ProviderKind;
  label: string;
  last4: string | null;
  baseUrl: string | null;
  models: string[];
  isValidated: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UsageRecord {
  id: string;
  projectId: string | null;
  provider: string;
  model: string;
  kind: 'chat' | 'enhancer';
  promptTokens: number | null;
  completionTokens: number | null;
  totalTokens: number | null;
  status: 'ok' | 'error' | 'aborted';
  error?: string | null;
  createdAt: string;
}

export interface UserProfile {
  displayName: string | null;
  email: string | null;
  defaultProviderId: string | null;
  defaultModel: string | null;
  preferences?: Record<string, unknown>;
  createdAt?: string;
  updatedAt?: string;
  isAdmin?: boolean;
  status?: 'active' | 'suspended';
}

export interface AdminUserRow {
  uid: string;
  email: string | null;
  displayName: string | null;
  role: string;
  status?: 'active' | 'suspended';
  createdAt: string;
  projectCount: number;
}

export const PROVIDER_OPTIONS: Array<{
  value: ProviderKind;
  label: string;
  keyLabel: string;
  keyPlaceholder: string;
  needsBaseUrl?: boolean;
}> = [
  { value: 'openai', label: 'OpenAI', keyLabel: 'API key', keyPlaceholder: 'sk-…' },
  { value: 'anthropic', label: 'Anthropic (Claude)', keyLabel: 'API key', keyPlaceholder: 'sk-ant-…' },
  { value: 'google', label: 'Google Gemini', keyLabel: 'API key', keyPlaceholder: 'AIza…' },
  { value: 'groq', label: 'Groq', keyLabel: 'API key', keyPlaceholder: 'gsk_…' },
  { value: 'openrouter', label: 'OpenRouter', keyLabel: 'API key', keyPlaceholder: 'sk-or-v1-…' },
  {
    value: 'ollama',
    label: 'Ollama (self-hosted or local)',
    keyLabel: 'API key (optional)',
    keyPlaceholder: 'Leave empty unless your server requires one',
    needsBaseUrl: true,
  },
];

export function providerLabel(kind: string): string {
  return PROVIDER_OPTIONS.find((option) => option.value === kind)?.label || kind;
}

export function formatDateTime(value: string | undefined | null): string {
  if (!value) {
    return '—';
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return '—';
  }

  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatTokens(value: number | null | undefined): string {
  if (value === null || value === undefined) {
    return '—';
  }

  return value.toLocaleString();
}
