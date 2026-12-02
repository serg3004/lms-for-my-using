import type { LongreadImageMotion } from '@lms/shared/longread-visual';

type Preset = LongreadImageMotion['preset'];
type PartMotion = LongreadImageMotion['parts'][number]['motion'];
type Part = LongreadImageMotion['parts'][number];

/**
 * `frames` are the two ends of a movement. A progressive movement goes there once and stays (zoom, reveal); an oscillating one goes there and back.
 * «Reduce motion» and print show the end of a progressive movement and the unchanged picture for an oscillating one.
 */
export type MotionKind = { frames: [Keyframe, Keyframe]; ms: number; progressive: boolean; spin?: boolean };

export const PRESET_KINDS: Record<Preset, MotionKind> = {
  zoom: { frames: [{ transform: 'scale(1)' }, { transform: 'scale(1.2)' }], ms: 6000, progressive: true },
  panRight: { frames: [{ transform: 'scale(1.15) translateX(-5%)' }, { transform: 'scale(1.15) translateX(5%)' }], ms: 7000, progressive: true },
  panLeft: { frames: [{ transform: 'scale(1.15) translateX(5%)' }, { transform: 'scale(1.15) translateX(-5%)' }], ms: 7000, progressive: true },
  kenBurns: { frames: [{ transform: 'scale(1) translate(0, 0)' }, { transform: 'scale(1.2) translate(-3%, -2%)' }], ms: 9000, progressive: true },
  sway: { frames: [{ transform: 'rotate(-1.5deg) scale(1.03)' }, { transform: 'rotate(1.5deg) scale(1.03)' }], ms: 3500, progressive: false },
  jump: { frames: [{ transform: 'translateY(0)' }, { transform: 'translateY(-6%)' }], ms: 450, progressive: false },
  tilt: { frames: [{ transform: 'rotate(0deg)' }, { transform: 'rotate(5deg)' }], ms: 700, progressive: false },
  pulse: { frames: [{ transform: 'scale(1)' }, { transform: 'scale(1.04)' }], ms: 1200, progressive: false },
  revealLeft: { frames: [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], ms: 1400, progressive: true },
  revealBottom: { frames: [{ clipPath: 'inset(100% 0 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], ms: 1400, progressive: true },
  revealCircle: { frames: [{ clipPath: 'circle(0% at 50% 50%)' }, { clipPath: 'circle(75% at 50% 50%)' }], ms: 1600, progressive: true },
  shimmer: { frames: [{ filter: 'brightness(1)' }, { filter: 'brightness(1.18) saturate(1.1)' }], ms: 1800, progressive: false },
};
export const PART_KINDS: Record<PartMotion, MotionKind> = {
  sway: { frames: [{ transform: 'rotate(-4deg)' }, { transform: 'rotate(4deg)' }], ms: 1800, progressive: false },
  pulse: { frames: [{ transform: 'scale(1)' }, { transform: 'scale(1.06)' }], ms: 1000, progressive: false },
  rotate: { frames: [{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }], ms: 4000, progressive: true, spin: true },
  appear: { frames: [{ transform: 'scale(0.85)', opacity: 0.2 }, { transform: 'scale(1)', opacity: 1 }], ms: 900, progressive: true },
  float: { frames: [{ transform: 'translateY(-3%)' }, { transform: 'translateY(3%)' }], ms: 2400, progressive: false },
  glow: { frames: [{ filter: 'brightness(1)' }, { filter: 'brightness(1.35)' }], ms: 1400, progressive: false },
};
const SPEED = { slow: 1.6, normal: 1, fast: 0.6 } as const;
/** The pause between steps, and the time a step takes to settle, in milliseconds. */
export const STEP_MS = { slow: 3500, normal: 2500, fast: 1500 } as const;
/** Parts start one after another in their listed order, plus the author's own delay. */
export const PART_STAGGER_MS = 500;

export function timingOf(kind: MotionKind, motion: Pick<LongreadImageMotion, 'speed' | 'repeat'>, delayMs = 0): KeyframeAnimationOptions {
  const loop = motion.repeat === 'loop';
  const base = { duration: Math.round(kind.ms * SPEED[motion.speed]), delay: delayMs, easing: kind.spin ? 'linear' : 'ease-in-out', fill: 'both' as const };
  if (kind.progressive) return loop ? { ...base, iterations: Infinity, direction: kind.spin ? 'normal' : 'alternate' } : { ...base, iterations: 1, direction: 'normal' };
  return { ...base, iterations: loop ? Infinity : 2, direction: 'alternate' };
}

const n = (value: number) => Number(value.toFixed(2));
function box(part: Part) {
  const xs = part.points.map((p) => p.x), ys = part.points.map((p) => p.y);
  const [x1, x2, y1, y2] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)] as const;
  return { x1, x2, y1, y2, cx: (x1 + x2) / 2, cy: (y1 + y2) / 2 };
}
/** The mask that cuts one area out of the picture copy; the area is a share of the picture, so it fits every size. */
export function clipPathOf(part: Part): string {
  const { x1, x2, y1, y2, cx, cy } = box(part);
  if (part.shape === 'rect') return `inset(${n(y1)}% ${n(100 - x2)}% ${n(100 - y2)}% ${n(x1)}%)`;
  if (part.shape === 'ellipse') return `ellipse(${n((x2 - x1) / 2)}% ${n((y2 - y1) / 2)}% at ${n(cx)}% ${n(cy)}%)`;
  return `polygon(${part.points.map((p) => `${n(p.x)}% ${n(p.y)}%`).join(', ')})`;
}
export function originOf(part: Part): string { const { cx, cy } = box(part); return `${n(cx)}% ${n(cy)}%`; }

export function stepTransform(step: LongreadImageMotion['steps'][number] | undefined): { transform: string; opacity: number } {
  if (!step) return { transform: 'none', opacity: 1 };
  return { transform: `translate(${step.x}%, ${step.y}%) rotate(${step.rotate}deg) scale(${step.scale / 100})`, opacity: step.opacity / 100 };
}

export const newId = () => crypto.randomUUID();
export function emptyMotion(): LongreadImageMotion {
  return { mode: 'preset', preset: 'zoom', speed: 'normal', repeat: 'loop', printFrame: 'start', parts: [], steps: [], callouts: [] };
}
/** True when the movement would show something (an empty «parts» or «steps» mode has nothing to play). */
export function hasMotion(motion: LongreadImageMotion | undefined): motion is LongreadImageMotion {
  if (!motion) return false;
  return motion.mode === 'preset' || (motion.mode === 'parts' ? motion.parts.length > 0 : motion.steps.length > 0);
}
