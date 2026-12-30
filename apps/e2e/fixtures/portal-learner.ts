import type { Page, Route } from '@playwright/test';

/**
 * Stage 27.22: the learner's portal on a small stateful fake of the API.
 * One course with two lessons, a material of the course and two notices. Marking a lesson as done moves the progress,
 * and the finished course gets a certificate, as the real service does.
 */
export const courseId = '11111111-1111-4111-8111-111111111111';
const orgId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const userId = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
const now = '2026-05-01T10:00:00.000Z';

export const lessons = [
  { id: '22222222-2222-4222-8222-222222222221', title: 'Правила на складе' },
  { id: '22222222-2222-4222-8222-222222222222', title: 'Работа с погрузчиком' },
];

export const material = { id: '33333333-3333-4333-8333-333333333333', title: 'Положение об охране труда', url: 'https://example.invalid/policy' };

export type PortalFake = { completedLessons: () => number; certificates: () => number; markedAllRead: () => boolean };

export async function installPortalMocks(page: Page, locale: 'ru' | 'en' | 'kk' | 'zh' = 'ru'): Promise<PortalFake> {
  const done = new Set<string>();
  let certificates: Array<Record<string, unknown>> = [];
  let allRead = false;
  const notices = [
    { id: 'n1', type: 'assessment_passed', data: { assessmentTitle: 'Проверка знаний по охране труда', percentage: 90 }, link: null, readAt: null, createdAt: now },
    { id: 'n2', type: 'assessment_failed', data: { assessmentTitle: 'Проверка знаний по охране труда', percentage: 40 }, link: null, readAt: now, createdAt: '2026-04-20T10:00:00.000Z' },
  ];
  const course = () => ({ id: courseId, organizationId: orgId, title: 'Охрана труда на складе', slug: 'safety', description: 'Основные правила работы', category: null, durationMinutes: 30, status: 'published', createdAt: now, updatedAt: now });
  const lesson = (item: { id: string; title: string }, order: number) => ({ id: item.id, organizationId: orgId, courseId, title: item.title, slug: `l${order}`, description: 'Текст урока', type: 'text', order, status: 'published', createdAt: now, updatedAt: now });
  const paged = (items: unknown[]) => ({ items, total: items.length, page: 1, pageSize: 100 });

  await page.route('**/api/v1/**', async (route: Route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api/v1', '');
    const method = request.method();
    if (path === '/auth/me') return route.fulfill({ json: { id: userId, organizationId: orgId, firstName: 'Лена', lastName: 'Учеба', email: 'lena@example.invalid', roles: ['learner'], locale, timezone: 'UTC', status: 'active' } });
    if (path.endsWith('/theme')) return route.fulfill({ json: { themeSettings: {} } });
    if (/^\/(my-)?courses$/.test(path)) return route.fulfill({ json: paged([course()]) });
    if (path === `/courses/${courseId}`) return route.fulfill({ json: course() });
    if (path === `/courses/${courseId}/completion`) {
      return route.fulfill({ json: { courseId, userId, organizationId: orgId, totalLessons: 2, completedLessons: done.size, isCompleted: done.size === 2, percentage: done.size * 50 } });
    }
    if (path === `/courses/${courseId}/lessons`) return route.fulfill({ json: lessons.map(lesson) });
    if (path === `/courses/${courseId}/materials`) {
      return route.fulfill({ json: [{ id: material.id, organizationId: orgId, courseId, lessonId: null, title: material.title, slug: 'policy', description: null, kind: 'link', fileName: null, fileUrl: material.url, mimeType: null, sizeBytes: null, status: 'active', createdAt: now, updatedAt: now }] });
    }
    const lessonMatch = /^\/lessons\/([^/]+)$/.exec(path);
    if (lessonMatch) {
      const index = lessons.findIndex((item) => item.id === lessonMatch[1]);
      return index < 0 ? route.fulfill({ status: 404, json: { message: 'Not found' } }) : route.fulfill({ json: lesson(lessons[index]!, index + 1) });
    }
    if (path === '/progress' && method === 'POST') {
      const body = request.postDataJSON() as { lessonId: string };
      done.add(body.lessonId);
      if (done.size === lessons.length && certificates.length === 0) {
        certificates = [{ id: 'c0ffee00-0000-4000-8000-000000000001', organizationId: orgId, courseId, userId, assessmentAttemptId: null, status: 'issued', issuedAt: now, validUntil: null, revokedAt: null, createdAt: now, updatedAt: now, course: { id: courseId, title: 'Охрана труда на складе' } }];
      }
      return route.fulfill({ status: 201, json: { id: `p-${body.lessonId}`, organizationId: orgId, courseId, lessonId: body.lessonId, userId, status: 'completed', score: null, completedAt: now, createdAt: now, updatedAt: now } });
    }
    if (path === '/progress') {
      return route.fulfill({ json: paged([...done].map((lessonId) => ({ id: `p-${lessonId}`, organizationId: orgId, courseId, lessonId, userId, status: 'completed', score: null, completedAt: now, createdAt: now, updatedAt: now }))) });
    }
    if (path === '/certificates') return route.fulfill({ json: paged(certificates) });
    if (path === '/learner-dashboard') {
      return route.fulfill({ json: { coursesCount: 1, pendingAssignmentsCount: 0, availableAssessmentsCount: 0, certificatesCount: certificates.length, continueLearning: [], upcomingDeadlines: [], recentActivity: [] } });
    }
    if (path === '/notifications') return route.fulfill({ json: notices.map((item) => ({ ...item, readAt: allRead ? (item.readAt ?? now) : item.readAt })) });
    if (path === '/notifications/unread-count') return route.fulfill({ json: { count: allRead ? 0 : 1 } });
    if (path === '/notifications/read-all' && method === 'PATCH') { allRead = true; return route.fulfill({ json: { count: 1 } }); }
    if (path === '/assignments') return route.fulfill({ json: paged([]) });
    if (path === '/checklists/free' || path === '/assessments/standalone/mine' || path === '/longreads/standalone/mine') return route.fulfill({ json: [] });
    return route.fulfill({ json: paged([]) });
  });
  return { completedLessons: () => done.size, certificates: () => certificates.length, markedAllRead: () => allRead };
}
