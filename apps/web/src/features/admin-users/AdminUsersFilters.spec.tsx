// @vitest-environment jsdom
import '../../i18n/index.js';

import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { AdminUsersFilters } from './AdminUsersFilters.js';
import { EMPTY_USER_FILTERS, type AdminUsersFilters as Filters } from './model.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement | undefined;
beforeEach(() => { localStorage.clear(); });
afterEach(() => { container?.remove(); container = undefined; });

function Harness() {
  const [filters, setFilters] = useState<Filters>(EMPTY_USER_FILTERS);
  return <><AdminUsersFilters filters={filters} onChange={setFilters} /><output>{JSON.stringify(filters)}</output></>;
}

async function render() {
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () => { createRoot(container!).render(<Harness />); });
  return container;
}
const click = (element: Element | null | undefined) => act(async () => { (element as HTMLElement).click(); });

describe('AdminUsersFilters (stage 27.7)', () => {
  it('adds the role filter as a chip, narrows the list and clears it', async () => {
    const root = await render();
    await click(root.querySelector('.ds-menu > button'));
    const items = Array.from(root.querySelectorAll('[role="menuitem"]'));
    expect(items.map((item) => item.textContent)).toEqual(['Роль', 'Статус']);
    await click(items[0]);
    const select = root.querySelector<HTMLSelectElement>('.filter-chips__chip select')!;
    await act(async () => { select.value = 'manager'; select.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(root.querySelector('output')!.textContent).toContain('"role":"manager"');
    await click(root.querySelector('.filter-chips__clear'));
    expect(root.querySelector('output')!.textContent).toContain('"role":""');
    expect(root.querySelector('.filter-chips__chip')).toBeNull();
  });

  it('saves the current filters as a named view and applies it again', async () => {
    const root = await render();
    await click(root.querySelector('.ds-menu > button'));
    await click(root.querySelectorAll('[role="menuitem"]')[1]);
    const select = root.querySelector<HTMLSelectElement>('.filter-chips__chip select')!;
    await act(async () => { select.value = 'invited'; select.dispatchEvent(new Event('change', { bubbles: true })); });
    const input = root.querySelector<HTMLInputElement>('.saved-views__form input')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'Приглашённые');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => { root.querySelector('.saved-views__form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
    await click(root.querySelector('.filter-chips__clear'));
    expect(root.querySelector('output')!.textContent).toContain('"status":""');
    await click(root.querySelector('.saved-views__item button'));
    expect(root.querySelector('output')!.textContent).toContain('"status":"invited"');
  });
});
