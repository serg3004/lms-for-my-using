import '../i18n/index.js';

import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

const reactMocks = vi.hoisted(() => ({
  useEffect: vi.fn(),
  useState: vi.fn(),
}));

const sessionMocks = vi.hoisted(() => ({
  currentUser: {
    id: 'user-1', organizationId: 'org-1', email: 'admin@demo.com', firstName: 'Admin', lastName: 'User',
    middleName: null, position: null, shift: null, phone: null, status: 'active', locale: 'en', timezone: 'UTC', roles: ['admin'],
  },
}));

vi.mock('../shared/session.js', () => ({
  useSession: () => ({ currentUser: sessionMocks.currentUser, status: 'authenticated', refreshUser: vi.fn() }),
  useOptionalSession: () => ({ currentUser: sessionMocks.currentUser, status: 'authenticated', refreshUser: vi.fn() }),
}));

vi.mock('react', async () => {
  const actual = await vi.importActual<typeof import('react')>('react');

  return {
    ...actual,
    useEffect: reactMocks.useEffect,
    useState: reactMocks.useState,
  };
});

import { AdminAssessmentBuilderPage } from './AdminAssessmentBuilderPage';
import { AdminAssignmentCompletionPage } from './AdminAssignmentCompletionPage';
import { AdminAuditLogPage } from './AdminAuditLogPage';
import { AdminWhatsNewPage } from './AdminWhatsNewPage';
import {
  AdminChecklistsPage,
  applyItemPatch,
  applyScaleLevelPatch,
  appendScaleLevel,
  buildChecklistSettingsPayload,
  canAssignChecklist,
  computePreviewResult,
  filterAssignableUsers,
  filterChecklists,
  formatUserName,
  removeItemById,
  removeScaleLevelAt,
  resolveUserName,
} from './AdminChecklistsPage';
import { AdminChecklistSessionsPage } from './AdminChecklistSessionsPage';
import { AdminCourseBuilderPage } from './AdminCourseBuilderPage';
import { AdminCoursesPage } from './AdminCoursesPage';
import { AdminDashboardPage } from './AdminDashboardPage';
import { AdminDepartmentsPage } from './AdminDepartmentsPage';
import { AdminGroupsPage } from './AdminGroupsPage';
import { AdminLessonsPage } from './AdminLessonsPage';
import { AdminMaterialsPage } from './AdminMaterialsPage';
import { AdminPositionCoursesPage } from './AdminPositionCoursesPage';
import { AdminPositionsPage } from './AdminPositionsPage';
import { AdminResultsCertificatesPage } from './AdminResultsCertificatesPage';
import { AdminRolesPage } from './AdminRolesPage';
import { AdminThemeSettingsPage } from './AdminThemeSettingsPage';
import { AdminUsersPage } from './AdminUsersPage';

