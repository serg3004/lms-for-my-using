vi.mock('./ObserverSessionsBlock.js', () => ({ ObserverSessionsBlock: () => null }));
import '../i18n/index.js';

import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

const reactMocks = vi.hoisted(() => ({
  useEffect: vi.fn(),
  useState: vi.fn(),
}));

vi.mock('../shared/session.js', () => {
  const session = {
    currentUser: { id: 'learner-1', organizationId: 'org-1', email: 'learner@example.com', firstName: 'Learner', lastName: 'User', middleName: null, position: null, shift: null, phone: null, status: 'active', locale: 'ru', timezone: 'UTC', roles: ['learner'] },
    status: 'authenticated', refreshUser: vi.fn(),
  };
  return { useSession: () => session, useOptionalSession: () => session };
});

vi.mock('react', async () => {
  const actual = await vi.importActual<typeof import('react')>('react');

  return {
    ...actual,
    useEffect: reactMocks.useEffect,
    useState: reactMocks.useState,
  };
});

import { LearnerAssessmentDetailPage } from './LearnerAssessmentDetailPage';
import { LearnerAssessmentReviewPage } from './LearnerAssessmentReviewPage';
import { LearnerAssessmentsPage } from './LearnerAssessmentsPage';
import { LearnerAssessmentTakingPage } from './LearnerAssessmentTakingPage';
import { LearnerAssignmentsPage } from './LearnerAssignmentsPage';
import { LearnerCertificateDetailPage } from './LearnerCertificateDetailPage';
import { LearnerCertificatesPage } from './LearnerCertificatesPage';
import { LearnerCourseDetailPage } from './LearnerCourseDetailPage';
import { findResultForItem, LearnerChecklistsPage } from './LearnerChecklistsPage';
import { LearnerCoursesPage } from './LearnerCoursesPage';
import { LearnerLessonDetailPage } from './LearnerLessonDetailPage';
import { LearnerLessonMaterialsPage } from './LearnerLessonMaterialsPage';
import { LearnerLessonsPage } from './LearnerLessonsPage';
import { LearnerProgressPage } from './LearnerProgressPage';
import { MemoryRouter } from 'react-router-dom';

function isIdleLoadState(value: unknown) {
  return typeof value === 'object' && value !== null && 'status' in value && value.status === 'idle';
}

function useLoadingState() {
  reactMocks.useState.mockImplementation((initialState: unknown) => [
    typeof initialState === 'function' ? (initialState as () => unknown)() : initialState,
    vi.fn(),
  ]);
}

function useReadyState(value: unknown) {
  reactMocks.useState.mockImplementation((initialState: unknown) => {
    const resolvedInitial = typeof initialState === 'function' ? (initialState as () => unknown)() : initialState;
    return [isIdleLoadState(resolvedInitial) ? value : resolvedInitial, vi.fn()];
  });
}

function useFirstCallReadyState(value: unknown) {
  let callCount = 0;
  reactMocks.useState.mockImplementation((initialState: unknown) => {
    callCount++;
    const resolvedInitial = typeof initialState === 'function' ? (initialState as () => unknown)() : initialState;
    return [callCount === 1 ? value : resolvedInitial, vi.fn()];
  });
}

function useStateAtCalls(overrides: Record<number, unknown>) {
  let callCount = 0;
  reactMocks.useState.mockImplementation((initialState: unknown) => {
    callCount++;
    const resolvedInitial = typeof initialState === 'function' ? (initialState as () => unknown)() : initialState;
    return [callCount in overrides ? overrides[callCount] : resolvedInitial, vi.fn()];
  });
}

afterEach(() => {
  reactMocks.useEffect.mockReset();
  reactMocks.useState.mockReset();
});

