// @vitest-environment jsdom
import { HELPER_MASCOTS } from '@lms/shared/helper';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { Mascot } from './mascots.js';

describe('mascots (stage 27.20)', () => {
  it.each(HELPER_MASCOTS)('draws %s with a gradient, eyes that follow the pointer and no raw HTML injection', (id) => {
    const html = renderToStaticMarkup(<Mascot id={id} />);
    expect(html).toContain(`hp-g-${id}`);
    expect(html).toContain('hp-eyes');
    expect(html).toContain('translate(var(--ex,0px),var(--ey,0px))');
    expect(html).not.toContain('<script');
  });

  it('changes the face with the mood', () => {
    expect(renderToStaticMarkup(<Mascot id="lumo" mood="wow" />)).not.toBe(renderToStaticMarkup(<Mascot id="lumo" mood="sad" />));
  });
});
