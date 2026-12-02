import { z } from 'zod';
import { CHARACTER_ACTIONS } from './longread-visual.js';

/**
 * PR 560: the shared words of the AI layer. The layer itself (provider, consent, limits, journal) lives on the server; these
 * constants and schemas are what the server and the screens agree on. Nothing here talks to a provider.
 */

/** What an organization may switch on. A function is offered to authors only when the organization allows it here. */
export const AI_FEATURES = ['translate', 'exercise', 'image', 'image_description', 'image_animation'] as const;
export type AiFeature = (typeof AI_FEATURES)[number];

/** Grows when the consent text changes: an organization that agreed to an older text has to agree again. */
export const AI_CONSENT_VERSION = 2;
/** The longest text sent in one request; only the selected text goes out, never a whole material. */
export const AI_MAX_INPUT_CHARS = 20_000;
export const AI_MAX_MONTHLY_LIMIT = 100_000;
export const AI_MAX_DAILY_USER_LIMIT = 1_000;
export const AI_DEFAULT_MONTHLY_LIMIT = 200;
export const AI_DEFAULT_DAILY_USER_LIMIT = 20;

export const AI_OUTCOMES = ['ok', 'refused', 'error'] as const;
export type AiOutcome = (typeof AI_OUTCOMES)[number];

export const aiFeatureSchema = z.enum(AI_FEATURES);

/** What the administrator saves. `consent: true` records the agreement to send the selected text to an outside service. */
export const aiSettingsInputSchema = z.object({
  enabled: z.boolean(),
  features: z.array(aiFeatureSchema).max(AI_FEATURES.length).transform((list) => [...new Set(list)]),
  monthlyLimit: z.number().int().min(0).max(AI_MAX_MONTHLY_LIMIT),
  dailyUserLimit: z.number().int().min(0).max(AI_MAX_DAILY_USER_LIMIT),
  consent: z.boolean(),
}).strict();
export type AiSettingsInput = z.infer<typeof aiSettingsInputSchema>;

/** What an author asks for. `language` is only meaningful for translation. */
export const aiDraftInputSchema = z.object({
  feature: aiFeatureSchema,
  text: z.string().trim().min(1).max(AI_MAX_INPUT_CHARS),
  language: z.enum(['ru', 'en', 'kk', 'zh']).optional(),
}).strict();
export const aiAnimationInputSchema = z.object({
  feature: z.literal('image_animation'),
  action: z.enum(CHARACTER_ACTIONS),
  image: z.string().min(4).max(96_000).regex(/^[A-Za-z0-9+/]+={0,2}$/).refine((value) => value.length % 4 === 0),
}).strict();
export type AiAnimationInput = z.infer<typeof aiAnimationInputSchema>;
export type AiAnimationDraft = { draft: true; webp: string };
export type AiDraftInput = z.infer<typeof aiDraftInputSchema>;

/** What the editor learns: whether anything is available and which functions. No settings, no limits, no provider name. */
export type AiStatus = { available: boolean; features: AiFeature[] };
export type AiDraft = { draft: true; text: string };

export type AiSettings = {
  enabled: boolean;
  features: AiFeature[];
  monthlyLimit: number;
  dailyUserLimit: number;
  consent: { accepted: boolean; current: boolean; version: number | null; at: string | null; by: { id: string; name: string } | null };
  /** True when the server has a provider (not the "off" stub); the switch is useless until then. */
  providerConfigured: boolean;
  consentVersion: number;
};
export type AiUsage = {
  month: { used: number; limit: number; byFeature: Partial<Record<AiFeature, number>> };
  recent: { id: string; at: string; feature: AiFeature; outcome: AiOutcome; inputChars: number; outputChars: number; durationMs: number; user: { id: string; name: string } | null }[];
};
