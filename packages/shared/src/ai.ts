import { z } from 'zod';
import { CHARACTER_ACTIONS } from './longread-visual.js';

/**
 * PR 560: the shared words of the AI layer. The layer itself (provider, consent, limits, journal) lives on the server; these
 * constants and schemas are what the server and the screens agree on. Nothing here talks to a provider.
 */

/** What an organization may switch on. A function is offered to authors only when the organization allows it here. */
export const AI_FEATURES = ['translate', 'exercise', 'image', 'image_description', 'image_animation', 'ask', 'summary', 'structure', 'analysis', 'reminder'] as const;
/** Stage 27.20: what the helper itself can do (the first card of the AI page); the other functions serve the editors. */
export const AI_ASSISTANT_ABILITIES = ['ask', 'exercise', 'summary', 'structure', 'analysis', 'reminder'] as const;
export const AI_EDITOR_FUNCTIONS = ['translate', 'image', 'image_description', 'image_animation'] as const;
export const AI_STYLES = ['friendly', 'business', 'brief'] as const;
export const AI_MODELS = ['fast', 'balanced', 'advanced'] as const;
/** Who may talk to the helper; the same five names as the roles of the app. */
export const AI_ROLES = ['admin', 'manager', 'instructor', 'mentor', 'learner'] as const;
export const AI_LANGUAGES = ['ru', 'en', 'kk', 'zh'] as const;
export const AI_MAX_INSTRUCTION = 2000;
export const AI_MAX_NAME = 40;
const AI_MAX_QUESTION = 2000;
export type AiFeature = (typeof AI_FEATURES)[number];

/** Grows when the consent text changes: an organization that agreed to an older text has to agree again. */
export const AI_CONSENT_VERSION = 2;
/** The longest text sent in one request; only the selected text goes out, never a whole material. */
export const AI_MAX_INPUT_CHARS = 20_000;
const AI_MAX_MONTHLY_LIMIT = 100_000;
const AI_MAX_DAILY_USER_LIMIT = 1_000;
export const AI_DEFAULT_MONTHLY_LIMIT = 200;
export const AI_DEFAULT_DAILY_USER_LIMIT = 20;

export const AI_OUTCOMES = ['ok', 'refused', 'error'] as const;
export type AiOutcome = (typeof AI_OUTCOMES)[number];

export const aiFeatureSchema = z.enum(AI_FEATURES);

/** How the helper looks and talks (stage 27.20). `name` may be empty: the screens then show the default name. */
export const aiProfileSchema = z.object({
  name: z.string().trim().max(AI_MAX_NAME),
  style: z.enum(AI_STYLES),
  model: z.enum(AI_MODELS),
  languages: z.array(z.enum(AI_LANGUAGES)).min(1).max(AI_LANGUAGES.length).transform((list) => AI_LANGUAGES.filter((item) => list.includes(item))),
  instruction: z.string().trim().max(AI_MAX_INSTRUCTION),
  sources: z.object({ materials: z.boolean(), courses: z.boolean(), results: z.boolean().default(false) }).strict(),
  roles: z.array(z.enum(AI_ROLES)).max(AI_ROLES.length).transform((list) => AI_ROLES.filter((item) => list.includes(item))),
  noPersonalData: z.boolean(),
}).strict();
export type AiProfile = z.infer<typeof aiProfileSchema>;
export const defaultAiProfile: AiProfile = {
  name: '', style: 'friendly', model: 'balanced', languages: [...AI_LANGUAGES], instruction: '',
  sources: { materials: true, courses: true, results: false }, roles: ['admin', 'manager', 'instructor'], noPersonalData: true,
};

/** What the administrator saves. `consent: true` records the agreement to send the selected text to an outside service. */
export const aiSettingsInputSchema = z.object({
  enabled: z.boolean(),
  features: z.array(aiFeatureSchema).max(AI_FEATURES.length).transform((list) => [...new Set(list)]),
  monthlyLimit: z.number().int().min(0).max(AI_MAX_MONTHLY_LIMIT),
  dailyUserLimit: z.number().int().min(0).max(AI_MAX_DAILY_USER_LIMIT),
  consent: z.boolean(),
  /** Absent = keep what is saved. */
  profile: aiProfileSchema.optional(),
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

/** A question to the helper: one message and a few earlier turns of the same open window (nothing is saved). */
export const aiAskInputSchema = z.object({
  text: z.string().trim().min(1).max(AI_MAX_QUESTION),
  history: z.array(z.object({ role: z.enum(['user', 'assistant']), text: z.string().trim().min(1).max(AI_MAX_INPUT_CHARS) }).strict()).max(6).optional(),
  language: z.enum(AI_LANGUAGES).optional(),
}).strict();
export type AiAskInput = z.infer<typeof aiAskInputSchema>;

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
  profile: AiProfile;
  /** What the helper may read from the organization: counts only. */
  sources: { materials: number; courses: number };
};
export type AiUsage = {
  /** The last 14 days (oldest first), one row per day, requests that were not refused. */
  days: { date: string; count: number }[];
  month: { used: number; limit: number; byFeature: Partial<Record<AiFeature, number>> };
  recent: { id: string; at: string; feature: AiFeature; outcome: AiOutcome; inputChars: number; outputChars: number; durationMs: number; user: { id: string; name: string } | null }[];
};
