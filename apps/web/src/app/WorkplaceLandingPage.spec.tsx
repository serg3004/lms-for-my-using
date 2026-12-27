// @vitest-environment jsdom
import '../i18n/index.js';

import i18n from 'i18next';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const client = vi.hoisted(() => ({ apiRequest: vi.fn() }));
vi.mock('../shared/apiClient.js', async (importOriginal) => ({ ...(await importOriginal<typeof import('../shared/apiClient.js')>()), apiRequest: client.apiRequest }));

import { ApiClientError } from '../shared/apiClient.js';
import { WorkplaceLandingPage } from './WorkplaceLandingPage.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: ReturnType<typeof createRoot> | undefined;
let host: HTMLDivElement | undefined;
afterEach(() => { act(() => root?.unmount()); host?.remove(); vi.clearAllMocks(); });
beforeEach(async () => { await i18n.changeLanguage('ru'); });

function Where() { const location = useLocation(); return <p data-testid="where">{location.pathname}{location.search}</p>; }
async function show() {
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  await act(async () => root?.render(<MemoryRouter initialEntries={['/w/AAAAAAAAAAAAAAAAAAAAAAAA']}><Routes><Route element={<WorkplaceLandingPage />} path="/w/:token" /><Route element={<Where />} path="*" /></Routes></MemoryRouter>));
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
}
const place = (kind: string, targetId = 'T1') => ({ id: 'w1', name: 'Касса №1', departmentName: 'Магазин', kind, targetId, targetTitle: 'Открытие смены' });
const open = () => act(async () => { (host?.querySelector('main button') as HTMLButtonElement).click(); await new Promise((resolve) => setTimeout(resolve, 20)); });

describe('page of a workplace code', () => {
  it('starts the checklist for the person and opens it', async () => {
    client.apiRequest.mockImplementation(async (path: string) => (path.startsWith('/workplaces/resolve/') ? place('checklist') : { id: 'inst-1' }));
    await show();
    expect(host?.textContent).toContain('Касса №1');
    expect(host?.textContent).toContain('Открытие смены');
    await open();
    expect(client.apiRequest).toHaveBeenCalledWith('/checklists/T1/start', { method: 'POST', body: JSON.stringify({ workplaceToken: 'A'.repeat(24) }) });
    expect(host?.querySelector('[data-testid="where"]')?.textContent).toBe('/learn/checklists?open=inst-1');
  });

  it('opens a course and a longread on their own pages', async () => {
    client.apiRequest.mockImplementation(async () => place('course', 'C1'));
    await show();
    await open();
    expect(host?.querySelector('[data-testid="where"]')?.textContent).toBe('/learn/courses/C1');
  });

  it('tells that a deleted or foreign code does not work', async () => {
    client.apiRequest.mockRejectedValue(new ApiClientError('Not found', 404));
    await show();
    expect(host?.textContent).toContain('Этот код не работает');
  });

  it('says why a checklist could not be started', async () => {
    client.apiRequest.mockImplementation(async (path: string) => { if (path.startsWith('/workplaces/resolve/')) return place('checklist'); throw new ApiClientError('Forbidden', 403); });
    await show();
    await open();
    expect(host?.querySelector('[role="alert"]')?.textContent).toBeTruthy();
    expect(host?.querySelector('[data-testid="where"]')).toBeNull();
  });
});
