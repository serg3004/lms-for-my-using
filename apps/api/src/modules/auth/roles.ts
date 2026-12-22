import { SetMetadata } from '@nestjs/common';
import type { UserRole } from '@lms/shared/types/api';

export type { UserRole } from '@lms/shared/types/api';

export const rolesMetadataKey = 'roles';
export const accessMetadataKey = 'access';

export type EndpointAccess = 'public' | 'authenticated';

export const rolePolicies = {
  organizationsRead: ['admin'],
  organizationsCreate: ['admin'],
  /** Stage 27.21: every administrator sees the list of spaces (their own, or all for the account owner); only the account owner changes it, which the service checks. */
  accountSpacesRead: ['admin'],
  accountSpacesManage: ['admin'],
  themeSettingsRead: ['admin', 'manager', 'instructor', 'learner'],
  themeSettingsWrite: ['admin'],
  organizationFeaturesRead: ['admin', 'manager', 'instructor', 'learner'],
  organizationFeaturesWrite: ['admin'],
  /** Stage 27.20: every role may open the helper window; the organization narrows it in the AI settings. */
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
  usersRead: ['admin', 'manager'],
  usersCreate: ['admin', 'manager'],
  usersImport: ['admin', 'manager'],
  usersUpdate: ['admin', 'manager'],
  usersDeactivate: ['admin', 'manager'],
  usersResetPassword: ['admin', 'manager'],
  /** PR 484: role management is the administrator's alone (the `role.manage` capability is never delegable). */
  customRolesManage: ['admin'],
  /** PR 499: definitions of custom user fields are the administrator's. */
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
  coursesRead: ['admin', 'manager', 'instructor', 'learner'],
  coursesCreate: ['admin', 'instructor'],
  longreadRulesManage: ['admin', 'manager'],
  longreadCatalogManage: ['admin'],
  lessonsRead: ['admin', 'manager', 'instructor', 'learner'],
  lessonsReadAll: ['admin'],
  lessonsCreate: ['admin', 'instructor'],
  courseMaterialsRead: ['admin', 'manager', 'instructor', 'learner'],
  courseMaterialsCreate: ['admin', 'instructor'],
  assignmentsRead: ['admin', 'manager', 'instructor', 'learner'],
  assignmentsCreate: ['admin', 'manager', 'instructor'],
  progressRead: ['admin', 'manager', 'instructor', 'learner'],
  progressCreate: ['admin', 'manager', 'instructor', 'learner'],
  assessmentsRead: ['admin', 'manager', 'instructor', 'learner'],
  assessmentsCreate: ['admin', 'instructor'],
  assessmentQuestionsRead: ['admin', 'manager', 'instructor'],
  assessmentQuestionsCreate: ['admin', 'instructor'],
  assessmentAnswerOptionsRead: ['admin', 'manager', 'instructor'],
  assessmentAnswerOptionsCreate: ['admin', 'instructor'],
  assessmentAttemptsRead: ['admin', 'manager', 'instructor'],
  assessmentAnswerReview: ['admin', 'instructor', 'manager', 'mentor', 'learner'],
  assessmentAttemptResultsRead: ['admin', 'manager', 'instructor', 'learner'],
  assessmentAttemptsCreate: ['admin', 'manager', 'instructor', 'learner'],
  certificatesRead: ['admin', 'manager', 'instructor', 'learner'],
  certificatesCreate: ['admin', 'manager', 'instructor'],
  managerTeamSummaryRead: ['admin', 'manager'],
  reportsRead: ['admin', 'manager'],
  // PR 479: the two reports that used literal role lists; named so that the permission catalog can map them.
  adminDashboardRead: ['admin'],
  courseAnalyticsRead: ['admin', 'manager', 'instructor'],
  learnerDashboardRead: ['admin', 'manager', 'instructor', 'learner'],
  auditLogRead: ['admin'],
  // PR 603: "What's new" is for administrators, who decide what to tell their staff.
  changelogRead: ['admin'],
  notificationsRead: ['admin', 'manager', 'instructor', 'learner'],
  notificationsWrite: ['admin', 'manager', 'instructor', 'learner'],
  // Stage 27.17: rules that tell managers by themselves, their log and a run on demand.
  escalationManage: ['admin'],
  // Stage 27.18: the administrator edits workplace QR codes, the check map and its rules; any employee scans a code.
  workplacesManage: ['admin'],
  workplacesResolve: ['admin', 'manager', 'instructor', 'mentor', 'learner'],
  // PR 349: fixed role grants; custom permission sets are planned under DEC-CHKS-004.
  // A conduct grant still needs observerActionScope(), independently of manager read access.
  // PR 362: the four organization roles of the rights table build and edit checklists (whole organization,
  // owner decision 3 pending: nothing is narrowed to "own" checklists); the learner never does.
  checklistsRead: ['admin', 'manager', 'instructor', 'mentor'],
  checklistsCreate: ['admin', 'manager', 'instructor', 'mentor'],
  // PR 353: any role starts a free-access checklist for themselves only (service enforces the subject).
  checklistsStartFree: ['admin', 'manager', 'instructor', 'mentor', 'learner'],
  checklistInstancesRead: ['admin', 'manager', 'instructor', 'mentor', 'learner'],
  checklistInstancesCreate: ['admin', 'manager', 'instructor'],
  checklistItemResultsWrite: ['admin', 'manager', 'instructor', 'learner'],
  checklistReviewWrite: ['admin', 'manager', 'instructor', 'mentor'],
  checklistWorkplaceSettingsRead: ['admin', 'manager', 'instructor', 'mentor', 'learner'],
  checklistWorkplaceSettingsWrite: ['admin', 'manager', 'instructor', 'mentor'],
  // PR 365: who may be an observer (eligibility mode, roles, people) is an access setting and stays with the admin.
  checklistAccessSettingsWrite: ['admin'],
  // PR 366: only an administrator creates a checklist in, or switches one to, the free-access mode.
  checklistFreeAccessCreate: ['admin'],
  // PR 367: only an administrator deletes (and restores) finished results and manages organization templates.
  checklistResultsDelete: ['admin'],
  checklistTemplatesManage: ['admin'],
  checklistSessionsRead: ['admin', 'manager', 'instructor', 'mentor', 'learner'],
  checklistSessionsManage: ['admin', 'manager', 'instructor', 'mentor'],
  checklistSessionsImport: ['admin', 'manager', 'instructor', 'mentor'],
  checklistSessionsCreateOwn: ['instructor'],
  // PR 360: who may pick any observer when scheduling; the instructor stays pinned to themselves.
  checklistSessionsCreateAnyObserver: ['admin', 'manager', 'mentor'],
  checklistSessionsRunOwn: ['admin', 'manager', 'instructor', 'mentor', 'learner'],
  // PR 363: employee analytics and their exports; the manager is team-scoped, the other three see the whole organization.
  checklistManagerAnalyticsRead: ['admin', 'manager', 'instructor', 'mentor'],
  checklistScoreRecalculate: ['admin', 'manager', 'instructor', 'mentor'],
} as const satisfies Record<string, readonly UserRole[]>;

export function Roles(...roles: UserRole[]) {
  return SetMetadata(rolesMetadataKey, roles);
}

export function PublicAccess() {
  return SetMetadata(accessMetadataKey, 'public' satisfies EndpointAccess);
}

export function AuthenticatedAccess() {
  return SetMetadata(accessMetadataKey, 'authenticated' satisfies EndpointAccess);
}

export function isLearnerOnly(roles: readonly UserRole[]): boolean {
  return !roles.some((r) => r === 'admin' || r === 'manager' || r === 'instructor' || r === 'mentor');
}
