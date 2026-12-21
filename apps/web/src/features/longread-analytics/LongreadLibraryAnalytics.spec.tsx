// @vitest-environment jsdom
import '../../i18n/index.js';

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LongreadLibraryAnalytics } from './LongreadLibraryAnalytics.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) { this.setAttribute('open', ''); };
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) { this.removeAttribute('open'); };

const api = vi.hoisted(() => ({
  getLongreadOverview: vi.fn(), listLongreadDashboards: vi.fn(), createLongreadDashboard: vi.fn(), updateLongreadDashboard: vi.fn(), deleteLongreadDashboard: vi.fn(),
}));
vi.mock('../../shared/api/longreadOverview.js', async (importOriginal) => ({ ...await importOriginal<typeof import('../../shared/api/longreadOverview.js')>(), ...api }));

const overview = {
  period: { from: '2026-12-01', to: '2026-12-20' },
  longreads: [{ id: 'l1', title: 'Onboarding' }],
  employees: [{ id: 'u1', name: 'Anna' }],
  kpi: { views: 240, readers: 30, finishedPercent: 78, medianMinutes: 6, answeredPercent: 61, notes: 40 },
  stops: [{ title: 'Chapter 2', percent: 40, readers: 12 }],
  perDay: [{ day: '2026-12-01', views: 3 }, { day: '2026-12-02', views: 9 }],
  top: [{ id: 'l1', title: 'Onboarding', readers: 30, views: 240, finishedPercent: 78, averageProgress: 80 }],
  departments: [{ name: 'Sales', readers: 10, finishedPercent: 70 }],
};
const cards = [{ id: 'kpi', size: 'l', hidden: false }, { id: 'stops', size: 'm', hidden: false }, { id: 'perDay', size: 'm', hidden: false }, { id: 'top', size: 'm', hidden: false }, { id: 'departments', size: 'm', hidden: false }];
const main = { id: 'd1', name: '', cards, position: 0 };

const roots: ReturnType<typeof createRoot>[] = [];
async function mount() {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  roots.push(root);
  await act(async () => { root.render(<LongreadLibraryAnalytics />); });
  await act(async () => { await Promise.resolve(); });
  return host;
}
const button = (host: HTMLElement, text: string) => Array.from(host.querySelectorAll('button')).find((node) => node.textContent?.includes(text)) as HTMLButtonElement;

describe('LongreadLibraryAnalytics (stage 27.16)', () => {
  beforeEach(() => {
    api.getLongreadOverview.mockResolvedValue(overview);
    api.listLongreadDashboards.mockResolvedValue([main]);
    api.updateLongreadDashboard.mockImplementation(async (_id: string, input: { cards?: unknown }) => ({ ...main, ...input }));
    api.createLongreadDashboard.mockResolvedValue({ id: 'd2', name: 'Weekly', cards, position: 1 });
  });
  afterEach(() => { for (const root of roots.splice(0)) act(() => root.unmount()); document.body.innerHTML = ''; vi.clearAllMocks(); });

  it('shows the key numbers, the stops and the filters of the period', async () => {
    const host = await mount();
    expect(host.textContent).toContain('240');
    expect(host.textContent).toContain('78%');
    expect(host.textContent).toContain('Chapter 2');
    expect(host.textContent).toContain('Sales');
    expect(Array.from(host.querySelectorAll('.lra-filters label')).map((label) => label.firstChild?.textContent)).toEqual(['Период', 'Лонгрид', 'Сотрудник']);
  });

  it('asks the server again when a filter changes', async () => {
    const host = await mount();
    const select = host.querySelector<HTMLSelectElement>('.lra-filters select[id$="-longread"]')!;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(select, 'l1'); select.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(api.getLongreadOverview.mock.calls.at(-1)![0]).toMatchObject({ longreadId: 'l1' });
  });

  it('hides a card in the editor and saves the layout', async () => {
    const host = await mount();
    await act(async () => { button(host, 'Настроить дашборд').click(); });
    const hide = host.querySelectorAll<HTMLInputElement>('.lra-hide input')[1]!;
    await act(async () => { hide.click(); });
    await act(async () => { button(host, 'Сохранить').click(); });
    const sent = api.updateLongreadDashboard.mock.calls.at(-1)!;
    expect(sent[0]).toBe('d1');
    expect((sent[1] as { cards: { id: string; hidden: boolean }[] }).cards.find((card) => card.id === 'stops')!.hidden).toBe(true);
  });

  it('creates a new dashboard by name', async () => {
    const host = await mount();
    await act(async () => { button(host, 'Новый дашборд').click(); });
    const input = document.querySelector<HTMLInputElement>('dialog input[type="text"], dialog input:not([type])')!;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'Weekly'); input.dispatchEvent(new Event('input', { bubbles: true })); });
    await act(async () => { button(document.body, 'Создать').click(); });
    expect(api.createLongreadDashboard).toHaveBeenCalledWith('Weekly');
  });
});
