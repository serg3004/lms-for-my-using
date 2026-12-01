// @vitest-environment jsdom
import '../../i18n/index.js';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { imageMotionSchema, type LongreadImageMotion } from '@lms/shared/longread-visual';
import MotionImage from './MotionImage.js';
import { clipPathOf, hasMotion, timingOf, PRESET_KINDS, PART_KINDS } from './motion.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const motion = (value: Record<string, unknown>) => imageMotionSchema.parse(value) as LongreadImageMotion;
type Fake = { frames: Keyframe[]; options: KeyframeAnimationOptions; calls: string[]; target: Element };
let root: Root, container: HTMLDivElement, reduced = false, fakes: Fake[] = [];
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true }); reduced = false; fakes = [];
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: reduced && query.includes('reduce'), media: query, addEventListener() {}, removeEventListener() {} }));
  HTMLElement.prototype.animate = function (this: Element, frames: Keyframe[], options: KeyframeAnimationOptions) {
    const fake: Fake = { frames, options, calls: [], target: this }; fakes.push(fake);
    return { play: () => fake.calls.push('play'), pause: () => fake.calls.push('pause'), cancel: () => fake.calls.push('cancel'), finish: () => fake.calls.push('finish'), effect: { updateTiming: () => fake.calls.push('timing') } } as unknown as Animation;
  } as never;
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals(); vi.useRealTimers(); delete (HTMLElement.prototype as { animate?: unknown }).animate; });
const show = async (value: LongreadImageMotion, alt = 'Схема') => { await act(async () => root.render(<MotionImage url="https://files.invalid/a?sig=1" alt={alt} motion={value} />)); };
const button = () => container.querySelector<HTMLButtonElement>('.mi-btn')!;

describe('PR 591 movement of a picture', () => {
  it('plays a preset on the picture, pauses and plays again', async () => {
    await show(motion({ mode: 'preset', preset: 'zoom' }));
    expect(container.querySelector('img.mi-base')?.getAttribute('alt')).toBe('Схема');
    expect(fakes).toHaveLength(1);
    expect(fakes[0]!.options).toMatchObject({ iterations: Infinity, direction: 'alternate', duration: 6000 });
    expect(fakes[0]!.calls.at(-1)).toBe('play');
    expect(button().getAttribute('aria-label')).toBe('Пауза анимации');
    await act(async () => button().click());
    expect(fakes[0]!.calls.at(-1)).toBe('pause');
    expect(button().getAttribute('aria-label')).toBe('Включить анимацию');
    await act(async () => button().click());
    expect(fakes[0]!.calls.at(-1)).toBe('play');
  });
  it('shows the end state without movement under «reduce motion»', async () => {
    reduced = true;
    await show(motion({ mode: 'preset', preset: 'revealCircle' }));
    expect(fakes[0]!.calls).not.toContain('play');
    expect(fakes[0]!.calls).toContain('finish');
    expect(button().getAttribute('aria-label')).toBe('Включить анимацию');
    await act(async () => root.render(<MotionImage url="https://files.invalid/a" alt="" motion={motion({ mode: 'preset', preset: 'sway' })} />));
    expect(fakes.at(-1)!.calls).toContain('cancel');
    expect(fakes.at(-1)!.calls).not.toContain('play');
  });
  it('moves only the outlined areas, one after another', async () => {
    await show(motion({ mode: 'parts', repeat: 'once', parts: [
      { id: id(1), shape: 'rect', points: [{ x: 10, y: 20 }, { x: 40, y: 60 }], motion: 'sway' },
      { id: id(2), shape: 'ellipse', points: [{ x: 50, y: 50 }, { x: 90, y: 90 }], motion: 'appear', delay: 1 },
    ] }));
    const parts = container.querySelectorAll<HTMLImageElement>('img.mi-part');
    expect(parts).toHaveLength(2);
    expect(parts[0]!.getAttribute('aria-hidden')).toBe('true'); expect(parts[0]!.getAttribute('alt')).toBe('');
    expect(parts[0]!.style.clipPath).toBe('inset(20% 60% 40% 10%)');
    expect(fakes.map((fake) => fake.target)).toEqual([parts[0], parts[1]]);
    expect(fakes.map((fake) => fake.options.delay)).toEqual([0, 1500]);
    expect(container.querySelector('img.mi-base')).not.toBe(parts[0]);
  });
  it('goes through steps and shows callouts at their step', async () => {
    vi.useFakeTimers();
    await show(motion({ mode: 'steps', speed: 'normal', repeat: 'once',
      steps: [{ scale: 150, x: 10, y: 0, rotate: 0, opacity: 100 }, { scale: 200, x: 0, y: 0, rotate: 0, opacity: 100 }],
      callouts: [{ id: id(1), kind: 'marker', x: 20, y: 20, step: 1 }, { id: id(2), kind: 'label', x: 30, y: 30, text: 'Здесь', step: 2 }] }));
    const shown = () => Array.from(container.querySelectorAll('.mi-callout')).map((node) => node.hasAttribute('data-shown'));
    const world = () => container.querySelector<HTMLElement>('.mi-world')!;
    expect(shown()).toEqual([false, false]); expect(world().style.transform).toBe('none');
    await act(async () => { vi.advanceTimersByTime(2500); });
    expect(shown()).toEqual([true, false]); expect(world().style.transform).toContain('scale(1.5)');
    await act(async () => { vi.advanceTimersByTime(2500); });
    expect(shown()).toEqual([true, true]);
    await act(async () => { vi.advanceTimersByTime(10000); });
    expect(shown()).toEqual([true, true]);
  });
  it('keeps callouts readable and static under «reduce motion»', async () => {
    reduced = true;
    await show(motion({ mode: 'steps', steps: [{ scale: 150, x: 0, y: 0, rotate: 0, opacity: 100 }], callouts: [{ id: id(1), kind: 'label', x: 5, y: 5, text: 'Деталь', step: 1 }] }));
    expect(container.querySelector('.mi-callout')?.hasAttribute('data-shown')).toBe(true);
    expect(container.querySelector('.mi-callout')?.textContent).toBe('Деталь');
    expect(container.querySelector('.mi')?.hasAttribute('data-still')).toBe(true);
  });
  it('prints the frame the author chose', async () => {
    const steps = [{ scale: 150, x: 0, y: 0, rotate: 0, opacity: 100 }];
    const callouts = [{ id: id(1), kind: 'frame', x: 5, y: 5, step: 1 }];
    await show(motion({ mode: 'steps', printFrame: 'end', steps, callouts }));
    await act(async () => { window.dispatchEvent(new Event('beforeprint')); });
    expect(container.querySelector('.mi-callout')?.hasAttribute('data-shown')).toBe(true);
    await act(async () => { window.dispatchEvent(new Event('afterprint')); });
    expect(container.querySelector('.mi-callout')?.hasAttribute('data-shown')).toBe(false);
    await act(async () => root.render(<MotionImage url="https://files.invalid/a" alt="" motion={motion({ mode: 'steps', printFrame: 'start', steps, callouts })} />));
    await act(async () => { window.dispatchEvent(new Event('beforeprint')); });
    expect(container.querySelector('.mi-callout')?.hasAttribute('data-shown')).toBe(false);
    expect(container.querySelector('.mi-btn')?.className).toContain('lr-no-print');
  });
});

