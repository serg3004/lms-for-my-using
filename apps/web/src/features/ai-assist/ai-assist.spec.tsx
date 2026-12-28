// @vitest-environment jsdom
import '../../i18n/index.js';

import { defaultAiProfile } from '@lms/shared/ai';
import i18n from 'i18next';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ getAiStatus: vi.fn(), getAiSettings: vi.fn(), saveAiSettings: vi.fn(), getAiUsage: vi.fn(), requestAiDraft: vi.fn(), askAi: vi.fn() }));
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

describe('AiSettingsPanel (stage 27.20)', () => {
  const base = {
    enabled: false, features: [], monthlyLimit: 200, dailyUserLimit: 20, providerConfigured: false, consentVersion: 1,
    consent: { accepted: false, current: false, version: null, at: null, by: null },
    profile: defaultAiProfile, sources: { materials: 12, courses: 4 },
  };
  const days = Array.from({ length: 14 }, (_, index) => ({ date: `2026-12-${String(index + 1).padStart(2, '0')}`, count: index === 13 ? 2 : 0 }));
  const usage = { month: { used: 2, limit: 200, byFeature: { translate: 2 } }, days, recent: [{ id: 'l1', at: '2026-11-30T10:00:00Z', feature: 'translate', outcome: 'ok', inputChars: 10, outputChars: 12, durationMs: 5, user: { id: 'u1', name: 'Анна Автор' } }] };
  const save = () => host?.querySelector('.pp-savebar .admin-btn--primary') as HTMLButtonElement;
  const toggle = (id: string) => host?.querySelector(`#${id}`) as HTMLInputElement;
  const textArea = (label: string) => host?.querySelector(`textarea[aria-label="${label}"]`) as HTMLTextAreaElement;

  it('is off by default, warns that no provider is connected, shows the sources and the journal', async () => {
    api.getAiSettings.mockResolvedValue(base); api.getAiUsage.mockResolvedValue(usage);
    await mount(<AiSettingsPanel />);
    expect(toggle('ai-enabled').checked).toBe(false);
    expect(text()).toContain('AI пока не подключён');
    expect(text()).toContain('Анна Автор');
    expect(text()).toContain('12 файлов и ссылок');
    expect(text()).toContain('4 курсов');
    expect(text()).toContain('2всего запросов');
    expect(text()).not.toContain('Секрет');
    expect(save().disabled).toBe(true);
  });

  it('will not save an "on" without the agreement', async () => {
    api.getAiSettings.mockResolvedValue(base); api.getAiUsage.mockResolvedValue(usage);
    await mount(<AiSettingsPanel />);
    await act(async () => toggle('ai-enabled').click());
    expect(host?.querySelector('[role=alert]')?.textContent).toContain('подтвердите согласие');
    expect(save().disabled).toBe(true);
  });

  it('saves the agreement, the abilities, the profile and the limits together', async () => {
    api.getAiSettings.mockResolvedValue(base); api.getAiUsage.mockResolvedValue(usage);
    api.saveAiSettings.mockImplementation(async (input: { enabled: boolean; features: string[]; consent: boolean; profile: typeof defaultAiProfile }) => ({ ...base, ...input, consent: { accepted: true, current: true, version: 1, at: '2026-11-30T10:00:00Z', by: { id: 'a', name: 'Админ' } } }));
    await mount(<AiSettingsPanel />);
    await act(async () => toggle('ai-enabled').click());
    await act(async () => toggle('ai-consent').click());
    await act(async () => toggle('ai-ability-ask').click());
    await act(async () => toggle('ai-editor-translate').click());
    await act(async () => toggle('ai-nopii').click());
    await act(async () => { const chip = [...host!.querySelectorAll('button.lk-chip')].find((item) => item.textContent === 'Методист') as HTMLButtonElement; chip.click(); });
    expect(textArea('Текст инструкции').value).toContain('Ты методист');
    await act(async () => save().click());
    await flush();
    const sent = api.saveAiSettings.mock.calls[0]![0];
    expect(sent).toMatchObject({ enabled: true, consent: true, monthlyLimit: 200, dailyUserLimit: 20 });
    expect(sent.features).toEqual(expect.arrayContaining(['ask', 'translate']));
    expect(sent.profile.noPersonalData).toBe(!defaultAiProfile.noPersonalData);
    expect(sent.profile.instruction).toContain('Ты методист');
    expect(text()).toContain('Настройки AI сохранены');
    expect(text()).toContain('Согласие дано');
  });

  it('keeps at least one answer language and the cancel button restores the saved form', async () => {
    api.getAiSettings.mockResolvedValue(base); api.getAiUsage.mockResolvedValue(usage);
    await mount(<AiSettingsPanel />);
    const chips = () => [...host!.querySelectorAll('[aria-label="Языки ответов"] button')] as HTMLButtonElement[];
    for (const chip of chips()) { if (chip.getAttribute('aria-pressed') === 'true') await act(async () => chip.click()); }
    expect(chips().filter((chip) => chip.getAttribute('aria-pressed') === 'true')).toHaveLength(1);
    await act(async () => toggle('ai-ability-summary').click());
    expect(save().disabled).toBe(false);
    await act(async () => (host?.querySelector('.pp-savebar .admin-btn--secondary') as HTMLButtonElement).click());
    expect(save().disabled).toBe(true);
  });

  it('shows the load error when the settings cannot be read', async () => {
    api.getAiSettings.mockRejectedValue(new Error('x')); api.getAiUsage.mockResolvedValue(usage);
    await mount(<AiSettingsPanel />);
    expect(host?.querySelector('[role=alert]')?.textContent).toContain('Не удалось загрузить');
  });
});
