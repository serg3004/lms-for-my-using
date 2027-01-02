import type { Page, Request, Route } from '@playwright/test';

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

type Reply = { status?: number; json: unknown };
type Certificate = Record<string, unknown>;

const course = () => ({ id: courseId, organizationId: orgId, title: 'Охрана труда на складе', slug: 'safety', description: 'Основные правила работы', category: null, durationMinutes: 30, status: 'published', createdAt: now, updatedAt: now });
const lesson = (item: { id: string; title: string }, order: number) => ({ id: item.id, organizationId: orgId, courseId, title: item.title, slug: `l${order}`, description: 'Текст урока', type: 'text', order, status: 'published', createdAt: now, updatedAt: now });
const paged = (items: unknown[]) => ({ items, total: items.length, page: 1, pageSize: 100 });
const progressRow = (lessonId: string) => ({ id: `p-${lessonId}`, organizationId: orgId, courseId, lessonId, userId, status: 'completed', score: null, completedAt: now, createdAt: now, updatedAt: now });

/** The course, its completion, lessons and material; nothing for another address. */
function courseReply(path: string, done: ReadonlySet<string>): Reply | undefined {
  if (/^\/(my-)?courses$/.test(path)) return { json: paged([course()]) };
  if (path === `/courses/${courseId}`) return { json: course() };
  if (path === `/courses/${courseId}/completion`) {
    return { json: { courseId, userId, organizationId: orgId, totalLessons: 2, completedLessons: done.size, isCompleted: done.size === 2, percentage: done.size * 50 } };
  }
  if (path === `/courses/${courseId}/lessons`) return { json: lessons.map(lesson) };
  if (path === `/courses/${courseId}/materials`) {
    return { json: [{ id: material.id, organizationId: orgId, courseId, lessonId: null, title: material.title, slug: 'policy', description: null, kind: 'link', fileName: null, fileUrl: material.url, mimeType: null, sizeBytes: null, status: 'active', createdAt: now, updatedAt: now }] };
  }
  const lessonMatch = /^\/lessons\/([^/]+)$/.exec(path);
  if (!lessonMatch) return undefined;
  const index = lessons.findIndex((item) => item.id === lessonMatch[1]);
  return index < 0 ? { status: 404, json: { message: 'Not found' } } : { json: lesson(lessons[index]!, index + 1) };
}

/** Marking a lesson as done and the list of the done ones; the finished course gets a certificate. */
function progressReply(request: Request, done: Set<string>, certificates: Certificate[]): Reply {
  if (request.method() !== 'POST') return { json: paged([...done].map(progressRow)) };
  const body = request.postDataJSON() as { lessonId: string };
  done.add(body.lessonId);
  if (done.size === lessons.length && certificates.length === 0) {
    certificates.push({ id: 'c0ffee00-0000-4000-8000-000000000001', organizationId: orgId, courseId, userId, assessmentAttemptId: null, status: 'issued', issuedAt: now, validUntil: null, revokedAt: null, createdAt: now, updatedAt: now, course: { id: courseId, title: 'Охрана труда на складе' } });
  }
  return { status: 201, json: progressRow(body.lessonId) };
}

const notices = [
  { id: 'n1', type: 'assessment_passed', data: { assessmentTitle: 'Проверка знаний по охране труда', percentage: 90 }, link: null, readAt: null, createdAt: now },
  { id: 'n2', type: 'assessment_failed', data: { assessmentTitle: 'Проверка знаний по охране труда', percentage: 40 }, link: null, readAt: now, createdAt: '2026-04-20T10:00:00.000Z' },
];

/** The two notices and marking them read; nothing for another address. */
function noticeReply(path: string, method: string, state: { allRead: boolean }): Reply | undefined {
  if (path === '/notifications') return { json: notices.map((item) => ({ ...item, readAt: state.allRead ? (item.readAt ?? now) : item.readAt })) };
  if (path === '/notifications/unread-count') return { json: { count: state.allRead ? 0 : 1 } };
  if (path !== '/notifications/read-all' || method !== 'PATCH') return undefined;
  state.allRead = true;
  return { json: { count: 1 } };
}

/** What the home page and the other sections ask for; an unknown address answers with an empty page. */
function otherReply(path: string, certificates: Certificate[]): Reply {
  if (path === '/certificates') return { json: paged(certificates) };
  if (path === '/learner-dashboard') {
    return { json: { coursesCount: 1, pendingAssignmentsCount: 0, availableAssessmentsCount: 0, certificatesCount: certificates.length, continueLearning: [], upcomingDeadlines: [], recentActivity: [] } };
  }
  if (path === '/assignments') return { json: paged([]) };
  if (path === '/checklists/free' || path === '/assessments/standalone/mine' || path === '/longreads/standalone/mine') return { json: [] };
  return { json: paged([]) };
}

export async function installPortalMocks(page: Page, locale: 'ru' | 'en' | 'kk' | 'zh' = 'ru'): Promise<PortalFake> {
  const done = new Set<string>();
  const certificates: Certificate[] = [];
  const state = { allRead: false };
  const me = { id: userId, organizationId: orgId, firstName: 'Лена', lastName: 'Учеба', email: 'lena@example.invalid', roles: ['learner'], locale, timezone: 'UTC', status: 'active' };

  await page.route('**/api/v1/**', async (route: Route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace('/api/v1', '');
    if (path === '/auth/me') return route.fulfill({ json: me });
    if (path.endsWith('/theme')) return route.fulfill({ json: { themeSettings: {} } });
    if (path === '/progress') return route.fulfill(progressReply(request, done, certificates));
    return route.fulfill(courseReply(path, done) ?? noticeReply(path, request.method(), state) ?? otherReply(path, certificates));
  });
  return { completedLessons: () => done.size, certificates: () => certificates.length, markedAllRead: () => state.allRead };
}
