// @vitest-environment jsdom
import '../../i18n/index.js';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getLongreadFileUrl } from '../../shared/api/longreads.js';
import { LongreadMediaContext } from '../longread-files/Media.js';
import { VisualBlock } from '../longread-visual/VisualBlocks.js';

vi.mock('../../shared/api/longreads.js', () => ({ getLongreadFileUrl: vi.fn(), getLongreadFile: vi.fn() }));
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
let root: Root, container: HTMLDivElement;
HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) { this.setAttribute('open', ''); };
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) { this.removeAttribute('open'); };
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.mocked(getLongreadFileUrl).mockImplementation(async (_lesson, fileId) => ({ url: `/files/${fileId}.png`, expiresIn: 300 }) as never);
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals(); vi.clearAllMocks(); });
async function render(type: 'gallery' | 'beforeafter' | 'counters' | 'stepsimage', content: unknown) {
  await act(async () => root.render(<LongreadMediaContext.Provider value={{ lessonId: 'lesson', version: 1 }}><VisualBlock type={type} content={content} /></LongreadMediaContext.Provider>));
  // The block is a separate chunk: wait until it has been drawn.
  for (let waited = 0; waited < 1000 && !container.querySelector('[class*="sc-"], [role=note]'); waited += 20) await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
}
const click = async (element: Element | null) => { await act(async () => { (element as HTMLElement).click(); }); };
const key = async (element: Element, name: string) => { await act(async () => { element.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true })); }); };
const gallery = (layout: 'grid' | 'carousel') => ({ layout, perRow: 3, items: [
  { id: id(1), fileId: id(11), alt: 'Насос', decorative: false, caption: 'Машинный зал' },
  { id: id(2), fileId: id(12), alt: '', decorative: true, caption: '' },
  { id: id(3), fileId: id(13), alt: 'Щит', decorative: false, caption: 'Щит управления' },
] });

describe('PR 594 gallery', () => {
  it('opens a picture of the grid full screen, moves with buttons and arrows and closes', async () => {
    await render('gallery', gallery('grid'));
    const buttons = [...container.querySelectorAll<HTMLButtonElement>('.sc-grid li > button')];
    expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual(['Открыть картинку 1 из 3: Насос', 'Открыть картинку 2 из 3', 'Открыть картинку 3 из 3: Щит']);
    expect(container.querySelector('dialog')).toBeNull();
    await click(buttons[0]!);
    const dialog = container.querySelector('dialog')!;
    expect(dialog.hasAttribute('open')).toBe(true);
    expect(dialog.textContent).toContain('Машинный зал'); expect(dialog.textContent).toContain('1 / 3');
    await key(dialog, 'ArrowRight');
    expect(dialog.textContent).toContain('2 / 3');
    await key(dialog, 'ArrowLeft'); await key(dialog, 'ArrowLeft');
    expect(dialog.textContent).toContain('3 / 3'); expect(dialog.textContent).toContain('Щит управления');
    await click([...dialog.querySelectorAll('button')].find((button) => button.textContent === 'Закрыть')!);
    expect(container.querySelector('dialog')).toBeNull();
  });
  it('shows one slide of the carousel at a time and marks a decorative picture with an empty alt', async () => {
    await render('gallery', gallery('carousel'));
    const slides = () => [...container.querySelectorAll('.sc-slide')].map((slide) => slide.hasAttribute('data-active'));
    expect(slides()).toEqual([true, false, false]);
    await click([...container.querySelectorAll('button')].find((button) => button.textContent === 'Далее')!);
    expect(slides()).toEqual([false, true, false]);
    expect(container.querySelectorAll('.sc-slide img')[1]?.getAttribute('alt')).toBe('');
    await key(container.querySelector('.sc-carousel')!, 'ArrowLeft'); await key(container.querySelector('.sc-carousel')!, 'ArrowLeft');
    expect(slides()).toEqual([false, false, true]);
    await click(container.querySelector('.sc-strip button[aria-label="Перейти к картинке 1"]'));
    expect(slides()).toEqual([true, false, false]);
    expect(container.querySelector('[role=status]')?.textContent).toBe('1 / 3');
  });
});

