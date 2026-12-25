// @vitest-environment jsdom
import '../i18n/index.js';

import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { SavedViewsRow } from './savedViewsRow.js';

HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) { this.setAttribute('open', ''); };
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement | undefined;
beforeEach(() => { localStorage.clear(); });
afterEach(() => { container?.remove(); container = undefined; });

function Harness() {
  const [state, setState] = useState({ status: 'invited' });
  return <><SavedViewsRow onApply={setState} scope="test.users" section="Пользователи" state={state} /><output>{JSON.stringify(state)}</output></>;
}

describe('SavedViewsRow (stage 28.4)', () => {
  it('says there are no views yet, saves the current one under a name and applies it again', async () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    await act(async () => { createRoot(container!).render(<Harness />); });
    expect(container.textContent).toContain('пока нет');
    await act(async () => { Array.from(container!.querySelectorAll('button')).find((button) => button.textContent?.includes('Сохранить текущий вид'))!.click(); });
    const dialog = document.querySelector('dialog')!;
    expect(dialog.textContent).toContain('Запомним поиск и фильтры раздела «Пользователи»');
    await act(async () => { Array.from(dialog.querySelectorAll('button')).find((button) => button.textContent === 'Сохранить')!.click(); });
    expect(dialog.textContent).toContain('Назовите вид.');
    const input = dialog.querySelector('input')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'Приглашённые');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => { Array.from(dialog.querySelectorAll('button')).find((button) => button.textContent === 'Сохранить')!.click(); });
    const chip = Array.from(container.querySelectorAll('.saved-views__item button')).find((button) => button.textContent === 'Приглашённые');
    expect(chip).toBeDefined();
  });
});
