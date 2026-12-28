// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

import { useRename } from './useRename.js';

function Library({ save, onDone }: { save: (id: string, title: string) => Promise<unknown>; onDone: () => void }) {
  const rename = useRename(save, onDone);
  return <>{rename.menuItem('one', 'Old name')}{rename.node}</>;
}

let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;
beforeEach(() => {
  Object.assign(HTMLDialogElement.prototype, { showModal(this: HTMLDialogElement) { this.setAttribute('open', ''); }, close(this: HTMLDialogElement) { this.removeAttribute('open'); } });
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

const button = (label: string) => Array.from(document.querySelectorAll('button')).find((node) => node.textContent === label)!;
const type = (value: string) => act(async () => {
  const field = document.querySelector('input')!;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, value);
  field.dispatchEvent(new Event('input', { bubbles: true }));
});
async function open(save: (id: string, title: string) => Promise<unknown>) {
  const onDone = vi.fn();
  await act(async () => root.render(<Library save={save} onDone={onDone} />));
  await act(async () => button('studio.rename').click());
  return onDone;
}

describe('useRename', () => {
  it('saves the new name, reloads the list and closes the window', async () => {
    const save = vi.fn().mockResolvedValue({});
    const onDone = await open(save);
    await type('  New name ');
    await act(async () => button('studio.renameSave').click());
    expect(save).toHaveBeenCalledWith('one', 'New name');
    expect(onDone).toHaveBeenCalled();
    expect(document.querySelector('input')).toBeNull();
  });

  it('does not save an empty name, and keeps the window with the reason when the server refuses', async () => {
    const save = vi.fn().mockRejectedValue(new Error('no'));
    const onDone = await open(save);
    await type(' ');
    expect(button('studio.renameSave').disabled).toBe(true);
    await type('New name');
    await act(async () => button('studio.renameSave').click());
    expect(document.querySelector('[role="alert"]')?.textContent).toBe('studio.renameFailed');
    expect(onDone).not.toHaveBeenCalled();
  });
});
