// @vitest-environment jsdom
import '../../i18n/index.js';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LongreadImageMotion } from '@lms/shared/longread-visual';
import type { LongreadImage } from '../../shared/api/longreads.js';
import AnimateDialog from './AnimateDialog.js';

vi.mock('../longread-files/Media.js', async () => ({
  LongreadMediaContext: (await import('react')).createContext(null),
  useLongreadImageUrl: () => ({ url: 'https://files.invalid/a?sig=1', error: false, failed() {}, retry() {} }),
}));
const image = (motion?: LongreadImageMotion): LongreadImage => ({ fileId: '00000000-0000-4000-8000-000000000001', alt: 'Станок', caption: '', width: 100, align: 'center', ...(motion ? { motion } : {}) });
let root: Root, container: HTMLDivElement;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) { this.removeAttribute('open'); };
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.unstubAllGlobals(); });
const open = async (value: LongreadImage, onSave = vi.fn(), onClose = vi.fn()) => { await act(async () => root.render(<AnimateDialog lessonId="lesson" image={value} onSave={onSave} onClose={onClose} />)); return { onSave, onClose }; };
const byText = (text: string) => Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find((node) => node.textContent?.trim() === text)!;

describe('PR 591 «Animate» window', () => {
  it('shows ten ready variants and saves the picked one', async () => {
    const { onSave } = await open(image());
    expect(container.querySelectorAll('.am-preset')).toHaveLength(10);
    expect(container.querySelectorAll('.am-thumb img.mi-base')).toHaveLength(10);
    await act(async () => byText('Пульсация').click());
    expect(byText('Пульсация').closest('.am-preset')?.getAttribute('aria-pressed')).toBe('true');
    await act(async () => byText('Сохранить').click());
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ mode: 'preset', preset: 'pulse', repeat: 'loop' }));
  });
  it('needs an area in the parts mode and saves it once one is added', async () => {
    const { onSave } = await open(image());
    await act(async () => byText('По частям').click());
    expect(byText('Сохранить').disabled).toBe(true);
    expect(container.querySelector('[role=alert]')?.textContent).toContain('область');
    await act(async () => byText('Добавить область').click());
    expect(byText('Сохранить').disabled).toBe(false);
    expect(container.querySelectorAll('.mi-part')).toHaveLength(1);
    await act(async () => byText('Сохранить').click());
    expect(onSave.mock.calls[0]![0]).toMatchObject({ mode: 'parts', parts: [{ shape: 'rect', motion: 'sway' }] });
  });
  it('adds steps and a callout, and keeps callouts on existing steps', async () => {
    const { onSave } = await open(image());
    await act(async () => byText('Шаги и выноски').click());
    expect(byText('Сохранить').disabled).toBe(true);
    await act(async () => byText('Добавить шаг').click());
    await act(async () => byText('Добавить выноску').click());
    await act(async () => byText('Сохранить').click());
    expect(onSave.mock.calls[0]![0]).toMatchObject({ mode: 'steps', steps: [{ scale: 130 }], callouts: [{ kind: 'marker', step: 1 }] });
    await act(async () => byText('Удалить шаг 1').click());
    expect(byText('Сохранить').disabled).toBe(true);
  });
  it('removes the animation, leaving the picture as it was, and closes with Escape', async () => {
    const { onSave, onClose } = await open(image({ mode: 'preset', preset: 'sway', speed: 'normal', repeat: 'loop', printFrame: 'start', parts: [], steps: [], callouts: [] }));
    await act(async () => byText('Убрать анимацию').click());
    expect(onSave).toHaveBeenCalledWith(undefined);
    await act(async () => { container.querySelector('dialog')!.dispatchEvent(new Event('cancel', { cancelable: true })); });
    expect(onClose).toHaveBeenCalled();
  });
  it('has no remove button for a picture without animation and works with the keyboard tabs', async () => {
    await open(image());
    expect(byText('Убрать анимацию')).toBeUndefined();
    const tab = container.querySelector<HTMLElement>('[role=tab][aria-selected=true]')!;
    await act(async () => { tab.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); });
    expect(container.querySelector('[role=tab][aria-selected=true]')?.textContent).toBe('По частям');
  });
});
