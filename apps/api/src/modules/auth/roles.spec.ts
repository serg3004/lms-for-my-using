import { isLearnerOnly, rolePolicies, type UserRole } from './roles.js';

type PolicyName = keyof typeof rolePolicies;

const allRoles: UserRole[] = ['admin', 'manager', 'instructor', 'mentor', 'learner'];

function expectPolicy(policyName: PolicyName, allowedRoles: readonly UserRole[]) {
  const expectedRoles = new Set(allowedRoles);

  for (const role of allRoles) {
    if (expectedRoles.has(role)) {
      expect(rolePolicies[policyName]).toContain(role);
    } else {
      expect(rolePolicies[policyName]).not.toContain(role);
    }
  }
}

describe('isLearnerOnly', () => {
  it('returns true for a user with only the learner role', () => {
    expect(isLearnerOnly(['learner'])).toBe(true);
  });

  it('returns false for admin', () => {
    expect(isLearnerOnly(['admin'])).toBe(false);
  });

  it('returns false for manager', () => {
    expect(isLearnerOnly(['manager'])).toBe(false);
  });

  it('returns false for instructor', () => {
    expect(isLearnerOnly(['instructor'])).toBe(false);
  });

  it('returns false for mentor', () => {
    expect(isLearnerOnly(['mentor'])).toBe(false);
  });

  it('returns false for admin who also has learner role', () => {
    expect(isLearnerOnly(['learner', 'admin'])).toBe(false);
  });

  it('returns false for instructor who also has learner role', () => {
    expect(isLearnerOnly(['learner', 'instructor'])).toBe(false);
  });
});

