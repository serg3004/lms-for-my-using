// @vitest-environment jsdom
import '../../i18n/index.js';

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock('../../shared/apiClient.js', async (original) => ({ ...(await original<object>()), apiRequest: api.apiRequest }));

import { WorkSubmissionPanel } from './WorkSubmissionPanel.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: ReturnType<typeof createRoot> | undefined;
let host: HTMLDivElement | undefined;

const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
async function show() {
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  await act(async () => root?.render(<WorkSubmissionPanel lesson={{ id: 'lesson-1', type: 'practical' }} />));
  await flush();
}
const picker = () => host?.querySelector<HTMLInputElement>('input[type="file"]');

describe('the practical work of a lesson (stage 28.5)', () => {
  beforeEach(() => api.apiRequest.mockReset());
  afterEach(() => { act(() => root?.unmount()); host?.remove(); });

  it('sends the chosen file for review', async () => {
    api.apiRequest.mockResolvedValue({ item: null });
    await show();
    const file = new File(['report'], 'report.pdf', { type: 'application/pdf' });
    Object.defineProperty(picker(), 'files', { value: [file] });
    await act(async () => { picker()?.dispatchEvent(new Event('change', { bubbles: true })); });
    await flush();

    const sent = api.apiRequest.mock.calls.find(([path]) => path === '/work-submissions')?.[1] as RequestInit;
    expect(sent.method).toBe('POST');
    expect((sent.body as FormData).get('lessonId')).toBe('lesson-1');
    expect(((sent.body as FormData).get('file') as File).name).toBe('report.pdf');
  });

  it('shows the reviewer comment of returned work and lets the learner send again', async () => {
    api.apiRequest.mockResolvedValue({ item: { id: 'w1', status: 'returned', fileName: 'report.pdf', score: null, comment: 'Add a photo' } });
    await show();

    expect(host?.textContent).toContain('Add a photo');
    expect(host?.querySelector('a')?.getAttribute('href')).toBe('/api/v1/work-submissions/w1/file');
    expect(picker()).toBeTruthy();
  });

  it('offers nothing to send while the work waits for review', async () => {
    api.apiRequest.mockResolvedValue({ item: { id: 'w1', status: 'new', fileName: null, score: null, comment: null } });
    await show();

    expect(host?.querySelector('[role="status"]')).toBeTruthy();
    expect(picker()).toBeNull();
  });
});
