import { isPermissionActionKey, type PermissionActionKey, type PermissionScope } from '@lms/shared/permission-catalog';

import { builtInRolesFor } from './permission-catalog.adapter.js';
import type { EffectivePermissions } from './effective-permissions.js';
import { permissionRouteMap } from './permission-route-map.js';
import type { UserRole } from './roles.js';

/**
 * Catalog actions whose routes honour custom roles: checklists (PR 481), courses, lessons, materials, longreads, tests,
 * attempts and reports (PR 482), user management (PR 483). Every catalog action is connected; the guard stays a function so
 * that a future area can be added behind it before its services are ready.
 */
export const customRoleEnforcedAction = (key: string): boolean => isPermissionActionKey(key);

/** The catalog actions a route needs, limited to the connected ones. Empty: the route does not look at custom roles. */
export function enforcedActionsForRoute(controllerName: string, handlerName: string): readonly PermissionActionKey[] {
  return (permissionRouteMap[`${controllerName}.${handlerName}`] ?? []).filter(customRoleEnforcedAction);
}

type Domain = 'checklist' | 'course' | 'attempt' | 'report' | 'user';

/** Which family of services sizes the request, and so how a granted scope has to be carried into it. */
function domainOf(key: string): Domain {
  if (key.startsWith('checklist.')) return 'checklist';
  if (key === 'assessment.attempt.read' || key === 'assessment.attempt.result.read') return 'attempt';
  if (key.startsWith('report.')) return 'report';
  if (key.startsWith('user.')) return 'user';
  return 'course';
}

export type CustomAccess = {
  /** A custom grant opens the route (alone or together with a built-in role). */
  opens: boolean;
  /** The roles the services will see for this request. */
  roles: UserRole[];
  orgWide: boolean;
  ownOnly: boolean;
  /** Only a custom role opened a user route: how wide the delegated registrar may act. */
  userScope?: 'department' | 'organization';
};

const CHECKLIST_RANK: Record<UserRole, number> = { admin: 4, instructor: 3, mentor: 3, manager: 2, learner: 1 };
const rank = (role: UserRole) => CHECKLIST_RANK[role] ?? 1;

function scopesOf(permissions: EffectivePermissions, actions: readonly PermissionActionKey[], domain: Domain): Set<PermissionScope> {
  const result = new Set<PermissionScope>();
  for (const action of actions) {
    if (domainOf(action) !== domain) continue;
    for (const scope of permissions.get(action)?.scopes ?? []) result.add(scope);
  }
  return result;
}

type Widening = { roles: UserRole[]; orgWide: boolean; ownOnly: boolean };
type Scopes = ReadonlySet<PermissionScope>;

function add(state: Widening, role: UserRole) {
  if (!state.roles.includes(role)) state.roles.push(role);
}

/** A grant of the whole organization: the narrowing roles leave the request. */
function widenToOrganization(state: Widening, ...narrowing: UserRole[]) {
  state.roles = state.roles.filter((role) => !narrowing.includes(role));
  state.orgWide = true;
}

const teamWide = (scopes: Scopes) => scopes.has('team') || scopes.has('department');

/** Checklists: the instructor and the mentor see the whole organization, the manager the team. */
function applyChecklists(state: Widening, scopes: Scopes, actions: readonly PermissionActionKey[], userRoles: readonly UserRole[]) {
  if (scopes.size === 0) return;
  const held = (action: PermissionActionKey) => userRoles.filter((role) => builtInRolesFor(action).includes(role));
  const grantedTo = (role: UserRole) => actions.some((action) => builtInRolesFor(action).includes(role));
  const have = Math.max(0, ...actions.filter((action) => domainOf(action) === 'checklist').flatMap((action) => held(action).map(rank)));
  if (scopes.has('organization')) {
    const wide = (['instructor', 'mentor'] as const).find(grantedTo);
    if (wide && have < rank(wide)) add(state, wide);
  }
  if (teamWide(scopes) && have < rank('manager') && grantedTo('manager')) add(state, 'manager');
}

/** Courses, lessons, materials, longreads and tests: an instructor sees own courses, everybody else the organization. */
function applyCourses(state: Widening, scopes: Scopes, viaBuiltIn: boolean) {
  if (scopes.has('organization')) widenToOrganization(state, 'instructor');
  else if (scopes.has('own') && !viaBuiltIn) add(state, 'instructor');
}

/** Attempts and their results: a manager sees the team, the rest of the roles are not narrowed, "own" is own attempts. */
function applyAttempts(state: Widening, scopes: Scopes, viaBuiltIn: boolean) {
  if (scopes.has('organization')) widenToOrganization(state, 'instructor', 'manager');
  else if (teamWide(scopes)) add(state, 'manager');
  else if (scopes.has('own') && !viaBuiltIn) state.ownOnly = true;
}

/** Reports: team and department are the manager's view, the organization is the administrator's view. */
function applyReports(state: Widening, scopes: Scopes) {
  if (scopes.has('organization')) widenToOrganization(state, 'manager');
  else if (teamWide(scopes)) add(state, 'manager');
}

/**
 * Users: a built-in manager or administrator keeps the built-in behaviour; a user who reaches the route only through a
 * custom role is a delegated registrar, limited to the granted department or the organization by the users service.
 */
function applyUsers(state: Widening, scopes: Scopes, viaBuiltIn: boolean): 'department' | 'organization' | undefined {
  if (scopes.size === 0 || viaBuiltIn) return undefined;
  if (scopes.has('organization')) return 'organization';
  if (scopes.has('department')) return 'department';
  if (scopes.has('team')) add(state, 'manager');
  return undefined;
}

/**
 * Decides one request. Services size a request by the user's roles (whole organization for an instructor of checklists,
 * the team for a manager, own courses for an instructor of courses, own rows for everyone else), so a custom grant is carried
 * into them as the built-in role of the same width for this request only. Never `admin`, never added narrower than what
 * the user already has. A grant of the whole organization removes the narrowing roles (course instructor, manager) from the
 * request instead; a grant of "own" narrows only when no built-in role opened the route, because a custom role never takes
 * anything away.
 */
export function resolveCustomAccess(input: {
  permissions: EffectivePermissions;
  actions: readonly PermissionActionKey[];
  userRoles: readonly UserRole[];
  viaBuiltIn: boolean;
}): CustomAccess {
  const { permissions, actions, userRoles, viaBuiltIn } = input;
  const opens = actions.some((action) => (permissions.get(action)?.scopes.size ?? 0) > 0);
  const state: Widening = { roles: [...userRoles], orgWide: false, ownOnly: false };
  if (!opens) return { opens, ...state };

  const scopes = (domain: Domain) => scopesOf(permissions, actions, domain);
  applyChecklists(state, scopes('checklist'), actions, userRoles);
  applyCourses(state, scopes('course'), viaBuiltIn);
  applyAttempts(state, scopes('attempt'), viaBuiltIn);
  applyReports(state, scopes('report'));
  const userScope = applyUsers(state, scopes('user'), viaBuiltIn);

  return { opens, ...state, ...(userScope ? { userScope } : {}) };
}
