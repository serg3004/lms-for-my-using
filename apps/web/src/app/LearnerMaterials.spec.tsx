// @vitest-environment jsdom
import '../i18n/index.js';

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { LearnerLongreadPage } from './LearnerLongreadPage.js';
import { LearnerMaterialsPage } from './LearnerMaterialsPage.js';
import { MemoryRouter } from 'react-router-dom';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(window, 'matchMedia', { writable: true, value: () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }) });

const api = vi.hoisted(() => ({ listMyLongreads: vi.fn(), getLongreadAccess: vi.fn(), openLongreadLink: vi.fn(), longreadTarget: (id: string) => `longread:${id}` }));
vi.mock('../shared/api/longreads.js', () => api);
const assessments = vi.hoisted(() => ({ listMyAssessments: vi.fn() }));
vi.mock('../shared/api/assessments.js', () => assessments);
vi.mock('../features/longread-reader/LongreadLessonReader.js', () => ({ default: ({ lessonId, title }: { lessonId: string; title: string }) => <p>reader {lessonId} {title}</p> }));

async function mount(node: React.ReactNode) {
  const host = document.createElement('div');
  document.body.append(host);
  await act(async () => { createRoot(host).render(<MemoryRouter>{node}</MemoryRouter>); });
  await act(async () => { await Promise.resolve(); });
}

describe('my materials and the longread reader page (PR 552)', () => {
  afterEach(() => { document.body.innerHTML = ''; vi.clearAllMocks(); });

  it('lists the longreads and the standalone tests given directly, nearest due date first, and no course tests', async () => {
    api.listMyLongreads.mockResolvedValue([{ longreadId: 'l1', title: 'Safety rules', dueAt: '2030-02-01T10:00:00.000Z', status: 'in_progress' }]);
    assessments.listMyAssessments.mockResolvedValue([
      { assessment: { id: 't1', title: 'Fire test', courseId: null }, dueAt: '2030-01-01T10:00:00.000Z', completed: true },
      { assessment: { id: 't2', title: 'Course test', courseId: 'c1' }, dueAt: null, completed: false },
      { assessment: { id: 't3', title: 'Open test', courseId: null }, dueAt: null, completed: false },
    ]);
    await mount(<LearnerMaterialsPage />);
    const text = document.body.textContent ?? '';
    expect(text.indexOf('Fire test')).toBeGreaterThan(-1);
    expect(text.indexOf('Fire test')).toBeLessThan(text.indexOf('Safety rules'));
    expect(text).not.toContain('Course test'); expect(text).not.toContain('Open test');
    expect(document.querySelector('a[href="/learn/longreads/l1"]')).not.toBeNull();
    expect(document.querySelector('a[href="/learn/assessments/t1"]')).not.toBeNull();
    expect(text).toContain('Пройдено');
  });

  it('shows an empty state', async () => {
    api.listMyLongreads.mockResolvedValue([]); assessments.listMyAssessments.mockResolvedValue([]);
    await mount(<LearnerMaterialsPage />);
    expect(document.body.textContent).toContain('Вам пока ничего не назначили.');
  });

  it('opens the reader through the link token, or through the assignment without one', async () => {
    api.openLongreadLink.mockResolvedValue({ allowed: true, title: 'Safety rules' });
    await mount(<LearnerLongreadPage longreadId="l1" token={'t'.repeat(43)} />);
    await act(async () => { await Promise.resolve(); });
    expect(api.openLongreadLink).toHaveBeenCalledWith('l1', 't'.repeat(43));
    expect(document.body.textContent).toContain('reader longread:l1 Safety rules');
    document.body.innerHTML = '';
    api.getLongreadAccess.mockResolvedValue({ allowed: true, title: 'Given' });
    await mount(<LearnerLongreadPage longreadId="l2" />);
    await act(async () => { await Promise.resolve(); });
    expect(api.getLongreadAccess).toHaveBeenCalled();
    expect(document.body.textContent).toContain('reader longread:l2 Given');
  });

  it('says the longread is not available when there is no access', async () => {
    const { ApiClientError } = await import('../shared/apiClient.js');
    api.getLongreadAccess.mockRejectedValue(new ApiClientError('Not found', 404));
    await mount(<LearnerLongreadPage longreadId="l3" />);
    expect(document.body.textContent).toContain('Этот лонгрид вам недоступен');
  });
});