describe('movement model', () => {
  it('builds masks from shares of the picture', () => {
    const part = (shape: 'rect' | 'ellipse' | 'free', points: { x: number; y: number }[]) => ({ id: id(1), shape, points, motion: 'sway' as const, delay: 0 });
    expect(clipPathOf(part('rect', [{ x: 40, y: 60 }, { x: 10, y: 20 }]))).toBe('inset(20% 60% 40% 10%)');
    expect(clipPathOf(part('ellipse', [{ x: 10, y: 20 }, { x: 50, y: 60 }]))).toBe('ellipse(20% 20% at 30% 40%)');
    expect(clipPathOf(part('free', [{ x: 1, y: 2 }, { x: 3, y: 4 }, { x: 5, y: 1 }]))).toBe('polygon(1% 2%, 3% 4%, 5% 1%)');
  });
  it('treats a progressive movement as holding its end and an oscillating one as returning', () => {
    expect(timingOf(PRESET_KINDS.revealLeft, { speed: 'fast', repeat: 'once' })).toMatchObject({ iterations: 1, direction: 'normal', duration: 840 });
    expect(timingOf(PRESET_KINDS.pulse, { speed: 'normal', repeat: 'once' })).toMatchObject({ iterations: 2, direction: 'alternate' });
    expect(timingOf(PART_KINDS.rotate, { speed: 'normal', repeat: 'loop' })).toMatchObject({ iterations: Infinity, direction: 'normal', easing: 'linear' });
  });
  it('has nothing to play for an empty parts or steps mode', () => {
    expect(hasMotion(undefined)).toBe(false);
    expect(hasMotion({ ...motion({ mode: 'preset' }) })).toBe(true);
    expect(hasMotion({ ...motion({ mode: 'preset' }), mode: 'parts' })).toBe(false);
  });
});
