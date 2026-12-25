// @vitest-environment jsdom
import '../../i18n/index.js';

import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { AdminUsersFilters } from './AdminUsersFilters.js';
import type { FilterOption } from './useUserFilterOptions.js';
import { EMPTY_USER_FILTERS, type AdminUsersFilters as Filters } from './model.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement | undefined;
beforeEach(() => { localStorage.clear(); });
const departments: FilterOption[] = [{ id: 'd1', name: 'Продажи', child: false }, { id: 'd2', name: 'Колл-центр', child: true }];
const groups: FilterOption[] = [{ id: 'g1', name: 'Новички', child: false }];
afterEach(() => { container?.remove(); container = undefined; });

function Harness() {
  const [filters, setFilters] = useState<Filters>(EMPTY_USER_FILTERS);
  return <><AdminUsersFilters departments={departments} filters={filters} groups={groups} onChange={setFilters} /><output>{JSON.stringify(filters)}</output></>;
}

async function render() {
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () => { createRoot(container!).render(<Harness />); });
  return container;
}
const click = (element: Element | null | undefined) => act(async () => { (element as HTMLElement).click(); });
const choose = (select: HTMLSelectElement, value: string) => act(async () => { select.value = value; select.dispatchEvent(new Event('change', { bubbles: true })); });

describe('AdminUsersFilters (stage 28.4)', () => {
  it('offers the search «Имя, почта или должность» and the selects role, department and group', async () => {
    const root = await render();
    expect(root.querySelector<HTMLInputElement>('input[type="search"], input')!.placeholder).toBe('Имя, почта или должность');
    const selects = Array.from(root.querySelectorAll('select'));
    expect(selects.map((select) => select.options[0]!.textContent)).toEqual(['Все роли', 'Все подразделения', 'Все группы']);
    expect(Array.from(selects[1]!.options).map((option) => option.textContent)).toEqual(['Все подразделения', 'Продажи', '— Колл-центр']);
  });

  it('narrows the list by role, department and group and resets all of them with one button', async () => {
    const root = await render();
    expect(root.querySelector('button[type="button"]')).toBeNull();
    const [role, department, group] = Array.from(root.querySelectorAll('select'));
    await choose(role!, 'manager');
    await choose(department!, 'd2');
    await choose(group!, 'g1');
    const out = root.querySelector('output')!.textContent!;
    expect(out).toContain('"role":"manager"');
    expect(out).toContain('"departmentId":"d2"');
    expect(out).toContain('"groupId":"g1"');
    await click(Array.from(root.querySelectorAll('button')).find((button) => button.textContent?.includes('Сбросить')));
    expect(root.querySelector('output')!.textContent).toContain('"role":""');
    expect(root.querySelector('button[type="button"]')).toBeNull();
  });
});
