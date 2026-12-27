export type Provider = 'anthropic' | 'openai' | 'google';

export interface Byok {
  provider: Provider | 'mock';
  apiKey: string;
  model: string;
}

export const PROVIDERS: { id: Provider; label: string }[] = [
  { id: 'anthropic', label: 'Anthropic' },
  { id: 'openai', label: 'OpenAI' },
  { id: 'google', label: 'Google' },
];

export const MODELS: Record<Provider, string[]> = {
  anthropic: ['claude-haiku-4-5', 'claude-sonnet-4-6', 'claude-opus-4-7'],
  openai: ['gpt-4o-mini', 'gpt-4o', 'o1-mini'],
  google: ['gemini-2.0-flash', 'gemini-2.5-pro'],
};

export const BYOK_HINT = 'Choose a provider and paste your API key in Settings to enable live AI.';
export const SHARED_PROGRESS = "Answering on the author's shared key, this takes a while. Add your own key in Settings for instant replies.";

export function loadByok(): Byok | null {
  if (typeof window === 'undefined') return null;
  try {
    const b = JSON.parse(localStorage.getItem('byok') ?? 'null') as Byok | null;
    if (b && b.provider && b.apiKey && b.model) return b;
  } catch {
    /* ignore */
  }
  return null;
}
