import type { RightKey } from '@lms/shared/role-rights';

import type { RightsHolder } from '../rights.js';

/** Stage 28.9: the pages a person loses together with the right to see them. */
const VIEW_PAGES: Partial<Record<RightKey, readonly string[]>> = {
  'course.view': ['/admin/courses', '/manager/courses', '/instructor/courses'],
  'task.view': ['/admin/lessons'],
  'user.view': ['/admin/users'],
  'assign.view': ['/admin/assignments'],
  'res.view': ['/admin/results'],
  'mat.view': ['/admin/materials', '/admin/material-projects'],
  // The API takes the builders of longreads and tests away with this right (`right-routes.ts`).
  'studio.use': ['/admin/longreads', '/admin/assessments'],
};

/** The pages a right opens to a member of the staff whose role does not have them. */
const GIVEN_PAGES: Partial<Record<RightKey, readonly string[]>> = {
  'course.edit': ['/admin/courses'],
  'task.edit': ['/admin/lessons'],
  'mat.upload': ['/admin/materials'],
  'studio.use': ['/admin/longreads', '/admin/assessments'],
};

const under = (pathname: string, page: string) => pathname === page || pathname.startsWith(`${page}/`);
const matches = (map: Partial<Record<RightKey, readonly string[]>>, rights: readonly string[], pathname: string) =>
  rights.some((right) => map[right as RightKey]?.some((page) => under(pathname, page)));

/** The right to see this page was taken from the person. */
export function pageTaken(user: RightsHolder, pathname: string) {
  return matches(VIEW_PAGES, user.rights?.revoked ?? [], pathname);
}

/** A right given to the person opens this page. */
export function pageGiven(user: RightsHolder, pathname: string) {
  return user.roles.some((role) => role === 'manager' || role === 'instructor' || role === 'mentor') && matches(GIVEN_PAGES, user.rights?.granted ?? [], pathname);
}
