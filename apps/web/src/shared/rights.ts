import type { RightKey } from '@lms/shared/role-rights';

import { useOptionalSession } from './session.js';

/** The person as far as rights go: built-in roles and what the screen «Роли и права» changed for them. */
export type RightsHolder = { roles: readonly string[]; rights?: { granted: readonly string[]; revoked: readonly string[] } };

/** A right of the screen «Роли и права»: the built-in answer, unless the organisation gave the right or took it away. */
function holdsRight(user: RightsHolder | undefined, right: RightKey, byRole: boolean): boolean {
  if (!user?.rights) return byRole;
  return user.rights.granted.includes(right) || (byRole && !user.rights.revoked.includes(right));
}

/**
 * What the signed-in person may do on the pages shared by the staff. It mirrors `rolePolicies` of the API and the matrix
 * «Роли и права», which the API enforces: a control nobody may use is not shown. Without a session (a test of a single page)
 * nothing is hidden.
 */
function rightsOf(user: RightsHolder | undefined) {
  const any = (...wanted: string[]) => !user || wanted.some((role) => user.roles.includes(role));
  const right = (key: RightKey, ...roles: string[]) => holdsRight(user, key, any(...roles));
  return {
    /** Projects of materials: create, change, delete. */
    author: any('admin', 'instructor'),
    editCourses: right('course.edit', 'admin', 'instructor'),
    publishCourses: right('course.publish', 'admin', 'instructor'),
    deleteCourses: right('course.delete', 'admin', 'instructor'),
    editTasks: right('task.edit', 'admin', 'instructor'),
    deleteTasks: right('task.delete', 'admin', 'instructor'),
    editMaterials: right('mat.upload', 'admin', 'instructor'),
    deleteMaterials: right('mat.delete', 'admin', 'instructor'),
    /** Add and change people. */
    managePeople: right('user.edit', 'admin', 'manager'),
    importPeople: right('user.import', 'admin', 'manager'),
    /** Switch the access of a person off and on. */
    userStatus: right('user.status', 'admin', 'manager'),
    /** Archiving a person is the administrator's, or of a role the right was given to. */
    archives: (isAdmin: boolean) => isAdmin || holdsRight(user, 'user.delete', false),
    /** The buttons above the list of people: adding, exporting or importing. */
    peopleToolbar: right('user.edit', 'admin', 'manager') || right('user.import', 'admin', 'manager'),
    assign: right('assign.edit', 'admin', 'manager', 'instructor'),
    cancelAssignments: right('assign.cancel', 'admin', 'manager', 'instructor'),
    issueCertificate: right('res.cert', 'admin', 'manager', 'instructor'),
    /** Revoke a certificate, assign it again, remind about its end; remind the overdue people of a team. */
    remind: any('admin', 'manager'),
    badges: any('admin', 'manager'),
    /** QR codes of workplaces: create, change, delete. */
    workplaces: any('admin'),
    /** The files of the unified dashboard and the key of a BI tool. */
    biExport: any('admin'),
  };
}

/** The value for a person who may use it, nothing for the others: one branch here instead of one at every control. */
export function when<T>(allowed: boolean, value: T): T | undefined {
  return allowed ? value : undefined;
}

export function useRights() {
  return rightsOf(useOptionalSession()?.currentUser ?? undefined);
}
