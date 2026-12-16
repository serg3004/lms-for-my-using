import { rolePolicies, type UserRole } from './roles.js';

/**
 * Stage 27.2: the 30 rights of the admin reference («Управление обучением», admin-app/PERMISSIONS.md) against the
 * policies the API enforces. `policy` is the existing decision that carries the right; `reference` is who holds it in
 * the reference; `app` is who holds it here today. Where the two differ, the difference is listed on purpose with the
 * reason: the application's rights stay as they are (owner decision of 27.2), so this test fails when someone changes
 * a policy without updating this table and the matrix in PERMISSIONS.md.
 */
type Row = { policy: keyof typeof rolePolicies; reference: readonly UserRole[]; app?: readonly UserRole[]; why?: string };

const R = (roles: string): UserRole[] => roles.split(' ') as UserRole[];

const rights: Record<string, Row> = {
  'dash.view': { policy: 'adminDashboardRead', reference: R('admin manager instructor mentor'), app: R('admin'), why: 'the administrator dashboard is for the administrator; other roles have their own start pages' },
  'course.view': { policy: 'coursesRead', reference: R('admin manager instructor mentor learner'), app: R('admin manager instructor learner'), why: 'mentor works with checklists, not with the course list' },
  'course.edit': { policy: 'coursesCreate', reference: R('admin instructor') },
  'course.publish': { policy: 'coursesCreate', reference: R('admin instructor') },
  'course.delete': { policy: 'coursesCreate', reference: R('admin instructor') },
  'task.view': { policy: 'lessonsRead', reference: R('admin manager instructor mentor'), app: R('admin manager instructor learner'), why: 'the learner opens lessons to study; mentor has no lesson list' },
  'task.edit': { policy: 'lessonsCreate', reference: R('admin instructor') },
  'task.delete': { policy: 'lessonsCreate', reference: R('admin instructor') },
  'user.view': { policy: 'usersRead', reference: R('admin manager instructor mentor'), app: R('admin manager'), why: 'the user list holds personal data; instructor and mentor see their own people through assignments and checklists' },
  'user.edit': { policy: 'usersUpdate', reference: R('admin manager') },
  'user.status': { policy: 'usersDeactivate', reference: R('admin'), app: R('admin manager'), why: 'the manager blocks and returns people of the team' },
  'user.delete': { policy: 'usersDeactivate', reference: R('admin'), app: R('admin manager'), why: 'archiving a person uses the same policy as blocking' },
  'user.import': { policy: 'usersImport', reference: R('admin'), app: R('admin manager'), why: 'the manager imports within the department' },
  'assign.view': { policy: 'assignmentsRead', reference: R('admin manager instructor mentor'), app: R('admin manager instructor learner'), why: 'the learner sees own assignments; mentor has no assignment list' },
  'assign.edit': { policy: 'assignmentsCreate', reference: R('admin manager mentor'), app: R('admin manager instructor'), why: 'the instructor assigns own courses; mentor assigns checklists, not courses' },
  'assign.cancel': { policy: 'assignmentsCreate', reference: R('admin manager'), app: R('admin manager instructor'), why: 'same policy as assigning' },
  'res.view': { policy: 'courseAnalyticsRead', reference: R('admin manager instructor mentor'), app: R('admin manager instructor'), why: 'mentor sees checklist results, not course results' },
  'res.export': { policy: 'reportsRead', reference: R('admin manager') },
  'res.cert': { policy: 'certificatesCreate', reference: R('admin manager'), app: R('admin manager instructor'), why: 'the instructor issues certificates for own courses' },
  'an.build': { policy: 'courseAnalyticsRead', reference: R('admin manager instructor') },
  'mat.view': { policy: 'courseMaterialsRead', reference: R('admin manager instructor mentor learner'), app: R('admin manager instructor learner'), why: 'mentor has no material library' },
  'mat.upload': { policy: 'courseMaterialsCreate', reference: R('admin instructor') },
  'mat.delete': { policy: 'courseMaterialsCreate', reference: R('admin instructor') },
  'studio.use': { policy: 'lessonsCreate', reference: R('admin instructor') },
  'studio.publish': { policy: 'lessonsCreate', reference: R('admin instructor') },
  'set.org': { policy: 'departmentsWrite', reference: R('admin') },
  'set.roles': { policy: 'customRolesManage', reference: R('admin') },
  'set.look': { policy: 'themeSettingsWrite', reference: R('admin') },
  'set.security': { policy: 'passwordPolicyWrite', reference: R('admin') },
  'set.ai': { policy: 'adminDashboardRead', reference: R('admin') },
};

describe('rights of the admin reference against API policies (27.2)', () => {
  it('covers exactly the 30 rights of the reference', () => {
    expect(Object.keys(rights)).toHaveLength(30);
  });

  it.each(Object.entries(rights))('%s: the policy holds what the table says', (_key, row) => {
    const held = [...rolePolicies[row.policy]].sort();
    expect(held).toEqual([...(row.app ?? row.reference)].sort());
  });

  it('every difference from the reference has a reason', () => {
    const differences = Object.entries(rights).filter(([, row]) => row.app);
    expect(differences).toHaveLength(13);
    for (const [, row] of differences) {
      expect(row.why).toBeTruthy();
      expect([...row.app!].sort()).not.toEqual([...row.reference].sort());
    }
  });
});
