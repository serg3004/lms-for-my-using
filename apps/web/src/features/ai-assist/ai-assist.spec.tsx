// @vitest-environment jsdom
import '../../i18n/index.js';

import i18n from 'i18next';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ getAiStatus: vi.fn(), getAiSettings: vi.fn(), saveAiSettings: vi.fn(), getAiUsage: vi.fn(), requestAiDraft: vi.fn() }));
vi.mock('../../shared/api/ai.js', () => api);

import { AiDraftButton } from './AiDraftButton';
import { AiSettingsPanel } from './AiSettingsPanel';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: ReturnType<typeof createRoot> | undefined;
let host: HTMLDivElement | undefined;
afterEach(() => { act(() => root?.unmount()); host?.remove(); vi.clearAllMocks(); });
beforeEach(async () => { await i18n.changeLanguage('ru'); });
const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
async function mount(element: React.ReactElement) {
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  await act(async () => root?.render(element));
  await flush();
}
const text = () => (host as HTMLDivElement).textContent ?? '';

describe('AiDraftButton (PR 560)', () => {
  const draft = vi.fn();
  it.each([
    ['nothing is available', () => api.getAiStatus.mockResolvedValue({ available: false, features: [] })],
    ['the function is not allowed', () => api.getAiStatus.mockResolvedValue({ available: true, features: ['exercise'] })],
    ['the status cannot be read', () => api.getAiStatus.mockRejectedValue(new Error('offline'))],
  ])('shows nothing at all when %s', async (_name, setup) => {
    setup();
    await mount(<AiDraftButton feature="translate" text="Привет" onDraft={draft} />);
    expect(host?.innerHTML).toBe('');
  });

  it('sends only the given text and hands the answer back as a draft', async () => {
    api.getAiStatus.mockResolvedValue({ available: true, features: ['translate'] });
    api.requestAiDraft.mockResolvedValue({ draft: true, text: 'Hello' });
    await mount(<AiDraftButton feature="translate" language="en" text="Привет" onDraft={draft} />);
    await act(async () => (host?.querySelector('button') as HTMLButtonElement).click());
    await flush();
    expect(api.requestAiDraft).toHaveBeenCalledWith({ feature: 'translate', text: 'Привет', language: 'en' });
    expect(draft).toHaveBeenCalledWith('Hello');
    expect(text()).toContain('черновик');
  });

  it('says AI is unavailable when the request fails and gives no draft', async () => {
    api.getAiStatus.mockResolvedValue({ available: true, features: ['translate'] });
    api.requestAiDraft.mockRejectedValue(new Error('503'));
    await mount(<AiDraftButton feature="translate" text="Привет" onDraft={draft} />);
    await act(async () => (host?.querySelector('button') as HTMLButtonElement).click());
    await flush();
    expect(draft).not.toHaveBeenCalled();
    expect(host?.querySelector('[role=alert]')?.textContent).toContain('недоступен');
  });
});

describe('AiSettingsPanel (PR 560)', () => {
  const base = {
    enabled: false, features: [], monthlyLimit: 200, dailyUserLimit: 20, providerConfigured: false, consentVersion: 1,
    consent: { accepted: false, current: false, version: null, at: null, by: null },
  };
  const usage = { month: { used: 2, limit: 200, byFeature: { translate: 2 } }, recent: [{ id: 'l1', at: '2026-11-30T10:00:00Z', feature: 'translate', outcome: 'ok', inputChars: 10, outputChars: 12, durationMs: 5, user: { id: 'u1', name: 'Анна Автор' } }] };

  it('is off by default, warns that no provider is connected, and will not save an "on" without the agreement', async () => {
    api.getAiSettings.mockResolvedValue(base); api.getAiUsage.mockResolvedValue(usage);
    await mount(<AiSettingsPanel />);
    const boxes = [...(host as HTMLDivElement).querySelectorAll('input[type=checkbox]')] as HTMLInputElement[];
    expect(boxes.every((box) => !box.checked)).toBe(true);
    expect(text()).toContain('AI пока не подключён');
    expect(text()).toContain('Анна Автор');
    expect(text()).not.toContain('Секрет');
    await act(async () => boxes[0].click());
    expect(host?.querySelector('[role=alert]')?.textContent).toContain('подтвердите согласие');
    expect((host?.querySelector('button[type=submit]') as HTMLButtonElement).disabled).toBe(true);
  });

  it('saves the agreement, the functions and the limits together', async () => {
    api.getAiSettings.mockResolvedValue(base); api.getAiUsage.mockResolvedValue(usage);
    api.saveAiSettings.mockImplementation(async (input: { enabled: boolean }) => ({ ...base, ...input, consent: { accepted: true, current: true, version: 1, at: '2026-11-30T10:00:00Z', by: { id: 'a', name: 'Админ' } } }));
    await mount(<AiSettingsPanel />);
    const boxes = () => [...(host as HTMLDivElement).querySelectorAll('input[type=checkbox]')] as HTMLInputElement[];
    await act(async () => boxes()[0].click()); // enabled
    await act(async () => boxes()[1].click()); // consent
    await act(async () => boxes()[2].click()); // translate
    await act(async () => (host?.querySelector('button[type=submit]') as HTMLButtonElement).click());
    await flush();
    expect(api.saveAiSettings).toHaveBeenCalledWith({ enabled: true, features: ['translate'], monthlyLimit: 200, dailyUserLimit: 20, consent: true });
    expect(text()).toContain('Сохранено');
    expect(text()).toContain('Согласие дано');
  });
});
