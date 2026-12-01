// @vitest-environment jsdom
import '../../i18n/index.js';

import i18n from 'i18next';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { PreviewToolbar } from './PreviewToolbar';
import { readPreviewPrefs, usePreviewPrefs } from './previewPrefs';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: ReturnType<typeof createRoot> | undefined;
let host: HTMLDivElement | undefined;
beforeEach(async () => { await i18n.changeLanguage('ru'); window.sessionStorage.clear(); delete document.documentElement.dataset['theme']; });
afterEach(() => { act(() => root?.unmount()); host?.remove(); vi.restoreAllMocks(); });
async function mount(element: React.ReactElement) {
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  await act(async () => root?.render(element));
}

describe('preview device and theme (PR 587)', () => {
  it('starts as a computer in the theme of the page, and ignores a broken stored value', () => {
    expect(readPreviewPrefs()).toEqual({ device: 'desktop', theme: 'light' });
    document.documentElement.dataset['theme'] = 'dark';
    expect(readPreviewPrefs()).toEqual({ device: 'desktop', theme: 'dark' });
    window.sessionStorage.setItem('lms.longreadPreview', '{"device":"watch","theme":"pink"}');
    expect(readPreviewPrefs()).toEqual({ device: 'desktop', theme: 'dark' });
    window.sessionStorage.setItem('lms.longreadPreview', 'not json');
    expect(readPreviewPrefs()).toEqual({ device: 'desktop', theme: 'dark' });
  });

  it('keeps the choice for the session and never touches the theme of the page or the user setting', async () => {
    document.documentElement.dataset['theme'] = 'light';
    window.localStorage.setItem('lms.themeMode', 'light');
    let latest: ReturnType<typeof usePreviewPrefs> | undefined;
    function Probe() { latest = usePreviewPrefs(); return null; }
    await mount(<Probe />);
    await act(async () => { latest!.setDevice('phone'); latest!.setTheme('dark'); });
    expect(latest).toMatchObject({ device: 'phone', theme: 'dark' });
    expect(readPreviewPrefs()).toEqual({ device: 'phone', theme: 'dark' });
    expect(document.documentElement.dataset['theme']).toBe('light');
    expect(window.localStorage.getItem('lms.themeMode')).toBe('light');
  });

  it('works when the browser refuses storage', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    let latest: ReturnType<typeof usePreviewPrefs> | undefined;
    function Probe() { latest = usePreviewPrefs(); return null; }
    await mount(<Probe />);
    await act(async () => latest!.setDevice('tablet'));
    expect(latest!.device).toBe('tablet');
  });
});

describe('PreviewToolbar (PR 587)', () => {
  const buttons = () => [...(host as HTMLDivElement).querySelectorAll('button')] as HTMLButtonElement[];
  const named = (name: string) => buttons().find((button) => button.getAttribute('aria-label') === name || button.textContent === name)!;

  it('offers devices and themes as labelled icon buttons that say which one is chosen', async () => {
    const onDevice = vi.fn(), onTheme = vi.fn();
    await mount(<PreviewToolbar device="tablet" theme="dark" onDevice={onDevice} onTheme={onTheme} address={null} />);
    expect(named('Планшет').getAttribute('aria-pressed')).toBe('true');
    expect(named('Телефон').getAttribute('aria-pressed')).toBe('false');
    expect(named('Тёмная тема').getAttribute('aria-pressed')).toBe('true');
    expect(host!.querySelector('[role=group][aria-label="Устройство предпросмотра"]')).not.toBeNull();
    expect(host!.querySelectorAll('svg[aria-hidden="true"]')).toHaveLength(5);
    expect(buttons().find((button) => button.textContent === 'Копировать адрес предпросмотра')).toBeUndefined();
    await act(async () => named('Телефон').click());
    await act(async () => named('Светлая тема').click());
    expect(onDevice).toHaveBeenCalledWith('phone');
    expect(onTheme).toHaveBeenCalledWith('light');
  });

  it('copies the preview address, and shows it in a field when copying is refused', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await mount(<PreviewToolbar device="desktop" theme="light" onDevice={vi.fn()} onTheme={vi.fn()} address="https://lms.example/admin/longreads/1?preview=abc" />);
    await act(async () => named('Копировать адрес предпросмотра').click());
    expect(writeText).toHaveBeenCalledWith('https://lms.example/admin/longreads/1?preview=abc');
    expect(host!.querySelector('[role=status]')?.textContent).toContain('скопирован');
    writeText.mockRejectedValue(new Error('denied'));
    await act(async () => named('Копировать адрес предпросмотра').click());
    expect(host!.querySelector<HTMLInputElement>('input[readonly]')?.value).toBe('https://lms.example/admin/longreads/1?preview=abc');
  });
});
