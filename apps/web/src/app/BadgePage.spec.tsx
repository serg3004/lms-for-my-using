// @vitest-environment jsdom
import '../i18n/index.js';

import i18n from 'i18next';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../shared/api/auth.js', async (importOriginal) => ({ ...(await importOriginal<typeof import('../shared/api/auth.js')>()), getCurrentUser: vi.fn().mockResolvedValue(null) }));
vi.mock('../shared/api/badge.js', () => ({ badgeLogin: vi.fn() }));

import { BadgePage } from './BadgePage.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: ReturnType<typeof createRoot> | undefined;
let host: HTMLDivElement | undefined;
afterEach(() => { act(() => root?.unmount()); host?.remove(); });
beforeEach(async () => {
  await i18n.changeLanguage('ru');
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  await act(async () => root?.render(<MemoryRouter><BadgePage /></MemoryRouter>));
});

describe('badge sign-in page (PR 617)', () => {
  it('uses the same layout as the sign-in: hero and a card', () => {
    expect(host!.querySelector('main.login-page .login-hero')).not.toBeNull();
    expect(host!.querySelector('main.login-page .login-side .login-card')).not.toBeNull();
  });

  it('every button shows a visible text', () => {
    const buttons = [...host!.querySelectorAll('button')];
    expect(buttons.length).toBeGreaterThan(0);
    for (const button of buttons) expect((button.textContent ?? '').trim()).not.toBe('');
  });
});
