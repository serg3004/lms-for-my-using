import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { KeysDialog, TourDialog } from './ShellDialogs.js';

describe('windows of the shell', () => {
  it('lists the four hotkeys with a single main button', () => {
    const html = renderToStaticMarkup(<KeysDialog onClose={() => undefined} open />);
    for (const key of ['Ctrl K', '?', 'Esc', 'Tab']) expect(html).toContain(`<kbd>${key}</kbd>`);
    expect(html.match(/ds-button--primary/g)).toHaveLength(1);
  });

  it('puts the step into the title and offers «Skip» and the next step on the first one, no «Back»', () => {
    const html = renderToStaticMarkup(<TourDialog onClose={() => undefined} onStep={() => undefined} open step={0} />);
    expect(html).toContain('shell-tour__icon');
    expect(html.match(/<button/g)).toHaveLength(3);
    expect(html).not.toContain('shell.tour.back');
  });

  it('offers «Back» after the first step', () => {
    const html = renderToStaticMarkup(<TourDialog onClose={() => undefined} onStep={() => undefined} open step={2} />);
    expect(html.match(/<button/g)).toHaveLength(4);
  });
});
