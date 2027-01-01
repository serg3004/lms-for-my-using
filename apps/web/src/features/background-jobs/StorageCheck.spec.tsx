// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from 'i18next';

import '../../i18n/index.js';
import { cleanUpStorage, getStorageReport, type StorageReport } from '../../shared/api/storageCheck.js';
import { StorageCheck } from './StorageCheck.js';

vi.mock('../../shared/api/storageCheck.js', () => ({ getStorageReport: vi.fn(), cleanUpStorage: vi.fn() }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const report: StorageReport = { retentionDays: 30, checked: 12, orphans: 2, deleted: 0, missing: [{ id: 'm1', title: 'Safety rules' }], missingCount: 1 };

let host: HTMLDivElement;
let root: Root;

beforeAll(async () => { await i18n.changeLanguage('en'); });
beforeEach(async () => {
  vi.clearAllMocks();
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  await act(async () => { root.render(<StorageCheck />); });
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const press = (label: string) => act(async () => {
  [...host.querySelectorAll('button')].find((button) => button.textContent === label)!.click();
});

describe('StorageCheck (stage 28.20)', () => {
  it('reports on demand and deletes extra files only after a second press', async () => {
    vi.mocked(getStorageReport).mockResolvedValue(report);
    vi.mocked(cleanUpStorage).mockResolvedValue({ ...report, deleted: 2 });
    expect(getStorageReport).not.toHaveBeenCalled();

    await press('Compare files with storage');
    expect(host.textContent).toContain('Safety rules');

    await press('Delete extra files');
    expect(cleanUpStorage).not.toHaveBeenCalled();
    await press('Delete them for good?');
    expect(host.textContent).toContain('Deleted now: 2.');
    expect(host.textContent).not.toContain('Delete extra files');
  });

  it('says when the storage cannot be read', async () => {
    vi.mocked(getStorageReport).mockRejectedValue(new Error('503'));
    await press('Compare files with storage');
    expect(host.textContent).toContain('Could not compare');
  });
});
