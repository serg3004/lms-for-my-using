// @vitest-environment jsdom
import '../../i18n/index.js';
import { act, createRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { LongreadMotion } from '@lms/shared/longread-theme';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BlockAppearance } from '../longread-theme/BlockAppearance.js';
import { blockMotion, MotionContext, readMotion } from './model.js';
import MotionLayer from './MotionLayer.js';

const on: LongreadMotion = { enabled: true, effect: 'up', speed: 'normal', parallax: false, progressBar: true, stickyTitle: false };
let root: Root, container: HTMLDivElement, observe: ((entries: unknown[]) => void) | undefined;
let reduced = false;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  reduced = false; observe = undefined; sessionStorage.clear();
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: reduced && query.includes('reduce'), media: query, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal('IntersectionObserver', class { constructor(callback: (entries: unknown[]) => void) { observe = callback; } observe() {} unobserve() {} disconnect() {} });
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals(); });

async function mount(motion: LongreadMotion | null = on) {
  const ref = createRef<HTMLElement>();
  await act(async () => root.render(<MotionContext.Provider value={motion}>
    <section ref={ref}>
      <MotionLayer root={ref} motion={motion} chapter="a" />
      <article className="lr-print-article"><BlockAppearance settings={undefined}><p>Text</p></BlockAppearance></article>
    </section>
  </MotionContext.Provider>));
  return ref;
}

describe('PR 588 motion settings', () => {
  it('is off for a longread without settings and for broken settings', () => {
    expect(readMotion(undefined)).toBeNull(); expect(readMotion({ accent: null })).toBeNull(); expect(readMotion({ motion: { enabled: true, bounce: 1 } })).toBeNull();
    expect(readMotion({ motion: { enabled: true } })).toMatchObject({ enabled: true, effect: 'fade', parallax: false });
  });
  it('lets a block override the longread default and switch itself off', () => {
    expect(blockMotion(undefined, null)).toBeNull();
    expect(blockMotion(undefined, { ...on, enabled: false })).toBeNull();
    expect(blockMotion(undefined, on)).toEqual({ effect: 'up', speed: 'normal', delay: 0 });
    expect(blockMotion({ effect: 'none' }, on)).toBeNull();
    expect(blockMotion({ effect: 'left', speed: 'slow', delay: 3 }, null)).toEqual({ effect: 'left', speed: 'slow', delay: 3 });
  });
});

describe('PR 588 reader motion', () => {
  it('leaves a block without an effect untouched (old longreads look as before)', async () => {
    await act(async () => root.render(<BlockAppearance settings={{ border: true }}><p>Text</p></BlockAppearance>));
    expect(container.querySelector('[data-lr-effect]')).toBeNull();
  });
  it('keeps text readable without the motion code: the wrapper carries only attributes', async () => {
    await act(async () => root.render(<MotionContext.Provider value={on}><BlockAppearance settings={{ delay: 2 }}><p>Text</p></BlockAppearance></MotionContext.Provider>));
    const wrapper = container.querySelector<HTMLElement>('[data-lr-effect="up"]')!;
    expect(wrapper.textContent).toBe('Text'); expect(wrapper.dataset.lrState).toBeUndefined(); expect(wrapper.style.getPropertyValue('--lr-delay')).toBe('2');
  });
  it('hides only blocks below the fold and shows them when they arrive', async () => {
    const original = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function () { return this.hasAttribute('data-lr-effect') ? { top: 5000, height: 50 } as DOMRect : original.call(this); };
    try {
      const ref = await mount();
      const block = ref.current!.querySelector<HTMLElement>('[data-lr-effect]')!;
      expect(block.dataset.lrState).toBe('hidden');
      await act(async () => observe?.([{ isIntersecting: true, target: block }]));
      expect(block.dataset.lrState).toBe('shown');
    } finally { Element.prototype.getBoundingClientRect = original; }
  });
  it('shows everything at once when the system asks for reduced motion', async () => {
    reduced = true;
    const original = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function () { return this.hasAttribute('data-lr-effect') ? { top: 5000, height: 50 } as DOMRect : original.call(this); };
    try {
      const ref = await mount();
      expect(ref.current!.querySelector<HTMLElement>('[data-lr-effect]')!.dataset.lrState).toBeUndefined();
      expect(container.querySelector('.lr-motion-pause')).toBeNull();
    } finally { Element.prototype.getBoundingClientRect = original; }
  });
  it('pauses and resumes the effects with a button and remembers it for the session', async () => {
    const original = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function () { return this.hasAttribute('data-lr-effect') ? { top: 5000, height: 50 } as DOMRect : original.call(this); };
    try {
      const ref = await mount();
      const button = container.querySelector<HTMLButtonElement>('.lr-motion-pause button')!;
      expect(button.getAttribute('aria-pressed')).toBe('false');
      await act(async () => button.click());
      expect(ref.current!.hasAttribute('data-lr-paused')).toBe(true);
      expect(ref.current!.querySelector<HTMLElement>('[data-lr-effect]')!.dataset.lrState).toBeUndefined();
      expect(sessionStorage.getItem('lms.longreadMotionPaused')).toBe('1');
      await act(async () => container.querySelector<HTMLButtonElement>('.lr-motion-pause button')!.click());
      expect(ref.current!.hasAttribute('data-lr-paused')).toBe(false);
    } finally { Element.prototype.getBoundingClientRect = original; }
  });
  it('draws a reading progress bar only when asked', async () => {
    await mount(); expect(container.querySelector('.lr-motion-bar')).not.toBeNull();
    await act(async () => root.unmount()); root = createRoot(container);
    await mount({ ...on, progressBar: false }); expect(container.querySelector('.lr-motion-bar')).toBeNull();
  });
});