describe('learner page smoke rendering', () => {
  it('renders lesson materials loading and loaded states', () => {
    useLoadingState();
    expect(renderToStaticMarkup(<MemoryRouter><LearnerLessonMaterialsPage lessonId="lesson-1" /></MemoryRouter>)).toContain('role="status"');

    useReadyState({
      status: 'loaded',
      lesson: {
        id: 'lesson-1', organizationId: 'org-1', courseId: 'course-1', title: 'Fire safety', slug: 'fire-safety', description: null, order: 1, status: 'published', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      },
      materials: [{
        id: 'material-1', organizationId: 'org-1', courseId: 'course-1', lessonId: 'lesson-1', title: 'Checklist', slug: 'checklist', description: 'Inspection steps', kind: 'file', fileName: 'checklist.pdf', fileUrl: '/file.pdf', mimeType: 'application/pdf', sizeBytes: 100, status: 'active', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      }],
    });
    expect(renderToStaticMarkup(<MemoryRouter><LearnerLessonMaterialsPage lessonId="lesson-1" /></MemoryRouter>)).toContain('Checklist');
  });
  it('renders courses loading state without crashing', () => {
    useLoadingState();

    const html = renderToStaticMarkup(<MemoryRouter><LearnerCoursesPage /></MemoryRouter>);

    expect(html).toContain('role="status"');
  });

  it('renders courses happy path without crashing', () => {
    useFirstCallReadyState({
      status: 'loaded',
      data: { open: [], mine: [
        {
          id: 'course-1',
          title: 'MVP Onboarding Course',
          description: 'Pilot course description',
          percentage: 40,
          completedLessons: 2,
          totalLessons: 5,
          isCompleted: false,
          dueAt: null,
          status: 'progress',
          colorIndex: 0,
        },
      ] },
    });

    const html = renderToStaticMarkup(<MemoryRouter><LearnerCoursesPage /></MemoryRouter>);

    expect(html).toContain('MVP Onboarding Course');
    expect(html).toContain('href="/learn/courses/course-1"');
    expect(html).toContain('40%');
  });

  it('renders assignments loading state without crashing', () => {
    useLoadingState();

    const html = renderToStaticMarkup(<MemoryRouter><LearnerAssignmentsPage /></MemoryRouter>);

    expect(html).toContain('role="status"');
  });

  it('renders assignments happy path without crashing', () => {
    // useState call order in LearnerAssignmentsPage: useAsyncData's internal state is call 1 (the page and filters live in the address).
    useStateAtCalls({
      1: {
        status: 'loaded',
        data: {
          assignments: [
            {
              id: 'assignment-1',
              organizationId: 'org-1',
              courseId: 'course-1',
              userId: 'learner-1',
              groupId: null,
              status: 'assigned',
              dueAt: '2026-01-02T00:00:00.000Z',
              createdAt: '2026-01-01T00:00:00.000Z',
              updatedAt: '2026-01-01T00:00:00.000Z',
              courseTitle: 'MVP Onboarding Course',
              userName: 'Learner One',
              groupName: null,
            },
          ],
          total: 1,
          pageSize: 20,
        },
      },
    });

    const html = renderToStaticMarkup(<MemoryRouter><LearnerAssignmentsPage /></MemoryRouter>);

    expect(html).toContain('href="/learn/assignments/assignment-1"');
    expect(html).toContain('MVP Onboarding Course');
    expect(html).toContain('Learner One');
  });

  it('renders assessments loading state without crashing', () => {
    useLoadingState();

    const html = renderToStaticMarkup(<MemoryRouter><LearnerAssessmentsPage /></MemoryRouter>);

    expect(html).toContain('role="status"');
  });

  it('renders assessments happy path without crashing', () => {
    // useState call order in LearnerAssessmentsPage: useAsyncData's internal loadState is call 1
    // (the search and filters live in the address).
    useStateAtCalls({
      1: {
        status: 'loaded',
        data: {
          rows: [
            {
              assessment: {
                id: 'assessment-1',
                organizationId: 'org-1',
                courseId: 'course-1',
                lessonId: 'lesson-1',
                title: 'MVP Quiz',
                slug: 'mvp-quiz',
                description: 'Check MVP understanding',
                status: 'published',
                passingScore: 70,
                maxAttempts: 3,
                availableAfterCourseCompletion: false,
                createdAt: '2026-01-01T00:00:00.000Z',
                updatedAt: '2026-01-01T00:00:00.000Z',
              },
              courseTitle: 'MVP Onboarding Course',
              questionCount: 5,
              attemptsUsed: 0,
              bestPercentage: null,
              completed: false,
            },
          ],
        },
      },
    });

    const html = renderToStaticMarkup(<MemoryRouter><LearnerAssessmentsPage /></MemoryRouter>);

    expect(html).toContain('MVP Quiz');
    expect(html).toContain('href="/learn/assessments/assessment-1"');
    expect(html).toContain('70');
  });

  it('renders checklists loading state without crashing', () => {
    useLoadingState();

    const html = renderToStaticMarkup(<MemoryRouter><LearnerChecklistsPage /></MemoryRouter>);

    expect(html).toContain('role="status"');
  });

  it('renders checklists happy path without crashing', () => {
    // useState call order in LearnerChecklistsPage: 1 openInstanceId, then useAsyncData's
    // internal loadState is call 2.
    useStateAtCalls({
      2: {
      status: 'loaded',
      data: {
      instances: [
        {
          id: 'instance-1',
          organizationId: 'org-1',
          checklistId: 'checklist-1',
          userId: 'user-1',
          assignedBy: null,
          status: 'in_progress',
          totalScore: 25,
          maxScore: 30,
          percentage: 83,
          passed: true,
          dueAt: null,
          submittedAt: null,
          completedAt: '2026-01-01T00:00:00.000Z',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
          checklist: {
            id: 'checklist-1',
            organizationId: 'org-1',
            title: 'Приёмка нового стажёра',
            description: null,
            status: 'published',
            scoringMode: 'sum_points',
            passThreshold: 80,
            scaleLevels: null,
            requiresReview: false,
            createdBy: null,
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
            items: [],
          },
          results: [],
        },
      ],
      },
      },
    });

    const html = renderToStaticMarkup(<MemoryRouter><LearnerChecklistsPage /></MemoryRouter>);

    expect(html).toContain('Приёмка нового стажёра');
    expect(html).toContain('Все мои листы');
    expect(html).toContain('По назначению');
    // PR 450: the unfinished attempt is in «Assigned»; «Completed» is empty
    expect(html).toContain('Назначенные (1)');
    expect(html).toContain('Завершённые (0)');
  });

  it('PR 328: shows the plain empty state and no list heading when nothing is available', () => {
    useStateAtCalls({ 2: { status: 'loaded', data: { instances: [] } } });

    const html = renderToStaticMarkup(<MemoryRouter><LearnerChecklistsPage /></MemoryRouter>);

    expect(html).toContain('Вам пока не доступно ни одного чек-листа.');
    expect(html).not.toContain('Все мои листы');
  });

  it('renders the checklist taking view (scale scoring, photo slot) without crashing', () => {
    const loaded = {
      status: 'loaded' as const,
      data: {
      instances: [
        {
          id: 'instance-1',
          organizationId: 'org-1',
          checklistId: 'checklist-1',
          userId: 'user-1',
          assignedBy: null,
          status: 'in_progress',
          totalScore: 0,
          maxScore: 100,
          percentage: 0,
          passed: false,
          dueAt: null,
          submittedAt: null,
          completedAt: null,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
          checklist: {
            id: 'checklist-1',
            organizationId: 'org-1',
            title: 'Аттестация кассира',
            description: 'Проверка стандарта обслуживания',
            status: 'published',
            scoringMode: 'scale',
            passThreshold: 60,
            scaleLevels: [
              { level: 1, label: 'Очень плохо', points: 0 },
              { level: 5, label: 'Отлично', points: 100 },
            ],
            requiresReview: false,
            createdBy: null,
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
            items: [
              { id: 'item-1', checklistId: 'checklist-1', order: 0, text: 'Работа с кассой', points: 0, isRequired: true, photoRequired: true },
              { id: 'item-2', checklistId: 'checklist-1', order: 1, text: 'Соблюдение стандартов', points: 0, isRequired: true, photoRequired: false },
            ],
          },
          results: [
            { id: 'result-1', itemId: 'item-1', checked: false, scaleLevel: 5, points: 100, photoUrl: 'https://example.com/photo.jpg', photoFileName: null, comment: null, reviewStatus: 'pending', reviewComment: null, reviewedBy: null, reviewedAt: null },
          ],
        },
      ],
      },
    };
    // useState call order in LearnerChecklistsPage: 1 openInstanceId, 2 useAsyncData's internal loadState.
    useStateAtCalls({ 1: 'instance-1', 2: loaded });

    const html = renderToStaticMarkup(<MemoryRouter><LearnerChecklistsPage /></MemoryRouter>);

    expect(html).toContain('Аттестация кассира');
    expect(html).toContain('Отлично');
  });

  it('shows the photo attach prompt for a marked item and the mark-first hint for an unanswered one', () => {
    const loaded = {
      status: 'loaded' as const,
      data: {
      instances: [
        {
          id: 'instance-1',
          organizationId: 'org-1',
          checklistId: 'checklist-1',
          userId: 'user-1',
          assignedBy: null,
          status: 'in_progress',
          totalScore: 10,
          maxScore: 20,
          percentage: 50,
          passed: false,
          dueAt: null,
          submittedAt: null,
          completedAt: null,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
          checklist: {
            id: 'checklist-1',
            organizationId: 'org-1',
            title: 'Приёмка смены',
            description: null,
            status: 'published',
            scoringMode: 'sum_points',
            passThreshold: 60,
            scaleLevels: null,
            requiresReview: false,
            createdBy: null,
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
            items: [
              { id: 'item-1', checklistId: 'checklist-1', order: 0, text: 'Получил СИЗ', points: 10, isRequired: true, photoRequired: true },
              { id: 'item-2', checklistId: 'checklist-1', order: 1, text: 'Прошёл инструктаж', points: 10, isRequired: true, photoRequired: true },
            ],
          },
          results: [
            { id: 'result-1', itemId: 'item-1', checked: true, scaleLevel: null, points: 10, photoUrl: null, photoFileName: null, comment: null, reviewStatus: 'pending' as const, reviewComment: null, reviewedBy: null, reviewedAt: null },
          ],
        },
      ],
      },
    };
    useStateAtCalls({ 1: 'instance-1', 2: loaded });

    const html = renderToStaticMarkup(<MemoryRouter><LearnerChecklistsPage /></MemoryRouter>);

    expect(html).toContain('Фото обязательно');
    expect(html).toContain('Сначала отметьте пункт');
  });

  it('renders certificates loading state without crashing', () => {
    useLoadingState();

    const html = renderToStaticMarkup(<MemoryRouter><LearnerCertificatesPage /></MemoryRouter>);

    expect(html).toContain('role="status"');
  });

  it('renders certificates happy path without crashing', () => {
    // useState call order in LearnerCertificatesPage: the opened certificate window is call 1, useAsyncData's loadState is call 2
    // (the status and year live in the address).
    useStateAtCalls({
      2: {
        status: 'loaded',
        data: {
          certificates: [
            {
              id: 'cert-1',
              organizationId: 'org-1',
              courseId: 'course-1',
              userId: 'user-1',
              assessmentAttemptId: null,
              status: 'issued',
              issuedAt: '2026-01-01T00:00:00.000Z',
              revokedAt: null,
              createdAt: '2026-01-01T00:00:00.000Z',
              updatedAt: '2026-01-01T00:00:00.000Z',
              course: { id: 'course-1', title: 'Safety Course' },
            },
          ],
        },
      },
    });

    const html = renderToStaticMarkup(<MemoryRouter><LearnerCertificatesPage /></MemoryRouter>);

    expect(html).toContain('href="/learn/certificates/cert-1"');
    expect(html).toContain('Safety Course');
  });

  it('renders course detail loading state without crashing', () => {
    useLoadingState();

    const html = renderToStaticMarkup(<MemoryRouter><LearnerCourseDetailPage courseId="course-1" /></MemoryRouter>);

    expect(html).toContain('role="status"');
  });

  it('renders course detail happy path without crashing', () => {
    useFirstCallReadyState({
      status: 'loaded',
      data: {
      course: {
        id: 'course-1',
        organizationId: 'org-1',
        title: 'Workplace Safety',
        slug: 'workplace-safety',
        description: 'Safety course',
        status: 'published',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      lessons: [
        {
          id: 'lesson-1',
          organizationId: 'org-1',
          courseId: 'course-1',
          title: 'Introduction to Safety',
          slug: 'intro-safety',
          type: 'text',
          description: null,
          order: 1,
          status: 'published',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
        {
          id: 'lesson-2',
          organizationId: 'org-1',
          courseId: 'course-1',
          title: 'Fire Safety Basics',
          slug: 'fire-safety-basics',
          type: 'text',
          description: null,
          order: 2,
          status: 'published',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
        {
          id: 'lesson-3',
          organizationId: 'org-1',
          courseId: 'course-1',
          title: 'Assessment',
          slug: 'assessment',
          type: 'text',
          description: null,
          order: 3,
          status: 'published',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      completedLessonIds: new Set(['lesson-1']),
      dueAt: null,
      },
    });

    const html = renderToStaticMarkup(<MemoryRouter><LearnerCourseDetailPage courseId="course-1" /></MemoryRouter>);

    expect(html).toContain('Workplace Safety');
    expect(html).toContain('href="/learn/lessons/lesson-2"');
  });

  it('renders lessons loading state without crashing', () => {
    useLoadingState();

    const html = renderToStaticMarkup(<MemoryRouter><LearnerLessonsPage courseId="course-1" /></MemoryRouter>);

    expect(html).toContain('role="status"');
  });

  it('renders lessons happy path without crashing', () => {
    useFirstCallReadyState({
      status: 'loaded',
      data: {
        lessons: [
          {
            id: 'lesson-1',
            organizationId: 'org-1',
            courseId: 'course-1',
            title: 'Introduction to Safety',
            slug: 'intro-safety',
            description: null,
            order: 1,
            status: 'published',
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
        ],
        completedIds: new Set<string>(['lesson-1']),
      },
    });

    const html = renderToStaticMarkup(<MemoryRouter><LearnerLessonsPage courseId="course-1" /></MemoryRouter>);

    expect(html).toContain('Introduction to Safety');
  });

  it('renders lesson detail loading state without crashing', () => {
    useLoadingState();

    const html = renderToStaticMarkup(<MemoryRouter><LearnerLessonDetailPage lessonId="lesson-1" /></MemoryRouter>);

    expect(html).toContain('role="status"');
  });

  it('renders lesson detail happy path without crashing', () => {
    // useState call order in LearnerLessonDetailPage: 1 completionState, 2 useAsyncData's internal state.
    useStateAtCalls({ 2: {
      status: 'loaded',
      data: {
      lesson: {
        id: 'lesson-1',
        organizationId: 'org-1',
        courseId: 'course-1',
        title: 'Fire Safety Basics',
        slug: 'fire-safety-basics',
        description: 'Learn fire safety',
        order: 1,
        status: 'published',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      course: {
        id: 'course-1',
        organizationId: 'org-1',
        title: 'Workplace Safety',
        slug: 'workplace-safety',
        description: null,
        status: 'published',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        _count: { lessons: 1 },
      },
      allLessons: [
        {
          id: 'lesson-1',
          organizationId: 'org-1',
          courseId: 'course-1',
          title: 'Fire Safety Basics',
          slug: 'fire-safety-basics',
          description: 'Learn fire safety',
          order: 1,
          status: 'published',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      materials: [],
      completedIds: new Set(),
      },
    } });

    const html = renderToStaticMarkup(<MemoryRouter><LearnerLessonDetailPage lessonId="lesson-1" /></MemoryRouter>);

    expect(html).toContain('Fire Safety Basics');
  });

  it('renders assessment detail loading state without crashing', () => {
    useLoadingState();

    const html = renderToStaticMarkup(<MemoryRouter><LearnerAssessmentDetailPage assessmentId="assessment-1" /></MemoryRouter>);

    expect(html).toContain('role="status"');
  });

  it('renders assessment detail happy path without crashing', () => {
    // useAsyncData's internal loadState useState is the only (and first) useState call here.
    useFirstCallReadyState({
      status: 'loaded',
      data: {
        assessment: {
          id: 'assessment-1',
          organizationId: 'org-1',
          courseId: 'course-1',
          lessonId: null,
          title: 'Safety Knowledge Test',
          slug: 'safety-knowledge-test',
          description: null,
          status: 'published',
          passingScore: 70,
          maxAttempts: 3,
          availableAfterCourseCompletion: false,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
          course: { id: 'course-1', title: 'Workplace Safety' },
        },
        questionCount: 5,
        attempts: [
          {
            id: 'attempt-1', organizationId: 'org-1', assessmentId: 'assessment-1', userId: 'user-1', status: 'completed', score: 8, maxScore: 10, percentage: 80, passed: true, startedAt: '2026-01-02T00:00:00.000Z', completedAt: '2026-01-02T00:10:00.000Z', createdAt: '2026-01-02T00:00:00.000Z', updatedAt: '2026-01-02T00:10:00.000Z',
          },
          {
            id: 'attempt-2', organizationId: 'org-1', assessmentId: 'assessment-1', userId: 'user-1', status: 'completed', score: 5, maxScore: 10, percentage: 50, passed: false, startedAt: '2026-01-01T00:00:00.000Z', completedAt: '2026-01-01T00:10:00.000Z', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:10:00.000Z',
          },
        ],
      },
    });

    const html = renderToStaticMarkup(<MemoryRouter><LearnerAssessmentDetailPage assessmentId="assessment-1" /></MemoryRouter>);

    expect(html).toContain('Safety Knowledge Test');
    expect(html).toContain('70');
    expect(html).toContain('8 / 10 (80%)');
  });

  it('renders assessment taking loading state without crashing', () => {
    useLoadingState();

    const html = renderToStaticMarkup(<MemoryRouter><LearnerAssessmentTakingPage assessmentId="assessment-1" /></MemoryRouter>);

    expect(html).toContain('role="status"');
  });

  it('renders assessment taking happy path without crashing', () => {
    const loadedAssessment = {
      status: 'loaded',
      data: {
        assessment: {
          id: 'assessment-1',
          organizationId: 'org-1',
          courseId: 'course-1',
          lessonId: null,
          title: 'Safety Knowledge Test',
          slug: 'safety-knowledge-test',
          description: null,
          status: 'published',
          passingScore: 70,
          maxAttempts: 3,
          availableAfterCourseCompletion: false,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
        questions: [
          {
            id: 'q-1',
            type: 'single_choice',
            title: 'What is the primary safety rule?',
            text: null,
            points: 1,
            order: 1,
            options: [
              { id: 'opt-1', questionId: 'q-1', text: 'Always wear PPE', imageUrl: null, order: 1 },
              { id: 'opt-2', questionId: 'q-1', text: 'Run when in doubt', imageUrl: null, order: 2 },
            ],
          },
        ],
      },
    };

    useStateAtCalls({
      9: 900, // secondsLeft
      16: loadedAssessment, // useAsyncData loadState
    });

    const html = renderToStaticMarkup(<MemoryRouter><LearnerAssessmentTakingPage assessmentId="assessment-1" /></MemoryRouter>);

    expect(html).toContain('Safety Knowledge Test');
    expect(html).toContain('What is the primary safety rule?');
    expect(html).toContain('15:00'); // formatTime(900)
  });

  it('renders assessment review loading state without crashing', () => {
    reactMocks.useState.mockImplementation((initialState: unknown) => [
      typeof initialState === 'function' ? (initialState as () => unknown)() : initialState,
      vi.fn(),
    ]);

    const html = renderToStaticMarkup(<MemoryRouter><LearnerAssessmentReviewPage attemptId="attempt-2" /></MemoryRouter>);

    expect(html).toContain('role="status"');
  });

  it('renders assessment review happy path without crashing', () => {
    const loadedResult = {
      status: 'loaded',
      data: {
        result: {
          id: 'attempt-2',
          organizationId: 'org-1',
          assessmentId: 'assessment-1',
          userId: 'user-1',
          status: 'completed',
          score: 5,
          maxScore: 10,
          percentage: 50,
          passed: false,
          startedAt: '2026-01-01T00:00:00.000Z',
          completedAt: '2026-01-01T00:10:00.000Z',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:10:00.000Z',
          assessment: { id: 'assessment-1', title: 'Safety Knowledge Test', slug: 'safety-knowledge-test', passingScore: 70, passMessage: null, failMessage: null },
          user: { id: 'user-1', email: 'learner@example.com', firstName: 'Ann', lastName: 'Smith' },
          answers: [
            {
              id: 'answer-1', questionId: 'q-1', selectedOptionId: 'opt-2', selectedOptionIds: null, isCorrect: false, score: 0,
              question: { id: 'q-1', title: 'What is the primary safety rule?', type: 'single_choice', points: 1, order: 1 },
              selectedOption: { id: 'opt-2', text: 'Run when in doubt', imageUrl: null },
            },
          ],
        },
      },
    };

    reactMocks.useState.mockImplementation((initialState: unknown) => {
      const resolvedInitial = typeof initialState === 'function' ? (initialState as () => unknown)() : initialState;
      const isLoading = typeof resolvedInitial === 'object' && resolvedInitial !== null && 'status' in resolvedInitial && (resolvedInitial as { status: string }).status === 'loading';
      return [isLoading ? loadedResult : resolvedInitial, vi.fn()];
    });

    const html = renderToStaticMarkup(<MemoryRouter><LearnerAssessmentReviewPage attemptId="attempt-2" /></MemoryRouter>);

    expect(html).toContain('Safety Knowledge Test');
    expect(html).toContain('What is the primary safety rule?');
    expect(html).toContain('Run when in doubt');
  });

  it('renders certificate detail loading state without crashing', () => {
    useLoadingState();

    const html = renderToStaticMarkup(<MemoryRouter><LearnerCertificateDetailPage certificateId="cert-1" /></MemoryRouter>);

    expect(html).toContain('role="status"');
  });

  it('renders certificate detail happy path without crashing', () => {
    // useState call order in LearnerCertificateDetailPage: 1) useAsyncData's internal state.
    useStateAtCalls({
      1: {
        status: 'loaded',
        data: {
          id: 'cert-1',
          organizationId: 'org-1',
          courseId: 'course-1',
          userId: 'user-1',
          assessmentAttemptId: null,
          status: 'issued',
          issuedAt: '2026-01-01T00:00:00.000Z',
          revokedAt: null,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
          course: { id: 'course-1', title: 'Workplace Safety' },
        },
      },
    });

    const html = renderToStaticMarkup(<MemoryRouter><LearnerCertificateDetailPage certificateId="cert-1" /></MemoryRouter>);

    expect(html).toContain('Workplace Safety');
  });

  it('renders progress loading state without crashing', () => {
    useLoadingState();

    const html = renderToStaticMarkup(<MemoryRouter><LearnerProgressPage /></MemoryRouter>);

    expect(html).toContain('role="status"');
  });

  it('renders progress happy path without crashing', () => {
    // useState call order in LearnerProgressPage: 1 period, then useAsyncData's internal loadState.
    useStateAtCalls({
      2: {
      status: 'loaded',
      data: {
        period: 30,
        overallProgressPercent: 72,
        lessonsCompletedCount: 5,
        activeDaysCount: 3,
        avgAssessmentScore: 84,
        courses: [
          {
            courseId: 'course-1',
            title: 'Workplace Safety',
            completedLessons: 7,
            totalLessons: 10,
            percentage: 70,
            status: 'in_progress',
            latestAssessmentScore: 84,
          },
        ],
        weeklyGoal: { completed: 2, target: 3 },
        streak: [
          { dayOfWeek: 0, date: '2026-01-05', active: true },
          { dayOfWeek: 1, date: '2026-01-06', active: false },
          { dayOfWeek: 2, date: '2026-01-07', active: false },
          { dayOfWeek: 3, date: '2026-01-08', active: false },
          { dayOfWeek: 4, date: '2026-01-09', active: false },
          { dayOfWeek: 5, date: '2026-01-10', active: false },
          { dayOfWeek: 6, date: '2026-01-11', active: false },
        ],
        recentActivity: [
          { type: 'lesson_completed', courseId: 'course-1', courseTitle: 'Workplace Safety', date: '2026-01-02T00:00:00.000Z' },
        ],
      },
      },
    });

    const html = renderToStaticMarkup(<MemoryRouter><LearnerProgressPage /></MemoryRouter>);

    expect(html).toContain('Workplace Safety');
  });
});

describe('findResultForItem', () => {
  const results = [
    { id: 'result-1', itemId: 'item-1', checked: true, scaleLevel: null, points: 10, photoUrl: null, photoFileName: null, comment: null, reviewStatus: 'pending' as const, reviewComment: null, reviewedBy: null, reviewedAt: null },
  ];

  it('finds the result matching the given item id', () => {
    expect(findResultForItem(results, 'item-1')).toEqual(results[0]);
  });

  it('returns undefined when no result matches', () => {
    expect(findResultForItem(results, 'item-missing')).toBeUndefined();
  });
});
