// @vitest-environment jsdom
import '../i18n/index.js';

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../shared/adminPage.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../shared/adminPage.js')>();
  return { ...actual, AdminPageLayout: ({ children }: { children: React.ReactNode }) => <main>{children}</main> };
});
const api = vi.hoisted(() => ({ summary: vi.fn(), remind: vi.fn() }));
vi.mock('../shared/api/manager.js', () => ({ getManagerTeamSummary: api.summary, sendManagerOverdueReminders: api.remind }));

import { AdminTeamPage } from './AdminTeamPage.js';

Object.defineProperty(window, 'matchMedia', { writable: true, value: () => ({ matches: false, addEventListener: () => undefined, removeEventListener: () => undefined }) });
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement | undefined;
beforeEach(() => {
  api.summary.mockResolvedValue({
    membersCount: 2, completionRate: 60, dueThisWeekCount: 0, overdueCount: 1, avgTeamScore: null, upcomingDeadlines: [],
    overdueAssignments: [{ assignmentId: 'a1', courseTitle: 'Касса', userId: 'u2', groupId: null, groupName: null, dueAt: '2026-12-01T00:00:00Z' }],
    members: [
      { userId: 'u1', firstName: 'Алексей', lastName: 'Смирнов', email: 'a@x.kz', activeCoursesCount: 2, overdueCount: 0, completionPercent: 84, status: 'good' },
      { userId: 'u2', firstName: 'Мария', lastName: 'Иванова', email: 'm@x.kz', activeCoursesCount: 3, overdueCount: 1, completionPercent: 46, status: 'risk' },
    ],
  });
  api.remind.mockResolvedValue({ sent: 1, failed: 0, results: [] });
});
afterEach(() => { container?.remove(); container = undefined; vi.clearAllMocks(); });

describe('AdminTeamPage (stage 28.4)', () => {
  it('shows the three numbers and the table, and reminds only the late person about their own overdue assignments', async () => {
    container = document.createElement('div');
    document.body.appendChild(container);
    await act(async () => { createRoot(container!).render(<MemoryRouter><AdminTeamPage /></MemoryRouter>); });
    const text = container.textContent!;
    expect(text).toContain('Сотрудников');
    expect(text).toContain('С просрочками');
    expect(text).toContain('Средний прогресс');
    expect(text).toContain('Иванова Мария');
    const buttons = Array.from(container.querySelectorAll('button')).filter((button) => button.textContent === 'Напомнить');
    expect(buttons).toHaveLength(1);
    await act(async () => { buttons[0]!.click(); });
    expect(api.remind).toHaveBeenCalledWith(['a1']);
    expect(container.querySelector('[role="status"]')!.textContent).toContain('Напоминание отправлено');
  });
});
