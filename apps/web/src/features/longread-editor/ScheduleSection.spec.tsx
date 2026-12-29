// @vitest-environment jsdom
import i18n from 'i18next';
import '../../i18n/index.js';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { apiRequest } from '../../shared/apiClient.js';
import { ScheduleSection } from './ScheduleSection.js';

vi.mock('../../shared/apiClient.js', () => ({ apiRequest: vi.fn() }));
const request = vi.mocked(apiRequest);

let root: Root, container: HTMLDivElement;
beforeAll(async () => { await i18n.changeLanguage('en'); });
beforeEach(() => { Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true }); request.mockReset(); container = document.createElement('div'); document.body.append(container); root = createRoot(container); });
afterEach(async () => { await act(async () => root.unmount()); container.remove(); });

const press = async (name: string) => act(async () => { [...container.querySelectorAll('button')].find((button) => button.textContent === name)!.click(); });
async function choose(value: string) {
  const input = container.querySelector('input')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

describe('publish later', () => {
  it('plans a future time, shows it with the remarks and cancels it', async () => {
    request.mockResolvedValueOnce({ publishAt: null });
    await act(async () => root.render(<ScheduleSection longreadId="l" />));
    await choose('2000-01-01T10:00');
    await press('Plan');
    expect(container.querySelector('[role="alert"]')!.textContent).toContain('future');
    expect(request).toHaveBeenCalledTimes(1);

    request.mockResolvedValueOnce({ publishAt: '2099-01-01T10:00:00.000Z', reasons: [{}] });
    await choose('2099-01-01T10:00');
    await press('Plan');
    expect(container.textContent).toContain('Publishing is planned for');
    expect(container.querySelector('[role="alert"]')!.textContent).toContain('cannot be published right now');
    expect(request).toHaveBeenLastCalledWith('/longreads/l/publish-schedule', expect.objectContaining({ method: 'PUT' }));

    request.mockResolvedValueOnce({ publishAt: null });
    await press('Cancel the plan');
    expect(container.querySelector('input')).not.toBeNull();
    expect(request).toHaveBeenLastCalledWith('/longreads/l/publish-schedule', { method: 'DELETE' });
  });
});
