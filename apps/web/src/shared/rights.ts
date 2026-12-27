import { useOptionalSession } from './session.js';

/**
 * What the signed-in person may do on the pages shared by the staff. It mirrors `rolePolicies` of the API, which is the one that enforces it:
 * a control nobody may use is not shown. Without a session (a test of a single page) nothing is hidden.
 */
function rightsOf(roles: readonly string[] | undefined) {
  const any = (...wanted: string[]) => !roles || wanted.some((role) => roles.includes(role));
  return {
    /** Courses, tasks, materials and projects: create, change, publish, delete. */
    author: any('admin', 'instructor'),
    /** Add and change people, import them. */
    managePeople: any('admin', 'manager'),
    assign: any('admin', 'manager', 'instructor'),
    issueCertificate: any('admin', 'manager', 'instructor'),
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
  return rightsOf(useOptionalSession()?.currentUser?.roles);
}