describe('PR 594 before and after', () => {
  it('moves the divider with the keyboard-accessible slider and names the two sides', async () => {
    await render('beforeafter', { before: { fileId: id(1), alt: 'Старый узел', label: '' }, after: { fileId: id(2), alt: 'Новый узел', label: 'Сейчас' }, caption: '', start: 30 });
    const slider = container.querySelector<HTMLInputElement>('input[type=range]')!;
    expect(slider.getAttribute('aria-label')).toBe('Граница между «до» и «после»');
    expect(slider.value).toBe('30');
    expect(container.querySelector<HTMLElement>('.sc-ba-stage')!.style.getPropertyValue('--sc-pos')).toBe('30%');
    expect([...container.querySelectorAll('.sc-ba-tag')].map((tag) => tag.textContent)).toEqual(['До', 'Сейчас']);
    expect([...container.querySelectorAll('img')].map((image) => image.getAttribute('alt'))).toEqual(['Старый узел', 'Новый узел']);
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(slider, '80'); slider.dispatchEvent(new Event('input', { bubbles: true })); });
    expect(container.querySelector<HTMLElement>('.sc-ba-stage')!.style.getPropertyValue('--sc-pos')).toBe('80%');
    expect(slider.getAttribute('aria-valuetext')).toContain('80%');
  });
});

describe('PR 594 counters', () => {
  const content = { items: [
    { id: id(1), kind: 'number', value: 1200, max: 100, decimals: 0, prefix: '', suffix: 'шт.', label: 'Выпуск' },
    { id: id(2), kind: 'ring', value: 75, max: 100, decimals: 0, prefix: '', suffix: '%', label: 'Качество' },
  ] };
  it('shows the final values at once when the reader asks for less motion, and reads them out in full', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce'), addEventListener: () => undefined, removeEventListener: () => undefined }));
    await render('counters', content);
    const text = container.textContent!.replace(/\s/g, ' ');
    expect(text).toContain('1 200 шт.'); expect(text).toContain('75% из 100'); expect(text).toContain('Качество');
    expect(container.querySelectorAll('.sc-ring')).toHaveLength(1);
    expect(container.querySelector('.sc-ring')!.getAttribute('stroke-dashoffset')).toBe(String(2 * Math.PI * 44 * 0.25));
    expect(container.querySelectorAll('.sc-value[aria-hidden=true]')).toHaveLength(2);
  });
  it('counts up from zero when it comes into view and ends on the exact value', async () => {
    let callback: IntersectionObserverCallback = () => undefined;
    vi.stubGlobal('IntersectionObserver', class { constructor(cb: IntersectionObserverCallback) { callback = cb; } observe() { /* the test fires it */ } disconnect() { /* nothing */ } });
    let now = 0; const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { frames.push(cb); return frames.length; });
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    await render('counters', content);
    const value = () => container.querySelector('.sc-value')!.textContent!.replace(/\s/g, ' ');
    expect(value()).toBe('0 шт.');
    await act(async () => { callback([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver); });
    for (const step of [0, 600, 1300]) { now = step; const next = frames.splice(0); await act(async () => { next.forEach((frame) => frame(now)); }); }
    expect(value()).toBe('1 200 шт.');
  });
});

describe('PR 594 steps with a picture', () => {
  const steps = { side: 'end', steps: [
    { id: id(1), title: 'Откройте вентиль', text: '', fileId: id(11), alt: 'Вентиль закрыт', decorative: false },
    { id: id(2), title: 'Проверьте давление', text: '', fileId: id(12), alt: 'Манометр', decorative: false },
    { id: id(3), title: 'Закройте крышку', text: '', fileId: null, alt: '', decorative: false },
  ] };
  it('keeps the picture beside the steps, changes it with the step and keeps the last one for a step without a picture', async () => {
    await render('stepsimage', steps);
    const pane = () => container.querySelector('.sc-steps-pane img')?.getAttribute('alt');
    expect(pane()).toBe('Вентиль закрыт');
    const items = [...container.querySelectorAll<HTMLElement>('.sc-step')];
    await act(async () => { items[1]!.focus(); });
    expect(pane()).toBe('Манометр'); expect(items[1]!.getAttribute('aria-current')).toBe('step');
    await act(async () => { items[2]!.focus(); });
    expect(pane()).toBe('Манометр');
    expect(items.every((item) => item.tabIndex === 0)).toBe(true);
  });
  it('lists the steps one after another with their pictures on a phone', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('max-width'), addEventListener: () => undefined, removeEventListener: () => undefined }));
    await render('stepsimage', steps);
    expect(container.querySelector('.sc-steps-pane')).toBeNull();
    expect([...container.querySelectorAll('.sc-step')].map((item) => item.querySelectorAll('img').length)).toEqual([1, 1, 0]);
  });
});

describe('PR 594 invalid content', () => {
  it('does not draw a block that does not pass the strict rules', async () => {
    await render('gallery', { layout: 'grid', items: [] });
    expect(container.querySelector('.sc-grid')).toBeNull(); expect(container.textContent).not.toContain('undefined');
  });
});
