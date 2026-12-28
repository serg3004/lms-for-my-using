/**
 * Stage 28.9: the 30 rights of the screen «Роли и права» (reference «Управление обучением», admin-app/PERMISSIONS.md):
 * their groups, who holds each one before the organisation changes anything, and the built-in role whose width a request
 * takes when a role is given a right it does not have by itself.
 */
export type SystemRole = 'admin' | 'manager' | 'instructor' | 'mentor' | 'learner';

/** The order of the columns of the matrix. */
export const SYSTEM_ROLES: readonly SystemRole[] = ['admin', 'manager', 'instructor', 'mentor', 'learner'];

export const RIGHT_GROUPS = [
  { key: 'dash', rights: ['dash.view'] },
  { key: 'course', rights: ['course.view', 'course.edit', 'course.publish', 'course.delete'] },
  { key: 'task', rights: ['task.view', 'task.edit', 'task.delete'] },
  { key: 'user', rights: ['user.view', 'user.edit', 'user.status', 'user.delete', 'user.import'] },
  { key: 'assign', rights: ['assign.view', 'assign.edit', 'assign.cancel'] },
  { key: 'res', rights: ['res.view', 'res.export', 'res.cert', 'an.build'] },
  { key: 'mat', rights: ['mat.view', 'mat.upload', 'mat.delete'] },
  { key: 'studio', rights: ['studio.use', 'studio.publish'] },
  { key: 'set', rights: ['set.org', 'set.roles', 'set.look', 'set.security', 'set.ai'] },
] as const;

export type RightKey = (typeof RIGHT_GROUPS)[number]['rights'][number];
export const RIGHT_KEYS: readonly RightKey[] = RIGHT_GROUPS.flatMap((group) => [...group.rights]);
export const isRightKey = (value: string): value is RightKey => (RIGHT_KEYS as readonly string[]).includes(value);

const holders = (roles: string) => roles.split(' ') as SystemRole[];

/** Who holds each right in the application before any change (the table of `reference-rights.spec.ts`). */
export const DEFAULT_HOLDERS: Record<RightKey, readonly SystemRole[]> = {
  'dash.view': holders('admin'),
  'course.view': holders('admin manager instructor mentor learner'),
  'course.edit': holders('admin instructor'),
  'course.publish': holders('admin instructor'),
  'course.delete': holders('admin instructor'),
  'task.view': holders('admin manager instructor mentor learner'),
  'task.edit': holders('admin instructor'),
  'task.delete': holders('admin instructor'),
  'user.view': holders('admin manager instructor mentor'),
  'user.edit': holders('admin manager'),
  'user.status': holders('admin manager'),
  'user.delete': holders('admin'),
  'user.import': holders('admin manager'),
  'assign.view': holders('admin manager instructor mentor learner'),
  'assign.edit': holders('admin manager instructor'),
  'assign.cancel': holders('admin manager instructor'),
  'res.view': holders('admin manager instructor mentor'),
  'res.export': holders('admin manager'),
  'res.cert': holders('admin manager instructor'),
  'an.build': holders('admin manager instructor'),
  'mat.view': holders('admin manager instructor mentor learner'),
  'mat.upload': holders('admin instructor'),
  'mat.delete': holders('admin instructor'),
  'studio.use': holders('admin instructor'),
  'studio.publish': holders('admin instructor'),
  'set.org': holders('admin'),
  'set.roles': holders('admin'),
  'set.look': holders('admin'),
  'set.security': holders('admin'),
  'set.ai': holders('admin'),
};

/** Content is the instructor's width (own courses); people, assignments and results are the manager's (own team). */
const CONTENT: readonly RightKey[] = ['course.edit', 'course.publish', 'course.delete', 'task.edit', 'task.delete', 'mat.upload', 'mat.delete', 'studio.use', 'studio.publish'];

/** The built-in role a request borrows when a right is given to someone who does not have it by default; `null`: it cannot be given. */
export function carrierOf(right: RightKey): 'manager' | 'instructor' | null {
  const carrier = CONTENT.includes(right) ? 'instructor' : 'manager';
  // Archiving a person is the administrator's until the organisation gives the right: then it works as wide as a manager.
  return right === 'user.delete' || DEFAULT_HOLDERS[right].includes(carrier) ? carrier : null;
}

/** The rights of the administrator cannot be taken; the settings stay theirs; the learner's cabinet has no work sections. */
export function canChange(role: SystemRole | 'custom', right: RightKey): boolean {
  if (role === 'admin') return false;
  if (role === 'learner') return DEFAULT_HOLDERS[right].includes('learner');
  return carrierOf(right) !== null || (role !== 'custom' && DEFAULT_HOLDERS[right].includes(role));
}

export type RightOverride = { role: string; right: string; granted: boolean };

/** Whether a role (a system role name or a custom role id) holds a right, after the organisation's changes. */
export function roleHolds(role: string, right: RightKey, overrides: readonly RightOverride[]): boolean {
  if (role === 'admin') return true;
  const own = overrides.find((item) => item.role === role && item.right === right);
  if (own) return own.granted;
  return (DEFAULT_HOLDERS[right] as readonly string[]).includes(role);
}
