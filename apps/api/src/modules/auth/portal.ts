import type { CurrentUser, UserRole } from './auth.schemas.js';

/**
 * Plan 28.12: «Портал пользователя» shows a person their own learning, whatever else they do in the organization.
 * A request made from a portal page says so in the `x-lms-portal` header, and a manager, an instructor, a mentor or an
 * administrator is then answered as a learner: their own courses, tests, assignments and certificates. Without it the
 * team and «my courses» limits of those roles hide the person's own work from them.
 * The header can only narrow what a request sees; it never adds a right to administer anything.
 */
const portalHeaderName = 'x-lms-portal';
const staffRoles = new Set<UserRole>(['admin', 'manager', 'instructor', 'mentor']);

export function asPortalUser(user: CurrentUser, headers: { 'x-lms-portal'?: string | string[] | undefined }): CurrentUser {
  if (headers[portalHeaderName] !== 'learner' || !user.roles.some((role) => staffRoles.has(role))) return user;
  return { ...user, roles: ['learner'], portal: true };
}
