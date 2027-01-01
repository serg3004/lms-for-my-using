// @vitest-environment jsdom
import '../i18n/index.js';
import i18n from 'i18next';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiClientError } from './apiClient.js';
import { workplaceChecksChanged, WorkplaceChecksOffNotice } from './WorkplaceChecksOff.js';

const get = vi.hoisted(() => vi.fn());
vi.mock('./api/checklists.js', () => ({ getChecklistWorkplaceSettings: get }));

const text = 'Workplace checks are switched off.';
let root: ReturnType<typeof createRoot>;
let host: HTMLDivElement;

beforeEach(async () => {
  await i18n.changeLanguage('en');
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount()); host.remove(); vi.clearAllMocks();
});
const render = () => act(async () => root.render(<WorkplaceChecksOffNotice />));

describe('WorkplaceChecksOffNotice', () => {
  it('stays silent while the module is on and when the settings cannot be read', async () => {
    get.mockRejectedValueOnce(new Error('offline'));
    await render();
    expect(host.textContent).toBe('');
    get.mockResolvedValue({ moduleEnabled: true });
    await act(async () => { workplaceChecksChanged(); });
    expect(host.textContent).toBe('');
  });

  it('says so when the module is off and follows a change of the settings', async () => {
    get.mockResolvedValue({ moduleEnabled: false });
    await render();
    expect(host.textContent).toContain(text);
    get.mockResolvedValue({ moduleEnabled: true });
    await act(async () => { workplaceChecksChanged(); });
    expect(host.textContent).toBe('');
  });

  it('words the refusal of the server in the language of the screen', () => {
    const refusal = { statusCode: 403, error: { code: 'FORBIDDEN', message: 'off', details: [{ code: 'workplace_checks_off', message: 'off' }] }, path: '/', timestamp: '' };
    expect(new ApiClientError('off', 403, refusal as never).message).toContain(text);
  });
});
