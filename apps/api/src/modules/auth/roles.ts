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
  // Stage 28.4 (owner decision 2026-12-26): the instructor and the mentor see the people, as in the reference. They change nothing.
  usersRead: ['admin', 'manager', 'instructor', 'mentor'],
  usersCreate: ['admin', 'manager'],
  usersImport: ['admin', 'manager'],
  usersUpdate: ['admin', 'manager'],
  usersDeactivate: ['admin', 'manager'],
  usersResetPassword: ['admin', 'manager'],
  /** Plan 28.17: exporting and erasing everything about a person is the administrator's alone. */
  usersPersonalData: ['admin'],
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
  coursesRead: ['admin', 'manager', 'instructor', 'mentor', 'learner'],
  coursesCreate: ['admin', 'instructor'],
  longreadRulesManage: ['admin', 'manager'],
  longreadCatalogManage: ['admin'],
  lessonsRead: ['admin', 'manager', 'instructor', 'mentor', 'learner'],
  lessonsReadAll: ['admin'],
  // Stage 28.3: the list and the board of tasks; an instructor gets the lessons of their own courses there.
  lessonsBoardRead: ['admin', 'manager', 'instructor', 'mentor'],
  lessonsCreate: ['admin', 'instructor'],
  courseMaterialsRead: ['admin', 'manager', 'instructor', 'mentor', 'learner'],
  courseMaterialsCreate: ['admin', 'instructor'],
  // Stage 28.3: looking through the library of materials; adding and changing stays with `courseMaterialsCreate`.
  materialLibraryRead: ['admin', 'manager', 'instructor', 'mentor'],
  assignmentsRead: ['admin', 'manager', 'instructor', 'mentor', 'learner'],
  assignmentsCreate: ['admin', 'manager', 'instructor'],
  progressRead: ['admin', 'manager', 'instructor', 'mentor', 'learner'],
  progressCreate: ['admin', 'manager', 'instructor', 'learner'],
  // Stage 28.5: practical work of lessons — anybody sends their own; the reviewers of the reference see «Проверка работ».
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
  /** Reminding the overdue people of the team. */
  managerTeamSummaryRead: ['admin', 'manager'],
  // Stage 28.4: reading «Моя команда» and the card of a person.
  teamSummaryView: ['admin', 'manager', 'instructor', 'mentor'],
  employeeCardRead: ['admin', 'manager', 'instructor', 'mentor'],
  // Stage 28.2: the numbers of «Единый дашборд» (no people in them); the files and the key of a BI tool stay with the administrator.
  biSummaryRead: ['admin', 'manager', 'instructor', 'mentor'],
  reportsRead: ['admin', 'manager'],
  // Stage 28.6: reading the analytics dashboard and the analysis of progress; the rows stay inside the viewer's own scope.
  analyticsRead: ['admin', 'manager', 'instructor', 'mentor'],
  // PR 479: the two reports that used literal role lists; named so that the permission catalog can map them.
  adminDashboardRead: ['admin'],
  // Stage 28.3: reading «Учебные материалы»; the role inside a project still decides what is seen.
  materialProjectsRead: ['admin', 'manager', 'instructor', 'mentor'],
  courseAnalyticsRead: ['admin', 'manager', 'instructor'],
  learnerDashboardRead: ['admin', 'manager', 'instructor', 'learner'],
  auditLogRead: ['admin'],
  /** Stage 28.20: failed background work is seen and re-run by the administrator only. */
  backgroundJobs: ['admin'],
  // PR 603, stage 28.10: "What's new" is read by the staff, as in the reference.
  changelogRead: ['admin', 'manager', 'instructor', 'mentor'],
  notificationsRead: ['admin', 'manager', 'instructor', 'mentor', 'learner'],
  notificationsWrite: ['admin', 'manager', 'instructor', 'mentor', 'learner'],
  // Stage 27.17: rules that tell managers by themselves, their log and a run on demand.
  escalationManage: ['admin'],
  // Stage 27.18: the administrator edits workplace QR codes, the check map and its rules; any employee scans a code.
  workplacesManage: ['admin'],
  // Stage 28.7: the reference shows the list of codes to the whole staff, who can look and print but change nothing.
  workplacesRead: ['admin', 'manager', 'instructor', 'mentor'],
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