function useLoadingState() {
  reactMocks.useState.mockImplementation((initialState: unknown) => [
    typeof initialState === 'function' ? (initialState as () => unknown)() : initialState,
    vi.fn(),
  ]);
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

const ts = '2026-01-01T00:00:00.000Z';

const currentUser = {
  id: 'user-1',
  organizationId: 'org-1',
  email: 'admin@demo.com',
  firstName: 'Admin',
  lastName: 'User',
  middleName: null as null,
  position: null as null,
  shift: null as null,
  phone: null as null,
  status: 'active',
  locale: 'en',
  timezone: 'UTC',
  roles: ['admin'] as ['admin'],
};

const course = { id: 'course-1', organizationId: 'org-1', title: 'Workplace Safety', slug: 'workplace-safety', description: null as null, status: 'published' };
const lesson = { id: 'lesson-1', title: 'Fire Safety Basics', slug: 'fire-safety-basics', description: null as null, type: 'text' as const, order: 1, status: 'published' };

describe('admin page smoke rendering', () => {
  it('renders courses loading and loaded table states', () => {
    useLoadingState();
    expect(renderToStaticMarkup(<MemoryRouter><AdminCoursesPage /></MemoryRouter>)).toContain('role="status"');

    // useState call order in AdminCoursesPage: 12 form/dialog states, the 2 of useLibraryFolders (PR 581),
    // then the instructor dialog states and useAsyncData's internal state as call #17.
    useStateAtCalls({
      17: {
        status: 'loaded',
        data: {
          currentUser, total: 1, pageSize: 20,
          courses: [{ ...course, createdAt: ts, updatedAt: ts, _count: { lessons: 2 } }],
        },
      },
    });
    expect(renderToStaticMarkup(<MemoryRouter><AdminCoursesPage /></MemoryRouter>)).toContain('Workplace Safety');
  });

  it('renders groups loading and populated states', () => {
    useLoadingState();
    expect(renderToStaticMarkup(<AdminGroupsPage />)).toContain('role="status"');

    // useState call order in AdminGroupsPage: 23 form/dialog states (21 declared directly,
    // plus the memberSearch/managerSearch useUserSearch() internal states), then
    // useAsyncData's internal state as call #24 (stage 27.8 added two rule-form states).
    useStateAtCalls({
      24: {
        status: 'loaded',
        data: {
          organizationId: 'org-1',
          employeeCount: 1,
          groups: [{
            id: 'group-1',
            organizationId: 'org-1',
            name: 'Safety',
            slug: 'safety',
            description: null,
            location: 'Almaty',
            status: 'active',
            isDynamic: false,
            rule: null,
            _count: { members: 3 },
            managers: [{ manager: { id: 'user-1', firstName: 'Admin', lastName: 'User' } }],
          }],
        },
      },
    });
    expect(renderToStaticMarkup(<AdminGroupsPage />)).toContain('Safety');
  });

  it('renders departments loading and populated states', () => {
    useLoadingState();
    expect(renderToStaticMarkup(<AdminDepartmentsPage />)).toContain('role="status"');

    // useState call order in AdminDepartmentsPage: 20 form/dialog states (18 declared directly,
    // plus the search/moveSearch useDepartmentSearch() internal states) and 3 tree-toolbar states
    // (PR 314: useOrgStructureCounts()'s counts + version, expandingAll), then 13 manager-section
    // states (PR 273: managers, managersState, ancestorNamesById, directMode, functionalMode,
    // modeState, managerActionState, directAddUserId, directAddIsPrimary, directSearch's internal
    // state, functionalAddUserId, functionalAddIsPrimary, functionalSearch's internal state),
    // then useAsyncData's internal state as call #37. Roots/types themselves are read straight
    // from loadState.data, not seeded into a separate reducer via an effect, so this page renders
    // loaded data on the very first pass even though this test file mocks useEffect to a no-op.
    useStateAtCalls({
      37: {
        status: 'loaded',
        data: {
          organizationId: 'org-1',
          roots: [{
            id: 'dept-1',
            organizationId: 'org-1',
            parentId: null,
            departmentTypeId: null,
            name: 'Engineering',
            code: null,
            description: null,
            sortOrder: 0,
            status: 'active',
            directManagerMode: 'LOCAL',
            functionalManagerMode: 'LOCAL',
            archivedAt: null,
            createdAt: ts,
            updatedAt: ts,
            _count: { children: 0 },
          }],
          types: [],
        },
      },
    });
    expect(renderToStaticMarkup(<AdminDepartmentsPage />)).toContain('Engineering');
  });

  it('renders positions loading and populated states', () => {
    useLoadingState();
    expect(renderToStaticMarkup(<AdminPositionsPage />)).toContain('role="status"');

    // useState call order in AdminPositionsPage: 11 form/dialog states (page, search, status,
    // showCreate, createForm, createErrors, createState, editPosition, editForm, editErrors,
    // editState), then useAsyncData's internal state as call #12.
    useStateAtCalls({
      12: {
        status: 'loaded',
        data: {
          items: [{
            id: 'position-1',
            organizationId: 'org-1',
            code: 'eng-lead',
            title: 'Engineering Lead',
            description: null,
            status: 'active',
            archivedAt: null,
            createdAt: ts,
            updatedAt: ts,
          }],
          page: 1,
          pageSize: 20,
          total: 1,
        },
      },
    });
    expect(renderToStaticMarkup(<AdminPositionsPage />)).toContain('Engineering Lead');
  });

  it('renders position courses loading and populated states', () => {
    useLoadingState();
    expect(renderToStaticMarkup(<AdminPositionCoursesPage />)).toContain('role="status"');

    // useState call order in AdminPositionCoursesPage: 2 form/dialog states (createForm,
    // createState), then useAsyncData's internal state as call #3.
    useStateAtCalls({
      3: {
        status: 'loaded',
        data: {
          positionCourses: [{
            id: 'pc-1',
            organizationId: 'org-1',
            positionId: 'position-1',
            courseId: 'course-1',
            requirement: 'REQUIRED',
            dueDays: 30,
            status: 'active',
            archivedAt: null,
            createdAt: ts,
            updatedAt: ts,
          }],
          positions: [{
            id: 'position-1',
            organizationId: 'org-1',
            code: 'eng-lead',
            title: 'Engineering Lead',
            description: null,
            status: 'active',
            archivedAt: null,
            createdAt: ts,
            updatedAt: ts,
          }],
          courses: [{ ...course, createdAt: ts, updatedAt: ts }],
        },
      },
    });
    const html = renderToStaticMarkup(<AdminPositionCoursesPage />);
    expect(html).toContain('Engineering Lead');
    expect(html).toContain('Workplace Safety');
  });

  it('renders roles loading and populated states', () => {
    useLoadingState();
    expect(renderToStaticMarkup(<AdminRolesPage />)).toContain('role="status"');


    // useState call order in AdminRolesPage: selectedUserId, selectedRole, submitState, revoking,
    // revokeError, then useAsyncData's internal state (6th).
    useStateAtCalls({
      6: {
        status: 'loaded',
        data: {
          users: [{ id: 'user-1', organizationId: 'org-1', email: 'admin@demo.com', firstName: 'Admin', lastName: 'User', middleName: null, status: 'active' }],
          memberships: [{ id: 'membership-1', organizationId: 'org-1', userId: 'user-1', role: 'admin', assignedBy: null, createdAt: ts }],
        },
      },
    });
    expect(renderToStaticMarkup(<AdminRolesPage />)).toContain('admin@demo.com');
  });

  it('renders every theme settings group', () => {
    useLoadingState();
    const html = renderToStaticMarkup(<AdminThemeSettingsPage />);
    expect(html).toContain('Отступы страницы');
    expect(html).toContain('Готовые схемы');
    expect(html).toContain('Стартовые страницы');
    expect(html).toContain('href="/admin/appearance"');
    expect(html).not.toContain('/admin/theme-settings');
  });
  it('renders dashboard loading state without crashing', () => {
    useLoadingState();

    const html = renderToStaticMarkup(<AdminDashboardPage />);

    expect(html).toContain('admin-state');
  });

  it('renders dashboard authenticated state without crashing', () => {
    useFirstCallReadyState({
      status: 'loaded',
      data: {
        user: currentUser,
        stats: {
          usersTotal: 4,
          coursesTotal: 2,
          completionRate: 50,
          certificatesTotal: 1,
          pendingActivationCount: 1,
          systemAvailable: true,
          activity: [{ key: 'user-1', date: ts, message: 'New user added: Admin User' }],
        },
      },
    });

    const html = renderToStaticMarkup(<AdminDashboardPage />);

    expect(html).toContain('href="/admin/users"');
  });

  it('renders users loading state without crashing', () => {
    useLoadingState();

    const html = renderToStaticMarkup(<AdminUsersPage />);

    expect(html).toContain('role="status"');
  });

  it('renders users happy path without crashing', () => {
    // useState call order in useAdminUsers: 1) page, 2) filters, 3) useAsyncData's internal state.
    useStateAtCalls({
      3: {
        status: 'loaded',
        data: {
          currentUser,
          total: 1,
          pageSize: 20,
          users: [
            {
              id: 'user-1',
              organizationId: 'org-1',
              email: 'admin@demo.com',
              firstName: 'Admin',
              lastName: 'User',
              middleName: null,
              position: null,
              shift: null,
              phone: null,
              status: 'active',
              locale: 'en',
              timezone: 'UTC',
              lastLoginAt: null,
              createdAt: ts,
              updatedAt: ts,
              memberships: [{ role: 'admin' as const }],
            },
          ],
        },
      },
    });

    const html = renderToStaticMarkup(<AdminUsersPage />);

    expect(html).toContain('admin@demo.com');
  });

  it('renders course builder loading state without crashing', () => {
    useLoadingState();

    const html = renderToStaticMarkup(<MemoryRouter><AdminCourseBuilderPage /></MemoryRouter>);

    expect(html).toContain('role="status"');
  });

  it('renders course builder happy path without crashing', () => {
    // useState call order in AdminCourseBuilderPage: 13 form/dialog states (cover and lesson module included), then
    // useAsyncData's internal state as call #14.
    useStateAtCalls({
      14: {
        status: 'loaded',
        data: {
          currentUser,
          course: {
            id: 'course-1',
            organizationId: 'org-1',
            title: 'Workplace Safety',
            slug: 'workplace-safety',
            description: null,
            status: 'published',
            createdAt: ts,
            updatedAt: ts,
            _count: { lessons: 3 },
          },
          lessons: [],
        },
      },
    });

    const html = renderToStaticMarkup(<MemoryRouter><AdminCourseBuilderPage /></MemoryRouter>);

    expect(html).toContain('Workplace Safety');
  });

  it('renders lessons page loading state without crashing', () => {
    useLoadingState();

    const html = renderToStaticMarkup(<MemoryRouter><AdminLessonsPage /></MemoryRouter>);

    expect(html).toContain('role="status"');
  });

  it('renders lessons page happy path without crashing', () => {
    // useState call order in AdminLessonsPage: 18 form/dialog states, then
    // useAsyncData's internal state as call #19.
    useStateAtCalls({
      19: {
        status: 'loaded',
        data: {
          courses: [course],
          lessons: [{ ...lesson, course: { title: course.title } }],
        },
      },
    });

    const html = renderToStaticMarkup(<MemoryRouter><AdminLessonsPage /></MemoryRouter>);

    expect(html).toContain('Fire Safety Basics');
  });

  it('renders materials page loading state without crashing', () => {
    useLoadingState();

    const html = renderToStaticMarkup(<AdminMaterialsPage />);

    expect(html).toContain('role="status"');
  });

  it('renders materials page happy path without crashing', () => {
    // useState call order in AdminMaterialsPage: 25 form/dialog states, then
    // useAsyncData's internal loadState useState is call 26.
    useStateAtCalls({
      26: {
        status: 'loaded',
        data: {
          courses: [course],
          lessons: [lesson],
          materials: [
            {
              id: 'material-1',
              title: 'Safety Handbook',
              slug: 'safety-handbook',
              description: null,
              kind: 'link' as const,
              fileName: null,
              fileUrl: 'https://example.com/handbook.pdf',
              mimeType: null,
              sizeBytes: null,
              status: 'active',
            },
          ],
        },
      },
    });

    const html = renderToStaticMarkup(<AdminMaterialsPage />);

    expect(html).toContain('Safety Handbook');
  });

  it('renders assessment builder loading state without crashing', () => {
    useLoadingState();

    const html = renderToStaticMarkup(<MemoryRouter><AdminAssessmentBuilderPage /></MemoryRouter>);

    expect(html).toContain('role="status"');
  });

  it('renders assessment builder happy path without crashing', () => {
    useStateAtCalls({
      1: { status: 'loaded', courses: [course], lessons: [lesson] },
      7: {
        key: '/assessments/library?page=1&sort=createdAt&direction=desc&folderId=root:0',
        data: { page: 1, pageSize: 25, total: 2, items: [
          { id: 'assessment-1', title: 'Safety Knowledge Test', status: 'published', questionsCount: 3 },
          { id: 'assessment-2', title: 'Draft Quiz', status: 'draft', questionsCount: 0 },
        ] },
      },
    });

    const html = renderToStaticMarkup(<MemoryRouter><AdminAssessmentBuilderPage /></MemoryRouter>);

    expect(html).toContain('Safety Knowledge Test');
    expect(html).toContain('Draft Quiz');
    expect(html).toContain('disabled=""');
  });

  it('renders checklists loading state without crashing', () => {
    useLoadingState();

    const html = renderToStaticMarkup(<MemoryRouter><AdminChecklistsPage /></MemoryRouter>);

    expect(html).toContain('role="status"');
  });

  it('renders checklists happy path without crashing', () => {
    // useState call order in AdminChecklistsPage: 1 search, 2 statusFilter, 3 selectedId,
    // 4 deleteTarget, 5 statusError, then useAsyncData's internal loadState is call 6 (templatesOpen follows it).
    useStateAtCalls({
      6: {
        status: 'loaded',
        data: {
          currentUser,
          checklists: [
            {
              id: 'checklist-1',
              organizationId: 'org-1',
              title: 'Приёмка нового стажёра',
              description: null,
              status: 'published',
              scoringMode: 'sum_points',
              passThreshold: 80,
              scaleLevels: null,
              requiresReview: false,
              createdBy: 'user-1',
              createdAt: ts,
              updatedAt: ts,
              items: [
                { id: 'item-1', checklistId: 'checklist-1', order: 0, text: 'Получил СИЗ', points: 10, isRequired: true, photoRequired: true },
              ],
            },
          ],
        },
      },
    });

    const html = renderToStaticMarkup(<MemoryRouter><AdminChecklistsPage /></MemoryRouter>);

    expect(html).toContain('Приёмка нового стажёра');
  });

  it('renders the checklist builder view (scale scoring, items, assignments) without crashing', () => {
    const loaded = {
      status: 'loaded' as const,
      data: {
        currentUser,
        checklists: [
          {
            id: 'checklist-1',
            organizationId: 'org-1',
            title: 'Аттестация кассира',
            description: 'Проверка стандарта обслуживания',
            status: 'draft',
            scoringMode: 'scale',
            passThreshold: 60,
            scaleLevels: [
              { level: 1, label: 'Очень плохо', points: 0 },
              { level: 2, label: 'Отлично', points: 100 },
            ],
            requiresReview: true,
            createdBy: 'user-1',
            createdAt: ts,
            updatedAt: ts,
            items: [
              { id: 'item-1', checklistId: 'checklist-1', order: 0, text: 'Работа с кассой', points: 0, isRequired: true, photoRequired: true },
            ],
          },
        ],
      },
    };
    // Call order in AdminChecklistsPage: 1 search, 2 statusFilter, 3 selectedId, 4 deleteTarget,
    // 5 statusError, 6 useAsyncData's internal loadState.
    useStateAtCalls({ 3: 'checklist-1', 6: loaded });

    const html = renderToStaticMarkup(<MemoryRouter><AdminChecklistsPage /></MemoryRouter>);

    expect(html).toContain('Аттестация кассира');
    expect(html).toContain('Работа с кассой');
    expect(html).toContain('Очень плохо');
  });

  it('renders results and certificates loading state without crashing', () => {
    useLoadingState();

    const html = renderToStaticMarkup(<AdminResultsCertificatesPage />);

    expect(html).toContain('role="status"');
  });

  it('renders results and certificates happy path without crashing', () => {
    // Two analytics filter states precede the five certificate form states and the three of stage 27.10 (tab, dialog, notice).
    // The loaded report is useAsyncData's internal state, call #11.
    useStateAtCalls({
      11: {
        status: 'loaded',
        data: {
          courses: [{ id: 'course-1', organizationId: 'org-1', title: 'Workplace Safety' }],
          users: [{ id: 'user-1', email: 'learner@demo.com', name: 'Learner User' }],
          assessments: [{ id: 'assessment-1', courseId: 'course-1', title: 'Safety Test', passingScore: 70, status: 'published' }],
          progressItems: [],
          certificates: [
            {
              id: 'cert-1',
              courseId: 'course-1',
              userId: 'user-1',
              issuedAt: ts,
              status: 'issued',
            },
          ],
          overdueAssignments: [],
          reportsCounts: {
            progressTotal: 0,
            progressCompletedTotal: 0,
            progressAvgScore: null,
            certificatesIssuedTotal: 1,
            overdueTotal: 0,
          },
          // A failed latest attempt puts the learner into the «Needs help» list of the overview tab.
          allResults: [
            {
              id: 'result-1',
              assessmentId: 'assessment-1',
              userId: 'user-1',
              score: 2,
              maxScore: 5,
              percentage: 40,
              passed: false,
              completedAt: ts,
            },
          ],
          openAssignments: [],
          selectedAssessmentId: 'assessment-1',
        },
      },
    });

    const html = renderToStaticMarkup(<AdminResultsCertificatesPage />);

    expect(html).toContain('Learner User');
  });

  it('renders the what\'s new page: loading, empty and the entries in the interface language (Russian in tests)', () => {
    useLoadingState();
    expect(renderToStaticMarkup(<AdminWhatsNewPage />)).toContain('role="status"');

    // useState call order in AdminWhatsNewPage: useAsyncData's internal state is call 1.
    useStateAtCalls({ 1: { status: 'loaded', data: [] } });
    expect(renderToStaticMarkup(<AdminWhatsNewPage />)).toContain('Изменений пока нет.');

    useStateAtCalls({
      1: {
        status: 'loaded',
        data: [{ pr: '602', section: 'Added', title: 'Offline', texts: { ru: 'Русский текст', en: 'English text', kk: 'Қазақша', zh: '中文' } }],
      },
    });
    const html = renderToStaticMarkup(<AdminWhatsNewPage />);
    expect(html).toContain('PR 602');
    expect(html).toContain('Русский текст');
    expect(html).not.toContain('English text');

    useStateAtCalls({ 1: { status: 'error', message: 'Unable to load the list of changes.' } });
    expect(renderToStaticMarkup(<AdminWhatsNewPage />)).toContain('role="alert"');
  });

  it('renders audit log loading state without crashing', () => {
    useLoadingState();

    const html = renderToStaticMarkup(<AdminAuditLogPage />);

    expect(html).toContain('role="status"');
  });

  it('renders audit log happy path without crashing', () => {
    // useState call order in AdminAuditLogPage: 1 page, 2 actionFilter, 3 targetTypeFilter,
    // then useAsyncData's internal loadState is call 4.
    useStateAtCalls({
      4: {
        status: 'loaded',
        data: {
          entries: [
            {
              id: 'audit-1',
              organizationId: 'org-1',
              action: 'course.created',
              actorId: 'user-1',
              actor: { id: 'user-1', firstName: 'Admin', lastName: 'User', email: 'admin@demo.com' },
              targetType: 'course',
              targetId: 'course-1',
              summary: 'Created course',
              metadata: null,
              createdAt: ts,
            },
          ],
          total: 1,
          pageSize: 20,
          filterOptions: { actions: ['course.created'], targetTypes: ['course'] },
        },
      },
    });

    const html = renderToStaticMarkup(<AdminAuditLogPage />);

    expect(html).toContain('Created course');
  });

  it('renders assignment completion loading state without crashing', () => {
    useLoadingState();

    const html = renderToStaticMarkup(<MemoryRouter><AdminAssignmentCompletionPage /></MemoryRouter>);

    expect(html).toContain('role="status"');
  });

  it('renders assignment completion happy path without crashing', () => {
    // useState call order in AdminAssignmentCompletionPage: 11 form/dialog states (PR 277 added
    // departmentId/includeDescendants), the 2 of useLibraryFolders (PR 581), the 7 of stage 27.10 (filters, view, month,
    // due dialog, delete dialog, notice, busy), then useAsyncData's internal loadState useState is call 21.
    useStateAtCalls({
      21: {
        status: 'loaded',
        data: {
          courses: [{ id: 'course-1', organizationId: 'org-1', title: 'Workplace Safety', status: 'published' }],
          users: [
            {
              id: 'user-1',
              email: 'learner@demo.com',
              firstName: 'Learner',
              lastName: 'User',
              middleName: null,
              status: 'active',
            },
          ],
          groups: [],
          departments: [],
          assignments: [
            {
              id: 'assignment-1',
              courseId: 'course-1',
              userId: 'user-1',
              groupId: null,
              status: 'assigned',
              dueAt: null,
            },
          ],
          progressItems: [],
        },
      },
    });

    const html = renderToStaticMarkup(<MemoryRouter><AdminAssignmentCompletionPage /></MemoryRouter>);

    expect(html).toContain('Workplace Safety');
  });
});

describe('admin checklist sessions page smoke rendering', () => {
  it('renders checklist sessions loading state without crashing', () => {
    useLoadingState();

    const html = renderToStaticMarkup(<MemoryRouter><AdminChecklistSessionsPage /></MemoryRouter>);

    expect(html).toContain('role="status"');
  });

  it('renders checklist sessions happy path without crashing', () => {
    // useState call order in AdminChecklistSessionsPage (PR 325: filters/search/page now live in
    // the URL, not state): 1 observerOptions, 2 learnerOptions, 3 checklistOptions,
    // 4 departmentOptions, 5 wizardOpen, 6 wizardReloadPending (PR 307 -- defers the wizard's
    // post-create list reload until it actually closes), 7 settingsOpen (PR 305), 8 cancelTarget,
    // 9 editTarget (PR 302/333), 10 messageTarget, 11 deleteTarget (PR 333), 12 notice, 13 actionError,
    // PR 364 adds importMode after wizardOpen; useAsyncData's loadState is now call 15.
    // Later calls belong to the (open=false) ChecklistSessionWizard child and the closed dialogs.
    useStateAtCalls({
      15: {
        status: 'loaded',
        data: {
          total: 1,
          sessions: [
            {
              id: 'session-1',
              organizationId: 'org-1',
              instanceId: 'instance-1',
              observerId: 'observer-1',
              status: 'scheduled',
              version: 1,
              scheduledAt: ts,
              startedAt: null,
              pausedAt: null,
              locationCapturePolicy: 'off',
              timezone: 'UTC',
              overdue: false,
              createdAt: ts,
              updatedAt: ts,
              checklist: { id: 'checklist-1', title: 'Opening shift checklist' },
              learner: { id: 'learner-1', firstName: 'Leo', lastName: 'Learner', email: 'learner@demo.com' },
              observer: { id: 'observer-1', firstName: 'Olga', lastName: 'Observer', email: 'observer@demo.com' },
              result: { instanceStatus: 'assigned', percentage: 0, passed: false, scored: false },
            },
          ],
        },
      },
    });

    // PR 300 added a per-row "Report" link to /admin/checklists/sessions/:id, which needs a
    // router context to render (unlike every other assertion in this describe block).
    const html = renderToStaticMarkup(<MemoryRouter><AdminChecklistSessionsPage /></MemoryRouter>);

    expect(html).toContain('Opening shift checklist');
    expect(html).toContain('Leo Learner');
    expect(html).toContain('Olga Observer');
  });
});

describe('filterChecklists', () => {
  const checklists = [
    { id: '1', title: 'Приёмка стажёра', status: 'published' } as never,
    { id: '2', title: 'Аттестация кассира', status: 'draft' } as never,
  ];

  it('filters by status', () => {
    expect(filterChecklists(checklists, '', 'draft')).toEqual([checklists[1]]);
  });

  it('filters by case-insensitive title search', () => {
    expect(filterChecklists(checklists, 'кассира', 'all')).toEqual([checklists[1]]);
  });

  it('returns everything when there is no filter', () => {
    expect(filterChecklists(checklists, '', 'all')).toEqual(checklists);
  });
});

describe('formatUserName', () => {
  it('joins first and last name', () => {
    expect(formatUserName({ firstName: 'Aigerim', lastName: 'Kassirova', email: 'a@demo.com' })).toBe('Aigerim Kassirova');
  });

  it('falls back to email when there is no name', () => {
    expect(formatUserName({ firstName: '', lastName: null, email: 'a@demo.com' })).toBe('a@demo.com');
  });
});

describe('resolveUserName', () => {
  const users = [{ id: 'user-1', organizationId: 'org-1', email: 'a@demo.com', firstName: 'Aigerim', lastName: 'Kassirova', status: 'active' }];

  it('resolves a known user to their display name', () => {
    expect(resolveUserName(users, 'user-1')).toBe('Aigerim Kassirova');
  });

  it('falls back to the raw id for an unknown user', () => {
    expect(resolveUserName(users, 'user-missing')).toBe('user-missing');
  });
});

describe('filterAssignableUsers', () => {
  const users = [
    { id: 'user-1', organizationId: 'org-1', email: 'a@demo.com', firstName: 'Aigerim', lastName: 'Kassirova', status: 'active' },
    { id: 'user-2', organizationId: 'org-1', email: 'b@demo.com', firstName: 'Bekzat', lastName: 'Nurov', status: 'active' },
  ];
  const activeInstance = { id: 'i-1', organizationId: 'org-1', checklistId: 'c-1', userId: 'user-1', assignedBy: null, reviewerId: null, reviewAssignedAt: null, reviewAssignedBy: null, status: 'assigned' as const, totalScore: 0, maxScore: 0, percentage: 0, passed: false, dueAt: null, submittedAt: null, completedAt: null, createdAt: ts, updatedAt: ts, results: [] };

  it('excludes a user who already has an active assignment', () => {
    expect(filterAssignableUsers(users, [activeInstance])).toEqual([users[1]]);
  });

  it('re-includes a user whose previous assignment expired', () => {
    expect(filterAssignableUsers(users, [{ ...activeInstance, status: 'expired' }])).toEqual(users);
  });

  it('returns everyone when there are no assignments yet', () => {
    expect(filterAssignableUsers(users, [])).toEqual(users);
  });
});

describe('buildChecklistSettingsPayload', () => {
  it('sends allowEditByAll only for people allowed to change it (PR 362в)', () => {
    const form = { title: 'Т', description: '', scoringMode: 'sum_points' as const, passThreshold: 80, requiresReview: false, scaleLevels: [], defaultLocationCapturePolicy: '' as const, preSessionVisibility: 'structure_only' as const, allowFinishIncomplete: false, forbidGalleryPhotos: false, accessMode: 'assigned' as const, pinned: false };
    expect(buildChecklistSettingsPayload(form)).not.toHaveProperty('allowEditByAll');
    expect(buildChecklistSettingsPayload({ ...form, allowEditByAll: false })).toMatchObject({ allowEditByAll: false });
  });

  it('sends the PR 368 flags with their defaults and never a required feedback without the section', () => {
    const base = { title: 'Т', description: 'd', scoringMode: 'sum_points' as const, passThreshold: 80, requiresReview: false, scaleLevels: [], defaultLocationCapturePolicy: '' as const, preSessionVisibility: 'structure_only' as const, allowFinishIncomplete: false, forbidGalleryPhotos: false, accessMode: 'assigned' as const, pinned: false };
    expect(buildChecklistSettingsPayload(base)).toMatchObject({ feedbackEnabled: true, feedbackRequired: false, allowSkipAll: false, showNumbering: true });
    expect(buildChecklistSettingsPayload({ ...base, showNumbering: false })).toMatchObject({ showNumbering: false });
    expect(buildChecklistSettingsPayload({ ...base, feedbackEnabled: false, feedbackRequired: true, allowSkipAll: true })).toMatchObject({ feedbackEnabled: false, feedbackRequired: false, allowSkipAll: true });
  });

  it('nulls out an empty description', () => {
    const payload = buildChecklistSettingsPayload({ title: 'Т', description: '', scoringMode: 'sum_points', passThreshold: 80, requiresReview: false, scaleLevels: [], defaultLocationCapturePolicy: '', preSessionVisibility: 'structure_only', allowFinishIncomplete: false, forbidGalleryPhotos: false, accessMode: 'assigned', pinned: false });
    expect(payload.description).toBeNull();
  });

  it('drops scale levels when the scoring mode is not scale', () => {
    const payload = buildChecklistSettingsPayload({ title: 'Т', description: 'd', scoringMode: 'all_required', passThreshold: 80, requiresReview: false, scaleLevels: [{ level: 1, label: 'x', points: 1 }], defaultLocationCapturePolicy: '', preSessionVisibility: 'structure_only', allowFinishIncomplete: false, forbidGalleryPhotos: false, accessMode: 'assigned', pinned: false });
    expect(payload.scaleLevels).toBeNull();
  });

  it('keeps scale levels when the scoring mode is scale', () => {
    const levels = [{ level: 1, label: 'x', points: 1 }];
    const payload = buildChecklistSettingsPayload({ title: 'Т', description: 'd', scoringMode: 'scale', passThreshold: 80, requiresReview: false, scaleLevels: levels, defaultLocationCapturePolicy: '', preSessionVisibility: 'structure_only', allowFinishIncomplete: false, forbidGalleryPhotos: false, accessMode: 'assigned', pinned: false });
    expect(payload.scaleLevels).toEqual(levels);
  });

  it('nulls out an empty defaultLocationCapturePolicy but keeps a real one', () => {
    const empty = buildChecklistSettingsPayload({ title: 'Т', description: 'd', scoringMode: 'sum_points', passThreshold: 80, requiresReview: false, scaleLevels: [], defaultLocationCapturePolicy: '', preSessionVisibility: 'full', allowFinishIncomplete: false, forbidGalleryPhotos: false, accessMode: 'assigned', pinned: false });
    expect(empty.defaultLocationCapturePolicy).toBeNull();
    const set = buildChecklistSettingsPayload({ title: 'Т', description: 'd', scoringMode: 'sum_points', passThreshold: 80, requiresReview: false, scaleLevels: [], defaultLocationCapturePolicy: 'required', preSessionVisibility: 'none', allowFinishIncomplete: false, forbidGalleryPhotos: false, accessMode: 'assigned', pinned: false });
    expect(set.defaultLocationCapturePolicy).toBe('required');
    expect(set.preSessionVisibility).toBe('none');
  });

  it('PR 330: passes the strictness settings through to the update payload', () => {
    const payload = buildChecklistSettingsPayload({ title: 'Т', description: 'd', scoringMode: 'sum_points', passThreshold: 80, requiresReview: false, scaleLevels: [], defaultLocationCapturePolicy: '', preSessionVisibility: 'full', allowFinishIncomplete: true, forbidGalleryPhotos: true, accessMode: 'assigned', pinned: false });
    expect(payload.allowFinishIncomplete).toBe(true);
    expect(payload.forbidGalleryPhotos).toBe(true);
  });

  it('PR 353: passes the access mode through to the update payload', () => {
    const base = { title: 'Т', description: 'd', scoringMode: 'sum_points' as const, passThreshold: 80, requiresReview: false, scaleLevels: [], defaultLocationCapturePolicy: '' as const, preSessionVisibility: 'full' as const, allowFinishIncomplete: false, forbidGalleryPhotos: false };
    expect(buildChecklistSettingsPayload({ ...base, accessMode: 'free', pinned: false }).accessMode).toBe('free');
    expect(buildChecklistSettingsPayload({ ...base, accessMode: 'assigned', pinned: false }).accessMode).toBe('assigned');
  });

  it('PR 354: sends the pin only for a free checklist', () => {
    const base = { title: 'Т', description: 'd', scoringMode: 'sum_points' as const, passThreshold: 80, requiresReview: false, scaleLevels: [], defaultLocationCapturePolicy: '' as const, preSessionVisibility: 'full' as const, allowFinishIncomplete: false, forbidGalleryPhotos: false };
    expect(buildChecklistSettingsPayload({ ...base, accessMode: 'free', pinned: true }).pinned).toBe(true);
    expect(buildChecklistSettingsPayload({ ...base, accessMode: 'assigned', pinned: true }).pinned).toBe(false);
  });
});

describe('canAssignChecklist', () => {
  it('requires the checklist to be published', () => {
    expect(canAssignChecklist('draft', 'user-1')).toBe(false);
  });

  it('requires a selected user', () => {
    expect(canAssignChecklist('published', '')).toBe(false);
  });

  it('allows assignment once both conditions hold', () => {
    expect(canAssignChecklist('published', 'user-1')).toBe(true);
  });
});

describe('item and scale-level local-state helpers', () => {
  const items = [
    { id: 'item-1', checklistId: 'c-1', order: 0, text: 'A', points: 10, isRequired: true, photoRequired: false },
    { id: 'item-2', checklistId: 'c-1', order: 1, text: 'B', points: 20, isRequired: true, photoRequired: false },
  ];
  const levels = [
    { level: 1, label: 'Bad', points: 0 },
    { level: 2, label: 'Good', points: 100 },
  ];

  it('applyItemPatch merges a patch into the matching item only', () => {
    expect(applyItemPatch(items, 'item-1', { text: 'A updated' })).toEqual([{ ...items[0], text: 'A updated' }, items[1]]);
  });

  it('removeItemById drops only the matching item', () => {
    expect(removeItemById(items, 'item-1')).toEqual([items[1]]);
  });

  it('applyScaleLevelPatch merges a patch by index only', () => {
    expect(applyScaleLevelPatch(levels, 1, { label: 'Great' })).toEqual([levels[0], { ...levels[1], label: 'Great' }]);
  });

  it('appendScaleLevel adds a new blank level numbered after the last one', () => {
    expect(appendScaleLevel(levels)).toEqual([...levels, { level: 3, label: '', points: 0 }]);
  });

  it('removeScaleLevelAt drops only the level at that index', () => {
    expect(removeScaleLevelAt(levels, 0)).toEqual([levels[1]]);
  });
});

describe('computePreviewResult', () => {
  const items = [
    { id: 'item-1', checklistId: 'c-1', order: 0, text: 'Item 1', points: 10, isRequired: true, photoRequired: false },
    { id: 'item-2', checklistId: 'c-1', order: 1, text: 'Item 2', points: 20, isRequired: true, photoRequired: false },
  ];

  it('scores sum_points mode from checked items', () => {
    const result = computePreviewResult(items, 'sum_points', [], 80, { 'item-1': { checked: true }, 'item-2': { checked: false } });
    expect(result).toEqual({ totalScore: 10, maxScore: 30, percentage: 33, passed: false, allAnswered: false });
  });

  it('scores all_required mode as 1 point per checked item regardless of configured points', () => {
    const result = computePreviewResult(items, 'all_required', [], 100, { 'item-1': { checked: true }, 'item-2': { checked: true } });
    expect(result).toEqual({ totalScore: 2, maxScore: 2, percentage: 100, passed: true, allAnswered: true });
  });

  it('scores scale mode from the configured level points', () => {
    const scale = [{ level: 1, label: 'Bad', points: 0 }, { level: 5, label: 'Great', points: 100 }];
    const result = computePreviewResult(items, 'scale', scale, 50, { 'item-1': { scaleLevel: 5 }, 'item-2': { scaleLevel: 5 } });
    expect(result).toEqual({ totalScore: 200, maxScore: 200, percentage: 100, passed: true, allAnswered: true });
  });

  it('is not marked passed until every item has an answer', () => {
    const result = computePreviewResult(items, 'sum_points', [], 0, { 'item-1': { checked: true } });
    expect(result.allAnswered).toBe(false);
    expect(result.passed).toBe(false);
  });
});
