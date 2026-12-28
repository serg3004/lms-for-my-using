// @vitest-environment jsdom
import '../../i18n/index.js';
import i18n from 'i18next';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ChecklistSummary } from '../../shared/api/types.js';
import { LiveCheckSheet } from './LiveCheckSheet.js';

const api = vi.hoisted(() => ({ list: vi.fn(), get: vi.fn(), assign: vi.fn(), submit: vi.fn() }));
vi.mock('../../shared/api/checklists.js', () => ({
  listInstancesForChecklist: api.list, getChecklistInstance: api.get, assignChecklist: api.assign, submitChecklistItemResult: api.submit,
  startFreeChecklist: vi.fn(), finishChecklistInstance: vi.fn(), clearChecklistItemAnswer: vi.fn(), skipChecklistItem: vi.fn(),
}));

const checklist = { id: 'c1', title: 'Касса', accessMode: 'assigned', scoringMode: 'sum_points', scaleLevels: null,
  items: [{ id: 'i1', order: 0, text: 'Выходы свободны', points: 10, isRequired: true, photoRequired: false, allowSkip: false }] } as unknown as ChecklistSummary;

let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;
beforeEach(async () => {
  await i18n.changeLanguage('ru');
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.clearAllMocks(); });

const yes = () => Array.from(host.querySelectorAll('button')).find((node) => node.textContent === 'Да')!;
const render = () => act(async () => root.render(<LiveCheckSheet checklist={checklist} scales={[]} userId="u1" onFinished={vi.fn()} />));

describe('the check session sheet (stage 28.11)', () => {
  it('takes no answers while an earlier check waits for its review, and says so', async () => {
    api.list.mockResolvedValue([{ id: 'old', userId: 'u1', status: 'submitted', results: [] }]);
    await render();
    expect(yes().disabled).toBe(true);
    expect(host.textContent).toContain('отправлена и ждёт разбора');
  });

  it('reads a newly started check back before showing it: the start answers without the results', async () => {
    api.list.mockResolvedValue([]);
    api.assign.mockResolvedValue({ id: 'n1' });
    api.get.mockResolvedValue({ id: 'n1', userId: 'u1', status: 'assigned', results: [] });
    api.submit.mockResolvedValue({ id: 'n1', userId: 'u1', status: 'in_progress', results: [{ itemId: 'i1', checked: true, scaleLevel: null, answerState: 'answered' }] });
    await render();
    await act(async () => yes().click());
    expect(api.get).toHaveBeenCalledWith('n1');
    expect(api.submit).toHaveBeenCalledWith('n1', 'i1', { checked: true });
    expect(yes().getAttribute('aria-pressed')).toBe('true');
  });
});
