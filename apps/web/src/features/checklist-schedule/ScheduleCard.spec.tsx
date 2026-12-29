// @vitest-environment jsdom
import '../../i18n/index.js';

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import i18n from 'i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ChecklistSchedule } from '../../shared/api/checklistSchedule.js';
import { ScheduleCard } from './ScheduleCard.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const api = vi.hoisted(() => ({ get: vi.fn(), save: vi.fn(), groups: vi.fn(), users: vi.fn() }));
vi.mock('../../shared/api/checklistSchedule.js', () => ({ getChecklistSchedule: api.get, saveChecklistSchedule: api.save, listScheduleGroups: api.groups }));
vi.mock('../../shared/api/users.js', () => ({ listUsers: api.users }));

const schedule = (patch: Partial<ChecklistSchedule> = {}): ChecklistSchedule => ({
  active: true, frequency: 'weekly', weekdays: [1], monthDay: null, time: '09:00', timezone: 'Asia/Qyzylorda', dueHours: 8,
  targets: [{ type: 'user', id: 'u1', name: 'Анна Ли' }], lastRunAt: '2026-12-28T04:00:00Z', lastCreated: 1, lastFailed: false, nextRunOn: '2027-01-04', ...patch,
});

let root: ReturnType<typeof createRoot> | undefined;
let host: HTMLDivElement;
beforeEach(() => {
  api.get.mockReset().mockResolvedValue({ schedule: null });
  api.save.mockReset().mockImplementation(async (_id: string, input: ChecklistSchedule) => ({ schedule: schedule(input) }));
  api.users.mockReset().mockResolvedValue({ items: [{ id: 'u2', firstName: 'Борис', lastName: 'Ким' }] });
  api.groups.mockReset().mockResolvedValue([{ id: 'g1', name: 'Смена' }, { id: 'g2', name: 'Старая', status: 'archived' }]);
});
afterEach(() => { act(() => root?.unmount()); host?.remove(); });

async function mount(roles: string[] | undefined = ['admin'], status = 'published') {
  await i18n.changeLanguage('ru');
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root?.render(<ScheduleCard checklistId="c1" status={status} roles={roles} />));
  await act(async () => undefined);
}
const button = (label: string) => [...host.querySelectorAll('button')].find((entry) => entry.textContent === label)!;
const click = (element: Element) => act(async () => { (element as HTMLElement).click(); });
const choose = (value: string) => act(async () => {
  const field = [...host.querySelectorAll('select')].find((entry) => [...entry.options].some((option) => option.value === value))!;
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(field, value);
  field.dispatchEvent(new Event('change', { bubbles: true }));
});
const toggle = () => click(host.querySelector('input[type="checkbox"]')!);

describe('ScheduleCard (plan 28.11, 7)', () => {
  it('starts a repeat: days, a person, a group, then saves them', async () => {
    await mount();
    expect(host.querySelector('select')).toBeNull();
    await toggle();
    expect(button('Сохранить расписание').disabled).toBe(true);
    await click(button('Каждый день'));
    await choose('u2');
    await choose('g1');
    expect(host.textContent).not.toContain('Старая');
    await click(button('Сохранить расписание'));
    expect(api.save).toHaveBeenCalledWith('c1', expect.objectContaining({
      active: true, weekdays: [1, 2, 3, 4, 5, 6, 7],
      targets: [{ type: 'user', id: 'u2', name: 'Борис Ким' }, { type: 'group', id: 'g1', name: 'Смена' }],
    }));
    expect(host.textContent).toContain('Расписание сохранено.');
  });

  it('shows the saved one, and switching it off saves at once', async () => {
    api.get.mockResolvedValue({ schedule: schedule() });
    await mount();
    expect(host.textContent).toContain('Следующее назначение: 4 января в 09:00');
    expect(host.textContent).toContain('назначено: 1');
    await click(button('Анна Ли ×'));
    expect(button('Сохранить расписание').disabled).toBe(true);
    await toggle();
    expect(api.save).toHaveBeenCalledWith('c1', expect.objectContaining({ active: false }));
  });

  it('switches to once a month and warns about a draft and a failed run', async () => {
    api.get.mockResolvedValue({ schedule: schedule({ lastFailed: true }) });
    await mount(['manager'], 'draft');
    expect(host.textContent).toContain('когда лист будет опубликован');
    expect(host.textContent).toContain('Прошлое назначение не прошло');
    await choose('monthly');
    expect(host.textContent).toContain('Число месяца');
    await click(button('Добавить мою команду'));
    expect(host.textContent).toContain('Моя команда ×');
  });

  it('says so when saving is refused, and is hidden from those who may not assign', async () => {
    api.get.mockResolvedValue({ schedule: schedule() });
    api.save.mockRejectedValue(new Error('nope'));
    await mount(['instructor']);
    await click(button('Сохранить расписание'));
    expect(host.querySelector('[role="alert"]')).not.toBeNull();
    act(() => root?.unmount());
    host.remove();
    await mount(['mentor']);
    expect(host.textContent).toBe('');
  });
});
