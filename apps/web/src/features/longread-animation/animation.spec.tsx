// @vitest-environment jsdom
import '../../i18n/index.js';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { animationContentSchema, type LongreadAnimation } from '@lms/shared/longread-visual';
import AnimationView from './AnimationView.js';

const player = vi.hoisted(() => ({ configs: [] as Record<string, unknown>[], calls: [] as string[] }));
vi.mock('lottie-web/build/player/lottie_light.js', () => ({ default: { loadAnimation: (config: Record<string, unknown>) => {
  player.configs.push(config);
  return { play: () => player.calls.push('play'), goToAndStop: (frame: number) => player.calls.push(`stop:${frame}`), destroy: () => player.calls.push('destroy') };
} } }));
vi.mock('../longread-files/Media.js', () => ({ useLongreadImageUrl: () => ({ url: 'https://files.invalid/a?sig=1', error: false, failed() {}, retry() {} }) }));

const id = '00000000-0000-4000-8000-000000000001';
const content = (patch: Partial<LongreadAnimation> = {}) => animationContentSchema.parse({ fileId: id, alt: 'Схема вращения', ...patch });
let root: Root, container: HTMLDivElement, reduced = false;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true }); reduced = false; player.configs = []; player.calls = [];
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: reduced && query.includes('reduce'), media: query, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ v: '5.7.0', layers: [] }) })));
  HTMLMediaElement.prototype.play = vi.fn(async () => undefined); HTMLMediaElement.prototype.pause = vi.fn();
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ drawImage: vi.fn() })) as never;
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals(); });
const show = async (value: LongreadAnimation) => { await act(async () => root.render(<AnimationView content={value} />)); await act(async () => { await Promise.resolve(); }); };
const button = () => container.querySelector<HTMLButtonElement>('.la-controls button')!;

describe('PR 590 animated illustration', () => {
  it('plays a picture when it is shown, pauses to a still first frame and plays again', async () => {
    await show(content());
    expect(container.querySelector('img.la-live')?.getAttribute('alt')).toBe('Схема вращения');
    expect(container.querySelector('canvas')?.hidden).toBe(true);
    expect(button().textContent).toBe('Пауза');
    await act(async () => button().click());
    expect(container.querySelector('img.la-live')).toBeNull();
    expect(container.querySelector('canvas')?.hidden).toBe(false);
    expect(container.querySelector('canvas')?.getAttribute('aria-label')).toBe('Схема вращения');
    expect(button().textContent).toBe('Играть');
    await act(async () => button().click());
    expect(container.querySelector('img.la-live')).not.toBeNull();
  });
  it('shows only the still first frame with «reduce motion» and starts only on the reader\'s own request', async () => {
    reduced = true; await show(content());
    expect(container.querySelector('img.la-live')).toBeNull();
    expect(container.querySelector('canvas')?.hidden).toBe(false);
    expect(button().textContent).toBe('Играть');
    await act(async () => button().click());
    expect(container.querySelector('img.la-live')).not.toBeNull();
  });
  it('hides a decorative animation from assistive technology and keeps the pause button for everyone', async () => {
    await show(content({ decorative: true }));
    expect(container.querySelector('img.la-live')?.getAttribute('alt')).toBe('');
    expect(button()).not.toBeNull();
  });
  it('plays a looping video muted and rewinds it when paused', async () => {
    await show(content({ kind: 'video', loop: 'once' }));
    const video = container.querySelector('video')!;
    expect(video.muted).toBe(true); expect(video.loop).toBe(false); expect(video.hasAttribute('controls')).toBe(false);
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
    await act(async () => button().click());
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
    await show(content({ kind: 'video', loop: 'loop' }));
    expect(container.querySelector('video')!.loop).toBe(true);
  });
  it('loads the Lottie player only for a Lottie animation, never autoplays under «reduce motion» and rewinds for print', async () => {
    await show(content({ kind: 'lottie', loop: 'loop' }));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
    expect(player.configs).toHaveLength(1);
    expect(player.configs[0]).toMatchObject({ renderer: 'svg', loop: true, autoplay: false, animationData: { v: '5.7.0' } });
    expect(player.calls).toContain('play');
    player.calls = []; window.dispatchEvent(new Event('beforeprint'));
    expect(player.calls).toContain('stop:0');
    await act(async () => button().click());
    expect(player.calls).toContain('stop:0');
    await act(async () => root.unmount()); root = createRoot(container);
    reduced = true; player.calls = []; await show(content({ kind: 'lottie', loop: 'once' }));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
    expect(player.configs.at(-1)).toMatchObject({ loop: false, autoplay: false }); expect(player.calls).not.toContain('play');
  });
  it('says so when the Lottie file cannot be read', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })));
    await show(content({ kind: 'lottie' }));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
    expect(container.textContent).toContain('Не удалось показать анимацию');
  });
  it('shows a status line when no file is chosen yet', async () => {
    await show(content({ fileId: null })); expect(container.querySelector('[role=status]')).not.toBeNull(); expect(container.querySelector('img')).toBeNull();
  });
});
