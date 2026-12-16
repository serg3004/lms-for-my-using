// @vitest-environment jsdom
import '../i18n/index.js';

import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { FilterChips, type FilterDefinition } from './filterChips.js';
import { SavedViewsBar, useSavedViews } from './savedViews.js';
import { SideDrawer } from './SideDrawer.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement | undefined;
beforeEach(() => {
  localStorage.clear();
  // jsdom has no modal dialog: a minimal stand-in that only tracks the open state
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) { this.removeAttribute('open'); };
});
afterEach(() => { container?.remove(); container = undefined; });

async function render(node: React.ReactNode) {
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () => { createRoot(container!).render(node); });
  return container;
}

const filters: FilterDefinition[] = [
  { key: 'role', label: 'Роль', options: [{ value: 'admin', label: 'Администратор' }, { value: 'learner', label: 'Ученик' }] },
  { key: 'q', label: 'Имя' },
];

function ChipsHarness() {
  const [active, setActive] = useState<string[]>([]);
  const [values, setValues] = useState<Record<string, string>>({});
  return <>
    <FilterChips active={active} filters={filters} onAdd={(key) => setActive([...active, key])} onChange={(key, value) => setValues({ ...values, [key]: value })}
      onClear={() => { setActive([]); setValues({}); }} onRemove={(key) => setActive(active.filter((item) => item !== key))} values={values} />
    <output>{JSON.stringify(values)}</output>
  </>;
}

describe('FilterChips', () => {
  it('adds a filter from the menu as a chip, changes its value and removes it', async () => {
    const root = await render(<ChipsHarness />);
    const click = (el: Element | null | undefined) => act(async () => { (el as HTMLElement).click(); });
    expect(root.querySelector('.filter-chips__chip')).toBeNull();

    await click(root.querySelector('.ds-menu > button'));
    const items = Array.from(root.querySelectorAll('[role="menuitem"]'));
    expect(items.map((item) => item.textContent)).toEqual(['Роль', 'Имя']);
    await click(items[0]);

    const select = root.querySelector<HTMLSelectElement>('.filter-chips__chip select')!;
    expect(select.getAttribute('aria-label')).toBe('Роль');
    await act(async () => { select.value = 'learner'; select.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(root.querySelector('output')!.textContent).toBe('{"role":"learner"}');

    await click(root.querySelector('.filter-chips__remove'));
    expect(root.querySelector('.filter-chips__chip')).toBeNull();
  });

  it('offers only the filters that are not in use and clears them all', async () => {
    const root = await render(<ChipsHarness />);
    const click = (el: Element | null | undefined) => act(async () => { (el as HTMLElement).click(); });
    await click(root.querySelector('.ds-menu > button'));
    await click(root.querySelector('[role="menuitem"]'));
    await click(root.querySelector('.ds-menu > button'));
    expect(Array.from(root.querySelectorAll('[role="menuitem"]')).map((item) => item.textContent)).toEqual(['Имя']);
    await click(root.querySelector('.filter-chips__clear'));
    expect(root.querySelector('.filter-chips__chip')).toBeNull();
  });
});

function ViewsHarness() {
  const saved = useSavedViews<{ role: string }>('test-list');
  const [applied, setApplied] = useState('');
  return <>
    <SavedViewsBar onApply={(state) => setApplied(state.role)} onRemove={saved.remove} onSave={(name) => saved.save(name, { role: 'admin' })} views={saved.views} />
    <output>{applied}</output>
  </>;
}

describe('saved views', () => {
  it('saves under a name, applies, remembers in the browser and deletes', async () => {
    const root = await render(<ViewsHarness />);
    const input = root.querySelector<HTMLInputElement>('.saved-views__form input')!;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    await act(async () => { setter.call(input, 'Админы'); input.dispatchEvent(new Event('input', { bubbles: true })); });
    await act(async () => { root.querySelector<HTMLFormElement>('.saved-views__form')!.requestSubmit(); });

    expect(JSON.parse(localStorage.getItem('lms.views.test-list')!)).toMatchObject([{ name: 'Админы', state: { role: 'admin' } }]);
    const [apply, remove] = Array.from(root.querySelectorAll<HTMLButtonElement>('.saved-views__item button'));
    await act(async () => { apply!.click(); });
    expect(root.querySelector('output')!.textContent).toBe('admin');
    expect(remove!.getAttribute('aria-label')).toBe('Удалить вид: Админы');
    await act(async () => { remove!.click(); });
    expect(root.querySelector('.saved-views__item')).toBeNull();
    expect(JSON.parse(localStorage.getItem('lms.views.test-list')!)).toEqual([]);
  });

  it('does not save an empty name and survives blocked or broken storage', async () => {
    localStorage.setItem('lms.views.test-list', '{not json');
    const root = await render(<ViewsHarness />);
    expect(root.querySelector('.saved-views__item')).toBeNull();
    expect(root.querySelector<HTMLButtonElement>('.saved-views__form button')!.disabled).toBe(true);
  });
});

describe('SideDrawer', () => {
  it('is a labelled modal panel that closes from its button and keeps its parts', async () => {
    let closed = 0;
    const root = await render(<SideDrawer footer={<button type="button">Готово</button>} header={<nav>Вкладки</nav>} onClose={() => { closed += 1; }} open title="Курс">Содержимое</SideDrawer>);
    const dialog = root.querySelector('dialog')!;
    expect(dialog.className).toContain('side-drawer');
    expect(dialog.getAttribute('aria-labelledby')).toBe(root.querySelector('h2')!.id);
    expect(root.querySelector('.side-drawer__body')!.textContent).toBe('Содержимое');
    expect(root.querySelector('.side-drawer__sub')!.textContent).toBe('Вкладки');
    expect(root.querySelector('.side-drawer__foot')!.textContent).toBe('Готово');
    await act(async () => { root.querySelector<HTMLButtonElement>('.side-drawer__close')!.click(); });
    expect(closed).toBe(1);
    expect(root.querySelector('.side-drawer__close')!.getAttribute('aria-label')).toBe('Закрыть панель');
  });
});
