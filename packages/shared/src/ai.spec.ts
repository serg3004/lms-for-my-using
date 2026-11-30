import { describe, expect, it } from 'vitest';

import { AI_FEATURES, AI_MAX_INPUT_CHARS, aiDraftInputSchema, aiSettingsInputSchema } from './ai.js';

describe('AI layer words (PR 560)', () => {
  const settings = { enabled: false, features: [], monthlyLimit: 200, dailyUserLimit: 20, consent: false };

  it('accepts the default settings and drops a repeated function', () => {
    expect(aiSettingsInputSchema.parse(settings)).toEqual(settings);
    expect(aiSettingsInputSchema.parse({ ...settings, features: ['translate', 'translate', 'image'] }).features).toEqual(['translate', 'image']);
  });

  it('refuses an unknown function, an out-of-range limit and an extra field', () => {
    for (const bad of [{ ...settings, features: ['nope'] }, { ...settings, monthlyLimit: -1 }, { ...settings, dailyUserLimit: 1001 }, { ...settings, extra: true }, { ...settings, monthlyLimit: 1.5 }]) {
      expect(aiSettingsInputSchema.safeParse(bad).success).toBe(false);
    }
  });

  it('limits what one request may send to the selected text', () => {
    expect(aiDraftInputSchema.safeParse({ feature: AI_FEATURES[0], text: ' ' }).success).toBe(false);
    expect(aiDraftInputSchema.safeParse({ feature: 'translate', text: 'a'.repeat(AI_MAX_INPUT_CHARS + 1) }).success).toBe(false);
    expect(aiDraftInputSchema.safeParse({ feature: 'translate', text: 'Привет', language: 'de' }).success).toBe(false);
    expect(aiDraftInputSchema.parse({ feature: 'translate', text: ' Привет ', language: 'en' })).toEqual({ feature: 'translate', text: 'Привет', language: 'en' });
  });
});
