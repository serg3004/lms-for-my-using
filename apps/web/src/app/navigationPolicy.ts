import type { CurrentUser } from '../shared/api/types.js';
import { pageGiven, pageTaken } from '../shared/shell/rightPages.js';

export { getRootNavigationItems } from '../shared/rootNavigation.js';

export const protectedPathPrefixes = ['/learn', '/admin', '/manager', '/instructor', '/mentor', '/profile', '/w'] as const;

/** Pages the reference gives to the administrator only. */
const ADMINISTRATOR_ONLY = ['/admin/departments', '/admin/positions', '/admin/org-structure-tools', '/admin/user-fields', '/admin/users/import', '/admin/roles', '/admin/custom-roles', '/admin/password-policy', '/admin/security', '/admin/audit-log', '/admin/appearance', '/admin/ai', '/admin/escalation', '/admin/spaces', '/admin/assignment-rules', '/admin/competencies', '/admin/position-courses'];
/** Stages 28.2–28.7: the pages of «Главное», «Обучение», «Люди», «Аналитика» and «Рабочие места» for the instructor and the mentor. */
const STAFF_PAGES = ['/admin', '/admin/bi', '/admin/courses', '/admin/lessons', '/admin/certificates', '/admin/materials', '/admin/material-projects', '/admin/users', '/admin/assignments', '/admin/results', '/admin/reviews', '/admin/employee-card', '/admin/team', '/admin/badge', '/admin/workplaces', '/admin/notifications', '/admin/analytics', '/admin/reports', '/admin/geo-map', '/admin/whats-new'];
/** The instructor also works inside these: the builder of a course, a lesson, a project of materials, and the whole studio. */
const INSTRUCTOR_SECTIONS = ['/admin/courses', '/admin/lessons', '/admin/materials', '/admin/material-projects', '/admin/longreads', '/admin/assessments', '/admin/checklists'];
/** Owner decision 2026-12-30: of the studio a mentor has the checklists and the checks, not the longreads and the tests. */
const MENTOR_SECTIONS = ['/admin/checklists'];

const under = (pathname: string, page: string) => pathname === page || pathname.startsWith(`${page}/`);
/** Plan 28.17: the server gives the longread library and builder to their authors, so a manager's cabinet has only the analytics of them. */
const authorsOnly = (page: string) => under(page, '/admin/longreads') && !page.endsWith('/analytics');

function canOpenStaffPage(pathname: string, roles: CurrentUser['roles']) {
  if (roles.includes('admin')) return true;
  if (roles.includes('manager')) return !ADMINISTRATOR_ONLY.some((page) => under(pathname, page)) && (roles.includes('instructor') || !authorsOnly(pathname));
  if (roles.includes('instructor')) return STAFF_PAGES.includes(pathname) || INSTRUCTOR_SECTIONS.some((page) => under(pathname, page));
  return roles.includes('mentor') && (STAFF_PAGES.includes(pathname) || MENTOR_SECTIONS.some((page) => under(pathname, page)));
}

export function canAccessPath(pathname: string, user: Pick<CurrentUser, 'roles' | 'rights'>) {
  if (pageTaken(user, pathname)) return false;
  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    const page = pathname.replace(/\/+$/, '');
    return canOpenStaffPage(page, user.roles) || pageGiven(user, page);
  }
  if (pathname === '/manager' || pathname.startsWith('/manager/')) {
    return user.roles.includes('manager');
  }
  // PR 360б: the organization-wide session list is for the roles that schedule (the API enforces it too).
  if (pathname.startsWith('/instructor/checklists/sessions/all')) return user.roles.includes('instructor');
  if (/^\/instructor\/checklists\/sessions(?:\/[^/]+)?\/?$/.test(pathname)) return true;
  if (pathname === '/instructor' || pathname.startsWith('/instructor/')) {
    return user.roles.includes('instructor');
  }
  if (pathname === '/mentor' || pathname.startsWith('/mentor/')) {
    return user.roles.includes('mentor');
  }
  return true;
}