describe('rolePolicies', () => {
  const learnerReadPolicies = [
    'coursesRead',
    'lessonsRead',
    'courseMaterialsRead',
    'assignmentsRead',
    'progressRead',
    'assessmentsRead',
    'assessmentAttemptResultsRead',
    'certificatesRead',
  ] as const;

  it.each(learnerReadPolicies)('allows learners to read %s for MVP learner routes', (policyName) => {
    expect(rolePolicies[policyName]).toContain('learner');
  });

  it('allows learners to create progress for lesson completion', () => {
    expect(rolePolicies.progressCreate).toContain('learner');
  });

  it('allows learners to create assessment attempts for learner quizzes', () => {
    expect(rolePolicies.assessmentAttemptsCreate).toContain('learner');
  });

  it.each([
    'coursesCreate',
    'lessonsCreate',
    'courseMaterialsCreate',
    'assignmentsCreate',
    'assessmentsCreate',
    'assessmentQuestionsCreate',
    'assessmentAnswerOptionsCreate',
    'certificatesCreate',
  ] as const)('does not allow learners to create admin-authored content via %s', (policyName) => {
    expect(rolePolicies[policyName]).not.toContain('learner');
  });

  // Every key of `rolePolicies` must have an entry here. `satisfies Record<PolicyName, ...>` is a
  // type-level nudge in the editor, but apps/api/tsconfig.json excludes *.spec.ts from the
  // `typecheck` script, so it is NOT enforced by CI's typecheck step — the completeness test right
  // below this map is what actually catches a missing key, as a normal failing test. Verified by
  // temporarily deleting an entry and confirming the runtime test (not tsc) fails.
  // This replaces a fixed hand-maintained array that could silently omit new policies — see
  // docs/CONCERNS.md and docs/API_RBAC_MATRIX.md "Enforcement" for the history of that drift.
  const expectedRolePolicies = {
    organizationsRead: ['admin'],
    organizationsCreate: ['admin'],
    accountSpacesRead: ['admin'],
    accountSpacesManage: ['admin'],
    themeSettingsRead: ['admin', 'manager', 'instructor', 'learner'],
    themeSettingsWrite: ['admin'],
    organizationFeaturesRead: ['admin', 'manager', 'instructor', 'learner'],
    organizationFeaturesWrite: ['admin'],
    aiAsk: ['admin', 'manager', 'instructor', 'mentor', 'learner'],
    passwordPolicyRead: ['admin', 'manager', 'instructor', 'mentor', 'learner'],
    passwordPolicyWrite: ['admin'],
    loginProtection: ['admin'],
    securityPolicyRead: ['admin', 'manager', 'instructor', 'mentor', 'learner'],
    securityPolicyWrite: ['admin'],
    qrLoginPolicy: ['admin'],
    badgePolicy: ['admin'],
    voicePolicy: ['admin'],
    badgesManage: ['admin', 'manager'],
    usersRead: ['admin', 'manager', 'instructor', 'mentor'],
    usersCreate: ['admin', 'manager'],
    usersImport: ['admin', 'manager'],
    usersUpdate: ['admin', 'manager'],
    usersDeactivate: ['admin', 'manager'],
    usersResetPassword: ['admin', 'manager'],
    usersPersonalData: ['admin'],
    customRolesManage: ['admin'],
    userFieldsManage: ['admin'],
    membershipsRead: ['admin', 'manager'],
    membershipsCreate: ['admin'],
    membershipsDelete: ['admin'],
    groupsRead: ['admin', 'manager'],
    groupsWrite: ['admin'],
    groupMembersWrite: ['admin', 'manager'],
    groupManagersWrite: ['admin'],
    departmentsRead: ['admin'],
    departmentsWrite: ['admin'],
    departmentTypesRead: ['admin'],
    departmentTypesWrite: ['admin'],
    departmentMembershipsRead: ['admin'],
    departmentMembershipsWrite: ['admin'],
    departmentManagersRead: ['admin'],
    departmentManagersWrite: ['admin'],
    reportingLinesRead: ['admin'],
    reportingLinesWrite: ['admin'],
    positionsRead: ['admin'],
    positionsWrite: ['admin'],
    positionCoursesRead: ['admin'],
    positionCoursesWrite: ['admin'],
    orgExternalReferencesRead: ['admin'],
    orgExternalReferencesWrite: ['admin'],
    coursesRead: ['admin', 'manager', 'instructor', 'mentor', 'learner'],
    coursesCreate: ['admin', 'instructor'],
    longreadRulesManage: ['admin', 'manager'],
    longreadCatalogManage: ['admin'],
    lessonsRead: ['admin', 'manager', 'instructor', 'mentor', 'learner'],
    lessonsReadAll: ['admin'],
    lessonsBoardRead: ['admin', 'manager', 'instructor', 'mentor'],
    lessonsCreate: ['admin', 'instructor'],
    courseMaterialsRead: ['admin', 'manager', 'instructor', 'mentor', 'learner'],
    courseMaterialsCreate: ['admin', 'instructor'],
    materialLibraryRead: ['admin', 'manager', 'instructor', 'mentor'],
    assignmentsRead: ['admin', 'manager', 'instructor', 'mentor', 'learner'],
    assignmentsCreate: ['admin', 'manager', 'instructor'],
    progressRead: ['admin', 'manager', 'instructor', 'mentor', 'learner'],
    progressCreate: ['admin', 'manager', 'instructor', 'learner'],
    workSubmit: ['admin', 'manager', 'instructor', 'mentor', 'learner'],
    workReview: ['admin', 'manager', 'instructor', 'mentor'],
    assessmentsRead: ['admin', 'manager', 'instructor', 'mentor', 'learner'],
    assessmentsCreate: ['admin', 'instructor'],
    assessmentQuestionsRead: ['admin', 'manager', 'instructor'],
    assessmentQuestionsCreate: ['admin', 'instructor'],
    assessmentAnswerOptionsRead: ['admin', 'manager', 'instructor'],
    assessmentAnswerOptionsCreate: ['admin', 'instructor'],
    assessmentAttemptsRead: ['admin', 'manager', 'instructor', 'mentor'],
  assessmentAnswerReview: ['admin', 'instructor', 'manager', 'mentor', 'learner'],
    assessmentAttemptResultsRead: ['admin', 'manager', 'instructor', 'learner'],
    assessmentAttemptsCreate: ['admin', 'manager', 'instructor', 'learner'],
    certificatesRead: ['admin', 'manager', 'instructor', 'mentor', 'learner'],
    certificatesCreate: ['admin', 'manager', 'instructor'],
    managerTeamSummaryRead: ['admin', 'manager'],
    teamSummaryView: ['admin', 'manager', 'instructor', 'mentor'],
    employeeCardRead: ['admin', 'manager', 'instructor', 'mentor'],
    biSummaryRead: ['admin', 'manager', 'instructor', 'mentor'],
    reportsRead: ['admin', 'manager'],
    analyticsRead: ['admin', 'manager', 'instructor', 'mentor'],
    adminDashboardRead: ['admin'],
    materialProjectsRead: ['admin', 'manager', 'instructor', 'mentor'],
    courseAnalyticsRead: ['admin', 'manager', 'instructor'],
    learnerDashboardRead: ['admin', 'manager', 'instructor', 'learner'],
    auditLogRead: ['admin'],
    backgroundJobs: ['admin'],
    changelogRead: ['admin', 'manager', 'instructor', 'mentor'],
    notificationsRead: ['admin', 'manager', 'instructor', 'mentor', 'learner'],
    notificationsWrite: ['admin', 'manager', 'instructor', 'mentor', 'learner'],
    escalationManage: ['admin'],
    workplacesManage: ['admin'],
    workplacesRead: ['admin', 'manager', 'instructor', 'mentor'],
    workplacesResolve: ['admin', 'manager', 'instructor', 'mentor', 'learner'],
    checklistsRead: ['admin', 'manager', 'instructor', 'mentor'],
    checklistsCreate: ['admin', 'manager', 'instructor', 'mentor'],
    checklistsStartFree: ['admin', 'manager', 'instructor', 'mentor', 'learner'],
    checklistInstancesRead: ['admin', 'manager', 'instructor', 'mentor', 'learner'],
    checklistInstancesCreate: ['admin', 'manager', 'instructor'],
    checklistItemResultsWrite: ['admin', 'manager', 'instructor', 'learner'],
    checklistReviewWrite: ['admin', 'manager', 'instructor', 'mentor'],
    checklistWorkplaceSettingsRead: ['admin', 'manager', 'instructor', 'mentor', 'learner'],
    checklistWorkplaceSettingsWrite: ['admin', 'manager', 'instructor', 'mentor'],
    checklistAccessSettingsWrite: ['admin'],
    checklistFreeAccessCreate: ['admin'],
    checklistResultsDelete: ['admin'],
    checklistTemplatesManage: ['admin'],
    checklistSessionsRead: ['admin', 'manager', 'instructor', 'mentor', 'learner'],
    checklistSessionsManage: ['admin', 'manager', 'instructor', 'mentor'],
    checklistSessionsImport: ['admin', 'manager', 'instructor', 'mentor'],
    checklistSessionsCreateOwn: ['instructor'],
    checklistSessionsCreateAnyObserver: ['admin', 'manager', 'mentor'],
    checklistSessionsRunOwn: ['admin', 'manager', 'instructor', 'mentor', 'learner'],
    checklistManagerAnalyticsRead: ['admin', 'manager', 'instructor', 'mentor'],
    checklistScoreRecalculate: ['admin', 'manager', 'instructor', 'mentor'],
  } satisfies Record<PolicyName, readonly UserRole[]>;

  it('has an expected-roles entry for every key of rolePolicies (and no extra ones)', () => {
    expect(Object.keys(expectedRolePolicies).sort()).toEqual(Object.keys(rolePolicies).sort());
  });

  it.each(Object.entries(expectedRolePolicies) as [PolicyName, readonly UserRole[]][])(
    'matches the audited RBAC matrix for %s',
    (policyName, allowedRoles) => {
      expectPolicy(policyName, allowedRoles);
    },
  );
});

