// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from 'i18next';

import '../../i18n/index.js';
import { discardBackgroundJob, getBackgroundJobs, retryBackgroundJob, type BackgroundJobsOverview } from '../../shared/api/backgroundJobs.js';
import { BackgroundJobsBlock } from './BackgroundJobsBlock.js';

vi.mock('../../shared/api/backgroundJobs.js', () => ({ getBackgroundJobs: vi.fn(), retryBackgroundJob: vi.fn(), discardBackgroundJob: vi.fn() }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const calm: BackgroundJobsOverview = {
  queue: { status: 'ok', waiting: 2, active: 1, delayed: 1, oldestWaitingSeconds: 7 },
  outbox: { pending: 0, oldestSeconds: 0 },
  items: [],
};
const job = { source: 'queue' as const, id: 'j1', name: 'assessment.export', reason: 'timeout' as const, attempts: 5, failedAt: '2027-01-01T10:00:00Z', requestId: 'r-1' };

let host: HTMLDivElement;
let root: Root;
const onChange = vi.fn();

beforeAll(async () => { await i18n.changeLanguage('en'); });
beforeEach(() => {
  vi.clearAllMocks();
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const render = () => act(async () => { root.render(<BackgroundJobsBlock onChange={onChange} />); });
const press = (label: string) => act(async () => {
  [...host.querySelectorAll('button')].find((button) => button.textContent === label)!.click();
});

describe('BackgroundJobsBlock', () => {
  it('says that nothing failed and how far the queue is behind', async () => {
    vi.mocked(getBackgroundJobs).mockResolvedValue(calm);
    await render();
    expect(host.textContent).toContain('nothing failed');
    expect(host.textContent).toContain('Waiting: 3, running: 1, the oldest has waited 7 s.');
  });

  it('names a failed job and runs it again', async () => {
    vi.mocked(getBackgroundJobs).mockResolvedValueOnce({ ...calm, items: [job] }).mockResolvedValue(calm);
    vi.mocked(retryBackgroundJob).mockResolvedValue({ accepted: true });
    await render();
    expect(host.textContent).toContain('Export of test results');
    expect(host.textContent).toContain('Took too long');
    await press('Run again');
    expect(retryBackgroundJob).toHaveBeenCalledWith(job);
    expect(onChange).toHaveBeenCalled();
    expect(host.textContent).toContain('nothing failed');
  });

  it('removes a job only after a second press and shows a refusal', async () => {
    vi.mocked(getBackgroundJobs).mockResolvedValue({ ...calm, items: [job] });
    vi.mocked(discardBackgroundJob).mockRejectedValue(new Error('gone'));
    await render();
    await press('Remove');
    expect(discardBackgroundJob).not.toHaveBeenCalled();
    await press('Remove for good?');
    expect(host.textContent).toContain('That did not work. Try again.');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('says that the queue is not set up', async () => {
    vi.mocked(getBackgroundJobs).mockResolvedValue({ ...calm, queue: { ...calm.queue, status: 'disabled' } });
    await render();
    expect(host.textContent).toContain('The job queue is not set up on this server.');
  });

  it('shows a failed load', async () => {
    vi.mocked(getBackgroundJobs).mockRejectedValue(new Error('down'));
    await render();
    expect(host.textContent).toContain('Unable to load the background jobs.');
  });
});
