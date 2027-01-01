// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeAll, describe, expect, it } from 'vitest';
import i18n from 'i18next';

import '../../i18n/index.js';
import { FileState } from './FileState.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

beforeAll(async () => { await i18n.changeLanguage('en'); });

function text(node: React.ReactNode) {
  const host = document.createElement('div');
  const root = createRoot(host);
  act(() => { root.render(node); });
  const result = host.textContent;
  act(() => root.unmount());
  return result;
}

describe('FileState (stage 28.20)', () => {
  it('marks in a list only a file that cannot be opened yet', () => {
    expect(text(<FileState material={{ scanStatus: 'available' }} short />)).toBe('');
    expect(text(<FileState material={{ scanStatus: null }} />)).toBe('');
    expect(text(<FileState material={{ scanStatus: 'scanning' }} short />)).toBe('Scanning');
    expect(text(<FileState material={{ scanStatus: 'rejected', scanReason: 'scan_infected' }} short />)).toBe('Rejected');
  });

  it('says in the card why a file was rejected and that a check is repeated', () => {
    expect(text(<FileState material={{ scanStatus: 'rejected', scanReason: 'scan_infected' }} />)).toContain('malicious content');
    expect(text(<FileState material={{ scanStatus: 'pending', scanReason: 'scanner_retry' }} />)).toContain('asked for again');
  });
});
