import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { WindowFrame } from './windowFrame.js';

describe('frame of a window', () => {
  it('has a title, a close button, a body and the row of buttons', () => {
    const html = renderToStaticMarkup(<WindowFrame footer={<button type="button">Done</button>} onClose={() => undefined} open title="Hotkeys"><p>Body</p></WindowFrame>);
    expect(html).toContain('class="ds-dialog ds-window"');
    expect(html).toContain('<h2');
    expect(html).toContain('Hotkeys');
    expect(html).toContain('ds-window__close');
    expect(html).toContain('<div class="ds-window__body"><p>Body</p></div>');
    expect(html).toContain('<footer class="ds-window__foot"><button type="button">Done</button></footer>');
  });

  it('can be wide and has no row of buttons when there are none', () => {
    const html = renderToStaticMarkup(<WindowFrame onClose={() => undefined} open title="Wide" wide>x</WindowFrame>);
    expect(html).toContain('ds-window ds-window--wide');
    expect(html).not.toContain('ds-window__foot');
  });
});
