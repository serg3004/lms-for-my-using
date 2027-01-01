import {
  delegablePermissionActions,
  findPermissionAction,
  NON_DELEGABLE_CAPABILITIES,
  PERMISSION_ACTIONS,
  PERMISSION_GROUPS,
  PERMISSION_LABEL_LOCALES,
  PERMISSION_SCOPES,
  type PermissionActionKey,
} from '@lms/shared/permission-catalog';
import { USER_ROLES } from '@lms/shared/constants/roles';

import { controllerEntries } from '../../testing/api-policy-controllers.js';
import { actionPolicies, builtInActionsForRole, builtInRolesFor } from './permission-catalog.adapter.js';
import { permissionRouteMap } from './permission-route-map.js';
import { rolePolicies, rolesMetadataKey, type UserRole } from './roles.js';

/** Controllers of the seven areas of the first version. Everything else is listed below with the reason. */
const catalogFiles = [
  'assessment-attempts/', 'assessment-questions/', 'assessments/', 'checklists/', 'course-materials/', 'courses/',
  'lessons/', 'longreads/', 'manager/', 'reports/', 'users/',
];

/** Role-protected controllers outside the seven areas: kept on system roles, not given to custom roles in this version. */
const outsideCatalog: Record<string, string> = {
  'auth/google-settings': 'turning on sign-in with Google stays with the administrator, like the other sign-in settings',
  'ai/': 'AI settings and usage stay with the administrator; asking for a draft is for authors (same roles as creating lessons) and not delegated in this version',
  'assignment-rules/': 'rules that assign courses by themselves stay with the administrator, like the organization structure',
  'assignments/': 'assignments are a separate area; not part of the first version',
  'audit-log/': 'security: the audit journal stays with the administrator',
  'job-monitor/': 'operations: failed background work is shown beside the audit journal and stays with the administrator',
  'changelog/': 'what is new in the product is read by the staff',
  'certificates/': 'certificates are a separate area; not part of the first version',
  'custom-roles/': 'managing roles and granting them is never delegated (role.manage)',
  'department-managers/': 'organization structure stays with the administrator',
  'department-memberships/': 'organization structure stays with the administrator',
  'departments/': 'organization structure stays with the administrator',
  'employee-card/': 'the card is read by any signed-in user within what the organization allows; its settings and outside inspectors stay with the administrator',
  'groups/': 'organization structure stays with the administrator',
  'learner-dashboard/': 'own data of the signed-in user',
  'library-folders/': 'folders of the course and assignment lists: managed by the administrator (and the manager for assignments), not delegated in this version',
  'object-access/': 'access to one object, notes, history and covers: access and covers use the course-editor roles (administrator, instructor), notes and history also open to the manager; the level inside an object is checked by the service',
  'material-projects/': 'projects of «Учебные материалы»: the role inside each project (owner, editor, assigner, viewer) decides, checked by the service; the screen itself lives in the administrator area',
  'memberships/': 'granting roles (including admin) is never delegated',
  'accounts/': 'spaces of the account stay with the administrator who is the account owner: the policy lets administrators in and the service lets only the owner act, and only inside their own account',
  'workplaces/': 'QR codes of workplaces and the rules of the check map stay with the administrator; reading the map follows the system roles of the checklist analytics; resolving a code is open to every signed-in role and only reads the caller\'s own organization',
  'notifications/': 'own notifications and own channels of the signed-in user; escalation rules, their log and a run stay with the administrator',
  'org-external-references/': 'organization structure stays with the administrator',
  'org-structure-admin/': 'organization structure stays with the administrator',
  'organizations/': 'organizations, theme and feature switches stay with the administrator',
  'position-courses/': 'organization structure stays with the administrator',
  'positions/': 'organization structure stays with the administrator',
  'progress/': 'own progress of the learner',
  'reporting-lines/': 'organization structure stays with the administrator',
  'user-fields/': 'custom user field definitions stay with the administrator, like roles',
  'work-submissions/': 'practical work of lessons: a person sends their own, reviewing follows the system roles in this version',
};

const inCatalog = (file: string) => catalogFiles.some((prefix) => file.startsWith(prefix));

// Placement, organization theme and personal data management stay with administrators. Standalone assignment and links are no longer
// here: since PR 584 the service decides per test (administrator, author, manager for their team, named roles and staff).
const adminOnlyRoutes = [
  'AssessmentsController.setDefaultTheme',
  'AssessmentsController.attachPlacement',
  'AssessmentsController.detachPlacement',
  'AssessmentsController.listPlacements',
  'LongreadEntityController.saveDefaultTheme',
  // Plan 28.17: everything about one person, and the term of their access, are never delegated to a custom role.
  'UserDataController.export',
  'UserDataController.forget',
  'UserDataController.accessTerm',
  'UserDataController.setAccessTerm',
];

type Route = { id: string; file: string; roles: readonly UserRole[] };

