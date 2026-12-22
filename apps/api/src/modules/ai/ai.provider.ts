import type { AiAnimationInput, AiFeature } from '@lms/shared/ai';

/**
 * PR 560: what the rest of the server knows about an AI provider. A provider gets a function and the selected text and
 * returns text for a human to check; it never touches the database, and the layer never keeps what it returns.
 */
/** Stage 27.20: how the helper must talk; only the helper functions get it. `context` is a short list of titles of what the organization allows it to read. */
export type AiPersona = { name: string; style: 'friendly' | 'business' | 'brief'; model: 'fast' | 'balanced' | 'advanced'; instruction: string; languages: string[] };
export type AiProviderRequest = {
  feature: AiFeature; text: string; language?: string;
  persona?: AiPersona; context?: string; history?: { role: 'user' | 'assistant'; text: string }[];
};
export type AiProviderResult = { text: string };

export interface AiProvider {
  /** Short name written to the journal (never a key or an address). */
  readonly id: string;
  /** False for the "off" stub: nothing is configured, so the layer refuses before any limit is spent. */
  readonly configured: boolean;
  animate?(request: AiAnimationInput): Promise<string>;
  run(request: AiProviderRequest): Promise<AiProviderResult>;
}

/** Injection token of the provider chosen by `AI_PROVIDER`. */
export const AI_PROVIDER = Symbol('AI_PROVIDER');

/** The provider is switched off or failed; the message is safe to show (no provider detail, no text). */
export class AiUnavailableError extends Error {
  constructor(message = 'AI is not connected') {
    super(message);
    this.name = 'AiUnavailableError';
  }
}
