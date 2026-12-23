import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import '../../i18n/index.js';
import { RouteErrorView, RouteLoading } from './RouteStates.js';
import { UndoToast } from './UndoToast.js';

describe('route states', () => {
  it('announces the loading placeholder to a screen reader', () => {
    const html = renderToStaticMarkup(<RouteLoading />);
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('Страница загружается...');
    expect(html).not.toContain('Повторить');
  });

  it('shows the request number and both ways out on an error', () => {
    const html = renderToStaticMarkup(<RouteErrorView requestId="K3-9X" />);
    expect(html).toContain('role="alert"');
    expect(html).toContain('Номер запроса: K3-9X');
    expect(html).toContain('Повторить');
    expect(html).toContain('Назад');
  });

  it('draws no toast while nothing was deleted', () => {
    expect(renderToStaticMarkup(<UndoToast />)).toBe('');
  });
});
