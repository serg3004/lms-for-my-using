// @vitest-environment jsdom
import '../../i18n/index.js';

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ObjectCoverDialog } from './ObjectCoverDialog.js';
import { defaultCover } from './useObjectCovers.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) { this.setAttribute('open', ''); };
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) { this.removeAttribute('open'); };

const roots: ReturnType<typeof createRoot>[] = [];
afterEach(() => { for (const root of roots.splice(0)) act(() => root.unmount()); document.body.innerHTML = ''; });

async function mount(onSave: (cover: { color: string | null; icon: string | null }) => Promise<void>, onClose = vi.fn()) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  roots.push(root);
  await act(async () => { root.render(<ObjectCoverDialog current={defaultCover('assessment', 'a1')} onClose={onClose} onSave={onSave} title="Safety test" />); });
  return onClose;
}
const press = async (text: string) => { await act(async () => { (Array.from(document.querySelectorAll('button')).find((node) => node.textContent === text) as HTMLButtonElement).click(); }); };

describe('ObjectCoverDialog (stage 27.16)', () => {
  it('gives every id the same default cover', () => {
    expect(defaultCover('longread', 'abc')).toEqual(defaultCover('longread', 'abc'));
    expect(defaultCover('longread', 'abc').icon).toBe('book');
    expect(defaultCover('checklist', 'abc').icon).toBe('shield');
  });

  it('saves the chosen cover and closes', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    const onClose = await mount(onSave);
    await press('Сохранить');
    expect(onSave).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalled();
  });

  it('resets to the default cover', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    await mount(onSave);
    await press('Обложка по умолчанию');
    expect(onSave).toHaveBeenCalledWith({ color: null, icon: null });
  });

  it('stays open and shows an error when saving fails', async () => {
    const onClose = await mount(vi.fn().mockRejectedValue(new Error('x')));
    await press('Сохранить');
    expect(document.querySelector('[role="alert"]')?.textContent).toContain('Не удалось сохранить обложку');
    expect(onClose).not.toHaveBeenCalled();
  });
});
