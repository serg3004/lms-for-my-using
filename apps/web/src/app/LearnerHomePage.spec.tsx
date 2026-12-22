import '../i18n/index.js';

import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../shared/session.js', () => ({ useOptionalSession: () => null, useSession: () => ({
  currentUser: { id: 'u1', organizationId: 'o1', email: 'alex@example.com', firstName: 'Alex', lastName: 'Learner', middleName: null, position: null, shift: null, phone: null, status: 'active', locale: 'ru', timezone: 'UTC', roles: ['learner'] },
  status: 'authenticated', refreshUser: vi.fn(),
}) }));

const loadedState = {
  status: 'loaded',
  data: {
    firstName: 'Alex',
    lastName: 'Learner',
    certificatesCount: 4,
    courses: [
      { id: 'course-1', title: 'Основы безопасности', description: null, percentage: 40, completedLessons: 2, totalLessons: 5, isCompleted: false, dueAt: null, status: 'progress', colorIndex: 0 },
      { id: 'course-2', title: 'Курс по этике', description: null, percentage: 100, completedLessons: 3, totalLessons: 3, isCompleted: true, dueAt: null, status: 'done', colorIndex: 1 },
    ],
    upcomingDeadlines: [{ id: 'assignment-1', title: 'Курс по этике', dueAt: '2026-12-01T00:00:00.000Z' }],
    recentActivity: [{ key: 'lesson-1', date: '2026-01-01T00:00:00.000Z', message: 'Завершён урок «Введение»' }],
  },
};

const emptyState = {
  status: 'loaded',
  data: {
    firstName: 'Alex',
    lastName: '',
    certificatesCount: 0,
    courses: [],
    upcomingDeadlines: [],
    recentActivity: [],
  },
};

const reactMocks = vi.hoisted(() => ({
  useEffect: vi.fn(),
  useState: vi.fn(),
}));

vi.mock('react', async () => {
  const actual = await vi.importActual<typeof import('react')>('react');

  return {
    ...actual,
    useEffect: reactMocks.useEffect,
    useState: reactMocks.useState,
  };
});

import { LearnerHomePage } from './LearnerHomePage';

beforeEach(() => {
  // Children (e.g. the checklist cover) call useState too; the page's own calls are queued with mockReturnValueOnce.
  reactMocks.useState.mockImplementation((initial: unknown) => [typeof initial === 'function' ? (initial as () => unknown)() : initial, vi.fn()]);
});

afterEach(() => {
  reactMocks.useEffect.mockReset();
  reactMocks.useState.mockReset();
});

describe('LearnerHomePage', () => {
  it('shows pinned free checklists as tiles that start or continue the checklist', () => {
    reactMocks.useState.mockReturnValueOnce([{
      ...loadedState,
      data: {
        ...loadedState.data,
        pinnedChecklists: [
          { id: 'f1', title: 'Открытие смены', description: null, itemCount: 3, pinned: true, activeInstanceId: null, activeInstanceStatus: null },
          { id: 'f2', title: 'Закрытие смены', description: null, itemCount: 2, pinned: true, activeInstanceId: 'i2', activeInstanceStatus: 'in_progress' },
        ],
      },
    }, vi.fn()]);

    const html = renderToStaticMarkup(<LearnerHomePage />);

    expect(html).toContain('Закреплённые листы');
    expect(html).toContain('Открытие смены');
    expect(html).toContain('>Начать<');
    expect(html).toContain('>Продолжить<');
  });

  it('shows no pinned section when nothing is pinned', () => {
    reactMocks.useState.mockReturnValueOnce([loadedState, vi.fn()]);

    expect(renderToStaticMarkup(<LearnerHomePage />)).not.toContain('Закреплённые листы');
  });

  it('renders stats, continue learning, deadlines, and activity', () => {
    reactMocks.useState.mockReturnValueOnce([loadedState, vi.fn()]);

    const html = renderToStaticMarkup(<LearnerHomePage />);

    expect(html).toContain('Основы безопасности');
    expect(html).toContain('Курс по этике');
    expect(html).toContain('Завершён урок «Введение»');
    expect(html).toContain('>4<');
    expect(html).toContain('href="/learn/courses/course-1"');
  });

  it('highlights overdue work and keeps it in the action area', () => {
    reactMocks.useState.mockReturnValueOnce([{
      ...loadedState,
      data: {
        ...loadedState.data,
        upcomingDeadlines: [{
          id: 'assignment-overdue',
          title: 'Просроченное задание',
          dueAt: '2025-01-01T00:00:00.000Z',
          isOverdue: true,
        }],
      },
    }, vi.fn()]);

    const html = renderToStaticMarkup(<LearnerHomePage />);

    expect(html).toContain('border-color:var(--color-danger)');
    expect(html).toContain('Просрочено с');
    expect(html).toContain('href="/learn/assignments/assignment-overdue"');
  });

  it('renders empty states when there is nothing to show', () => {
    reactMocks.useState.mockReturnValueOnce([emptyState, vi.fn()]);

    const html = renderToStaticMarkup(<LearnerHomePage />);

    expect(html).toContain('Вам пока не назначено курсов.');
    expect(html).toContain('Нет предстоящих дедлайнов.');
    expect(html).toContain('Активности пока нет.');
  });
});