describe('workplace-training capability composition (PR 349)', () => {
  it('lets every sheet author read the library and every conductor read their scoped sessions', () => {
    for (const role of rolePolicies.checklistsCreate) expect(rolePolicies.checklistsRead).toContain(role);
    for (const role of rolePolicies.checklistSessionsRunOwn) expect(rolePolicies.checklistSessionsRead).toContain(role);
    for (const role of rolePolicies.checklistSessionsCreateOwn) {
      expect(rolePolicies.checklistsRead).toContain(role);
      expect(rolePolicies.checklistSessionsRead).toContain(role);
    }
  });

  it('lets the instructor schedule sessions (PR 360) and read the analytics (PR 363) but not administer roles', () => {
    expect(rolePolicies.checklistsCreate).toContain('instructor');
    expect(rolePolicies.checklistSessionsRead).toContain('instructor');
    expect(rolePolicies.checklistSessionsManage).toContain('instructor');
    expect(rolePolicies.checklistSessionsCreateAnyObserver).not.toContain('instructor');
    expect(rolePolicies.checklistManagerAnalyticsRead).toEqual(expect.arrayContaining(['instructor', 'mentor']));
    expect(rolePolicies.reportsRead).not.toContain('instructor');
    expect(rolePolicies.membershipsCreate).not.toContain('instructor');
  });
});