const roleRoutes: Route[] = controllerEntries.flatMap(({ file, Controller }) =>
  Object.getOwnPropertyNames(Controller.prototype).flatMap((method) => {
    const handler = Object.getOwnPropertyDescriptor(Controller.prototype, method)?.value as unknown;
    const roles = typeof handler === 'function' ? (Reflect.getMetadata(rolesMetadataKey, handler) as UserRole[] | undefined) : undefined;
    return roles?.length ? [{ id: `${Controller.name}.${method}`, file, roles }] : [];
  }),
);
const catalogRoutes = roleRoutes.filter((route) => inCatalog(route.file) && !adminOnlyRoutes.includes(route.id));

describe('permission catalog (PR 479)', () => {
  it('maps every role-protected route of the seven areas to catalog actions, and nothing else', () => {
    expect(catalogRoutes.map((route) => route.id).sort()).toEqual(Object.keys(permissionRouteMap).sort());
  });

  it('keeps assessment placements, organization themes and personal data restricted to administrators', () => {
    for (const id of adminOnlyRoutes) {
      expect(roleRoutes.find((route) => route.id === id)?.roles).toEqual(['admin']);
      expect(Object.keys(permissionRouteMap)).not.toContain(id);
    }
  });

  it('accounts for every role-protected controller: in the catalog or listed with the reason it stays out', () => {
    const outside = roleRoutes.filter((route) => !inCatalog(route.file));
    for (const route of outside) {
      expect({ route: route.id, listed: Object.keys(outsideCatalog).some((prefix) => route.file.startsWith(prefix)) }).toEqual({ route: route.id, listed: true });
    }
    for (const prefix of Object.keys(outsideCatalog)) {
      expect(outside.some((route) => route.file.startsWith(prefix))).toBe(true);
    }
  });

  it('refers only to catalog actions and leaves no action without a route', () => {
    const used = new Set(Object.values(permissionRouteMap).flat());
    for (const key of used) expect(findPermissionAction(key)).toBeDefined();
    const unused = PERMISSION_ACTIONS.map((item) => item.key).filter((key) => !used.has(key));
    expect(unused).toEqual([]);
  });

  it('reproduces the built-in roles exactly: every route is open to the same roles before and after, for all five roles', () => {
    expect(USER_ROLES).toHaveLength(5);
    for (const route of catalogRoutes) {
      const actions = permissionRouteMap[route.id]!;
      for (const role of USER_ROLES) {
        const viaCatalog = actions.some((key) => builtInActionsForRole(role).includes(key));
        expect({ route: route.id, role, allowed: viaCatalog }).toEqual({ route: route.id, role, allowed: route.roles.includes(role) });
      }
    }
  });

  it('names a policy for every action and the policy exists', () => {
    expect(Object.keys(actionPolicies).sort()).toEqual(PERMISSION_ACTIONS.map((item) => item.key).sort());
    for (const key of Object.keys(actionPolicies) as PermissionActionKey[]) {
      expect(rolePolicies[actionPolicies[key]]).toBeDefined();
      expect(builtInRolesFor(key).length).toBeGreaterThan(0);
    }
  });

  it('is well formed: unique keys, known groups and scopes, labels in four languages, an acyclic dependency graph', () => {
    const keys = PERMISSION_ACTIONS.map((item) => item.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const item of PERMISSION_ACTIONS) {
      expect(PERMISSION_GROUPS).toContain(item.group);
      expect(item.scopes.length).toBeGreaterThan(0);
      for (const scope of item.scopes) expect(PERMISSION_SCOPES).toContain(scope);
      for (const locale of PERMISSION_LABEL_LOCALES) expect(item.labels[locale].trim()).not.toBe('');
      for (const required of item.requires) expect(findPermissionAction(required)).toBeDefined();
    }
    const visit = (key: string, path: string[]) => {
      expect(path).not.toContain(key);
      for (const required of findPermissionAction(key)!.requires) visit(required, [...path, key]);
    };
    for (const key of keys) visit(key, []);
  });

  it('covers every group of the first version', () => {
    for (const group of PERMISSION_GROUPS) {
      expect(PERMISSION_ACTIONS.some((item) => item.group === group)).toBe(true);
    }
  });

  it('keeps the non-delegable list out of the catalog and out of what an administrator can grant', () => {
    for (const capability of NON_DELEGABLE_CAPABILITIES) {
      expect(findPermissionAction(capability)).toBeUndefined();
    }
    const delegable = new Set(delegablePermissionActions().map((item) => item.key));
    // The decision about who may observe is an access setting: it stays with the administrator.
    expect(delegable.has('checklist.access.settings')).toBe(false);
    expect(delegable.has('user.invitation.manage')).toBe(false);
    // No delegable action may be the only way into a route that hands out roles or reaches another organization.
    for (const [route, actions] of Object.entries(permissionRouteMap)) {
      if (/^(Memberships|Organizations)Controller\./.test(route)) {
        expect(actions.every((key) => !delegable.has(key))).toBe(true);
      }
    }
  });
});
