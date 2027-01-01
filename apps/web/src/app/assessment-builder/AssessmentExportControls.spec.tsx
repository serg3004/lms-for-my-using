// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from 'i18next';

import '../../i18n/index.js';
import { ApiClientError, apiDownloadRequest, apiRequest } from '../../shared/apiClient.js';
import { AssessmentExportControls } from './AssessmentExportControls.js';

vi.mock('../../shared/apiClient.js', async (original) => ({ ...(await original<object>()), apiDownloadRequest: vi.fn(), apiRequest: vi.fn() }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

beforeAll(async () => { await i18n.changeLanguage('en'); });
beforeEach(async () => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  await act(async () => { root.render(<AssessmentExportControls hasFolder={false} path="/exports" query="" />); });
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
});

const press = (label: string) => act(async () => {
  [...host.querySelectorAll('button')].find((button) => button.textContent === label)!.click();
});
const queued = () => vi.mocked(apiDownloadRequest).mockResolvedValueOnce({
  blob: new Blob([JSON.stringify({ statusUrl: '/exports/1' })], { type: 'application/json' }), filename: null,
});

describe('AssessmentExportControls (stage 28.20)', () => {
  it('says when the results do not fit one file', async () => {
    vi.mocked(apiDownloadRequest).mockRejectedValueOnce(new ApiClientError('too large', 413));
    await press('XLSX');
    expect(host.textContent).toContain('narrow the period or the filters');
  });

  it('shows how long a prepared file is kept and drops it once it is gone', async () => {
    queued();
    vi.mocked(apiRequest).mockResolvedValueOnce({ state: 'completed', downloadUrl: '/exports/1/file', expiresAt: '2027-01-02T10:00:00Z' });
    await press('PDF');
    await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
    expect(host.textContent).toContain('The file can be downloaded until');

    vi.mocked(apiDownloadRequest).mockRejectedValueOnce(new ApiClientError('not found', 404));
    await press('Download file');
    expect(host.textContent).toContain('The file is gone');
    expect(host.textContent).not.toContain('Download file');
  });
});
