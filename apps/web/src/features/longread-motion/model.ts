import { createContext } from 'react';
import { longreadMotionSchema, type LongreadBlockSettings, type LongreadMotion } from '@lms/shared/longread-theme';

/** The animation settings of the longread being read; null = the reader looks as before. */
export const MotionContext = createContext<LongreadMotion | null>(null);

/** Settings from the server; anything that does not pass the rules means no animations. */
export function readMotion(theme: unknown): LongreadMotion | null {
  const raw = theme && typeof theme === 'object' ? (theme as { motion?: unknown }).motion : undefined;
  const parsed = longreadMotionSchema.safeParse(raw);
  return parsed.success && raw !== undefined ? parsed.data : null;
}

/** What one block does: its own choice wins, then the longread default (only while the main switch is on). */
export function blockMotion(settings: LongreadBlockSettings | undefined, motion: LongreadMotion | null) {
  const effect = settings?.effect ?? (motion?.enabled ? motion.effect : 'none');
  if (effect === 'none') return null;
  return { effect, speed: settings?.speed ?? (motion?.enabled ? motion.speed : 'normal'), delay: settings?.delay ?? 0 };
}

/** Motion is skipped when the system asks for less of it, on small devices and when the user paused it. */
export function motionBlocked(): boolean {
  try {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
    const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
    return (nav.hardwareConcurrency ?? 8) <= 2 || (nav.deviceMemory ?? 8) <= 1 || nav.connection?.saveData === true;
  } catch { return false; }
}
export const PAUSE_KEY = 'lms.longreadMotionPaused';

/** Whether a chapter needs the «stop animations» button. Characters, animations and moving pictures move without any setting. */
export function chapterMoves(motion: { enabled?: boolean } | null | undefined, blocks: { settings?: { effect?: string } | null }[]) {
  const media = /"type":"(character|animation)"|"motion":\{/.test(JSON.stringify(blocks));
  return { media, animated: media || Boolean(motion?.enabled) || blocks.some((block) => block.settings?.effect && block.settings.effect !== 'none') };
}
