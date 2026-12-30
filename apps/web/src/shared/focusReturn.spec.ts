// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';

import { keepFocusOnClose } from './focusReturn.js';

const later = () => new Promise((resolve) => setTimeout(resolve, 120));
let stop: (() => void) | undefined;

function page() {
  document.body.innerHTML = '<main><button id="menu">menu</button><button id="item">item</button></main>';
  stop = keepFocusOnClose();
  document.getElementById('menu')!.focus();
  document.getElementById('item')!.focus();
}

function openWindow(html = '<div role="dialog"><button>ok</button></div>') {
  const holder = document.createElement('div');
  holder.innerHTML = html;
  document.body.append(holder);
  holder.querySelector('button')!.focus();
  return holder;
}

describe('focus after a window closes (28.13)', () => {
  afterEach(() => stop?.());

  it('returns to what opened the window', async () => {
    page();
    openWindow().remove();
    await later();
    expect(document.activeElement?.id).toBe('item');
  });

  it('takes the control before it when the opener is gone, as a menu item is', async () => {
    page();
    const window = openWindow();
    document.getElementById('item')!.remove();
    window.remove();
    await later();
    expect(document.activeElement?.id).toBe('menu');
  });

  it('works for a dialog that is closed but stays on the page', async () => {
    page();
    const window = openWindow('<dialog open><button>ok</button></dialog>');
    (document.activeElement as HTMLElement).blur();
    window.querySelector('dialog')!.removeAttribute('open');
    await later();
    expect(document.activeElement?.id).toBe('item');
  });

  it('falls back to the main part of the page', async () => {
    page();
    const window = openWindow();
    document.querySelectorAll('main button').forEach((button) => button.remove());
    window.remove();
    await later();
    expect(document.activeElement?.tagName).toBe('MAIN');
  });

  it('leaves the focus alone when the window has put it somewhere', async () => {
    page();
    const window = openWindow();
    window.remove();
    document.getElementById('menu')!.focus();
    await later();
    expect(document.activeElement?.id).toBe('menu');
  });
});
