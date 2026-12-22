import { z } from 'zod';

/** Stage 27.20: the helper («Помощник, эффекты и звук»). What a person chose is kept in the profile; the position and «less motion» stay on the device. */
export const HELPER_MASCOTS = ['lumo', 'cat', 'robot', 'owl', 'dragon', 'alien'] as const;
export const HELPER_CLICK_EFFECTS = ['none', 'confetti', 'stars', 'hearts', 'bubbles', 'sparks', 'ripple', 'emoji'] as const;
export const HELPER_SOUND_PACKS = ['soft', 'arcade', 'glass', 'drops', 'space'] as const;
export const HELPER_EMOJIS = ['🎉', '😀', '🔥', '⭐', '💜', '🚀', '🍀', '🐱', '🦄', '💡'] as const;
export const HELPER_SIZE = { min: 0.6, max: 1.6 } as const;

export const helperPrefsSchema = z.object({
  mascot: z.enum(HELPER_MASCOTS),
  show: z.boolean(),
  size: z.number().min(HELPER_SIZE.min).max(HELPER_SIZE.max),
  clickFx: z.enum(HELPER_CLICK_EFFECTS),
  emoji: z.enum(HELPER_EMOJIS),
  pack: z.enum(HELPER_SOUND_PACKS),
  sound: z.boolean(),
  volume: z.number().min(0).max(1),
}).strict();
export type HelperPrefs = z.infer<typeof helperPrefsSchema>;

export const defaultHelperPrefs: HelperPrefs = { mascot: 'lumo', show: true, size: 1, clickFx: 'confetti', emoji: '🎉', pack: 'soft', sound: true, volume: 0.7 };
