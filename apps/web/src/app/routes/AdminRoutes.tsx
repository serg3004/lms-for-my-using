import { lazy } from 'react';
import { Navigate, Route } from 'react-router-dom';

const AdminAssessmentAnalyticsPage = lazy(() => import('../assessment-builder/AssessmentAnalyticsPage.js').then((m) => ({ default: m.AdminAssessmentAnalyticsPage })));
const AdminAttemptReportPage = lazy(() => import('../../features/assessment-attempt-report/AttemptReportPage.js').then((m) => ({ default: m.AdminAttemptReportPage })));
const ChecklistAnswerSetsPage = lazy(() => import('../ChecklistAnswerSetsPage.js').then((m) => ({ default: m.ChecklistAnswerSetsPage })));

const ChecklistScalesPage = lazy(() => import('../ChecklistScalesPage.js').then((m) => ({ default: m.ChecklistScalesPage })));

const AdminLongreadsPage = lazy(() => import('../AdminLongreadsPage.js').then((m) => ({ default: m.AdminLongreadsPage })));
const AdminLongreadsAnalyticsPage = lazy(() => import('../AdminLongreadsAnalyticsPage.js').then((m) => ({ default: m.AdminLongreadsAnalyticsPage })));
const LongreadAnalyticsPage = lazy(() => import('../LongreadAnalyticsPage.js').then((m) => ({ default: m.LongreadAnalyticsPage })));
const LongreadEditorPage = lazy(() => import('../LongreadEditorPage.js').then((m) => ({ default: m.LongreadEditorPage })));

const AssessmentEditorPage = lazy(() => import('../assessment-builder/AssessmentEditorPage.js').then((m) => ({ default: m.AssessmentEditorPage })));
const AdminAssessmentBuilderPage = lazy(() => import('../AdminAssessmentBuilderPage.js').then((m) => ({ default: m.AdminAssessmentBuilderPage })));
const AdminAssignmentCompletionPage = lazy(() => import('../AdminAssignmentCompletionPage.js').then((m) => ({ default: m.AdminAssignmentCompletionPage })));
const AdminWhatsNewPage = lazy(() => import('../AdminWhatsNewPage.js').then((m) => ({ default: m.AdminWhatsNewPage })));
const AdminAuditLogPage = lazy(() => import('../AdminAuditLogPage.js').then((m) => ({ default: m.AdminAuditLogPage })));
const AdminChecklistsPage = lazy(() => import('../AdminChecklistsPage.js').then((m) => ({ default: m.AdminChecklistsPage })));
const AdminChecklistSessionsPage = lazy(() => import('../AdminChecklistSessionsPage.js').then((m) => ({ default: m.AdminChecklistSessionsPage })));
const AdminChecklistSessionReportPage = lazy(() => import('../AdminChecklistSessionReportPage.js').then((m) => ({ default: m.AdminChecklistSessionReportPage })));
const AdminCourseBuilderPage = lazy(() => import('../AdminCourseBuilderPage.js').then((m) => ({ default: m.AdminCourseBuilderPage })));
const AdminCertificatesPage = lazy(() => import('../AdminCertificatesPage.js').then((m) => ({ default: m.AdminCertificatesPage })));
const AdminCoursesPage = lazy(() => import('../AdminCoursesPage.js').then((m) => ({ default: m.AdminCoursesPage })));
const AdminCustomRolesPage = lazy(() => import('../AdminCustomRolesPage.js').then((m) => ({ default: m.AdminCustomRolesPage })));
const AdminDashboardPage = lazy(() => import('../AdminDashboardPage.js').then((m) => ({ default: m.AdminDashboardPage })));
const AdminDepartmentsPage = lazy(() => import('../AdminDepartmentsPage.js').then((m) => ({ default: m.AdminDepartmentsPage })));
const AdminOrgStructureToolsPage = lazy(() => import('../AdminOrgStructureToolsPage.js').then((m) => ({ default: m.AdminOrgStructureToolsPage })));
const AdminDepartmentUsersPage = lazy(() => import('../AdminDepartmentUsersPage.js').then((m) => ({ default: m.AdminDepartmentUsersPage })));
const AdminGroupsPage = lazy(() => import('../AdminGroupsPage.js').then((m) => ({ default: m.AdminGroupsPage })));
const AdminLessonsPage = lazy(() => import('../AdminLessonsPage.js').then((m) => ({ default: m.AdminLessonsPage })));
const AdminMaterialLibraryPage = lazy(() => import('../AdminMaterialLibraryPage.js').then((m) => ({ default: m.AdminMaterialLibraryPage })));
const AdminMaterialProjectsPage = lazy(() => import('../AdminMaterialProjectsPage.js').then((m) => ({ default: m.AdminMaterialProjectsPage })));
const AdminMaterialsPage = lazy(() => import('../AdminMaterialsPage.js').then((m) => ({ default: m.AdminMaterialsPage })));
const AdminPositionCoursesPage = lazy(() => import('../AdminPositionCoursesPage.js').then((m) => ({ default: m.AdminPositionCoursesPage })));
const AdminAssignmentRulesPage = lazy(() => import('../AdminAssignmentRulesPage.js').then((m) => ({ default: m.AdminAssignmentRulesPage })));
const AdminCompetenciesPage = lazy(() => import('../AdminCompetenciesPage.js').then((m) => ({ default: m.AdminCompetenciesPage })));
const AdminPositionsPage = lazy(() => import('../AdminPositionsPage.js').then((m) => ({ default: m.AdminPositionsPage })));
const AdminAnalyticsPage = lazy(() => import('../AdminAnalyticsPage.js').then((m) => ({ default: m.AdminAnalyticsPage })));
const AdminNotificationsPage = lazy(() => import('../AdminNotificationsPage.js').then((m) => ({ default: m.AdminNotificationsPage })));
const AdminEscalationPage = lazy(() => import('../AdminEscalationPage.js').then((m) => ({ default: m.AdminEscalationPage })));
const AdminSpacesPage = lazy(() => import('../AdminSpacesPage.js').then((m) => ({ default: m.AdminSpacesPage })));
const AdminWorkplacesPage = lazy(() => import('../AdminWorkplacesPage.js').then((m) => ({ default: m.AdminWorkplacesPage })));
const AdminGeoMapPage = lazy(() => import('../AdminGeoMapPage.js').then((m) => ({ default: m.AdminGeoMapPage })));
const AdminBiPage = lazy(() => import('../AdminBiPage.js').then((m) => ({ default: m.AdminBiPage })));
const AdminReportsPage = lazy(() => import('../AdminReportsPage.js').then((m) => ({ default: m.AdminReportsPage })));
const AdminReviewsPage = lazy(() => import('../ReviewQueuePage.js').then((m) => ({ default: m.AdminReviewsPage })));
const AdminResultsCertificatesPage = lazy(() => import('../AdminResultsCertificatesPage.js').then((m) => ({ default: m.AdminResultsCertificatesPage })));
const AdminUserLoginsPage = lazy(() => import('../AdminUserLoginsPage.js').then((m) => ({ default: m.AdminUserLoginsPage })));
const AdminUserFieldsPage = lazy(() => import('../AdminUserFieldsPage.js').then((m) => ({ default: m.AdminUserFieldsPage })));
const AdminUsersImportPage = lazy(() => import('../AdminUsersImportPage.js').then((m) => ({ default: m.AdminUsersImportPage })));
const AdminAiPage = lazy(() => import('../AdminAiPage.js').then((m) => ({ default: m.AdminAiPage })));
const AdminPasswordPolicyPage = lazy(() => import('../AdminPasswordPolicyPage.js').then((m) => ({ default: m.AdminPasswordPolicyPage })));
const AdminSecurityPage = lazy(() => import('../AdminSecurityPage.js').then((m) => ({ default: m.AdminSecurityPage })));
const AdminRolesPage = lazy(() => import('../AdminRolesPage.js').then((m) => ({ default: m.AdminRolesPage })));
const AdminThemeSettingsPage = lazy(() => import('../AdminThemeSettingsPage.js').then((m) => ({ default: m.AdminThemeSettingsPage })));
const AdminEmployeeCardPage = lazy(() => import('../AdminEmployeeCardPage.js').then((m) => ({ default: m.AdminEmployeeCardPage })));
const AdminTeamPage = lazy(() => import('../AdminTeamPage.js').then((m) => ({ default: m.AdminTeamPage })));
const AdminBadgePage = lazy(() => import('../AdminBadgePage.js').then((m) => ({ default: m.AdminBadgePage })));
const AdminUsersPage = lazy(() => import('../AdminUsersPage.js').then((m) => ({ default: m.AdminUsersPage })));

const AdminSheetAnalyticsPage = lazy(() => import('../SheetAnalyticsPage.js').then((m) => ({ default: m.AdminSheetAnalyticsPage })));
const AdminCourseAnalyticsPage = lazy(() => import('../CourseAnalyticsPages.js').then((m) => ({ default: m.AdminCourseAnalyticsPage })));
const AdminChecklistAnalyticsPage = lazy(() => import('../AdminChecklistAnalyticsPage.js').then((m) => ({ default: m.AdminChecklistAnalyticsPage })));

/** Stage 28.4: the people of the organization: the list, the card, the team, the badge and the import. */
function peopleRoutes() {
  return <>
    <Route path="/admin/users" element={<AdminUsersPage />} />
    <Route path="/admin/employee-card" element={<AdminEmployeeCardPage />} />
    <Route path="/admin/team" element={<AdminTeamPage />} />
    <Route path="/admin/badge" element={<AdminBadgePage />} />
    <Route path="/admin/users/import" element={<AdminUsersImportPage />} />
  </>;
}

export function AdminRoutes() {
  return <>
    {peopleRoutes()}
    <Route path="/admin/checklists/answer-sets" element={<ChecklistAnswerSetsPage />} />
    <Route path="/admin/checklists/answer-sets/:setId" element={<ChecklistAnswerSetsPage />} />
    <Route path="/admin/checklists/scales" element={<ChecklistScalesPage />} />
    <Route path="/admin/checklists/scales/:scaleId" element={<ChecklistScalesPage />} />
    <Route path="/admin" element={<AdminDashboardPage />} />
    <Route path="/admin/user-fields" element={<AdminUserFieldsPage />} />
    <Route path="/admin/users/:userId/logins" element={<AdminUserLoginsPage />} />
    <Route path="/admin/roles" element={<AdminRolesPage />} />
    <Route path="/admin/custom-roles" element={<AdminCustomRolesPage />} />
    <Route path="/admin/groups" element={<AdminGroupsPage />} />
    <Route path="/admin/departments" element={<AdminDepartmentsPage />} />
    <Route path="/admin/org-structure-tools" element={<AdminOrgStructureToolsPage />} />
    <Route path="/admin/departments/:id/users" element={<AdminDepartmentUsersPage />} />
    <Route path="/admin/competencies" element={<AdminCompetenciesPage />} />
    <Route path="/admin/positions" element={<AdminPositionsPage />} />
    <Route path="/admin/assignment-rules" element={<AdminAssignmentRulesPage />} />
    <Route path="/admin/position-courses" element={<AdminPositionCoursesPage />} />
    <Route path="/admin/appearance" element={<AdminThemeSettingsPage />} />
    <Route path="/admin/ai" element={<AdminAiPage />} />
    <Route path="/admin/password-policy" element={<AdminPasswordPolicyPage />} />
    <Route path="/admin/security" element={<AdminSecurityPage />} />
    <Route path="/admin/audit-log" element={<AdminAuditLogPage />} />
    <Route path="/admin/whats-new" element={<AdminWhatsNewPage />} />
    <Route path="/admin/courses" element={<AdminCoursesPage />} />
    <Route path="/admin/certificates" element={<AdminCertificatesPage />} />
    <Route path="/admin/courses/:courseId" element={<AdminCourseBuilderPage />} />
    <Route path="/admin/lessons/:id/longread" element={<LongreadEditorPage />} />
    <Route path="/admin/longreads" element={<AdminLongreadsPage />} />
    <Route path="/admin/longreads/analytics" element={<AdminLongreadsAnalyticsPage />} />
    <Route path="/admin/longreads/:id" element={<LongreadEditorPage />} />
    <Route path="/admin/longreads/:id/analytics" element={<LongreadAnalyticsPage />} />
    <Route path="/admin/lessons" element={<AdminLessonsPage />} />
    <Route path="/admin/materials" element={<AdminMaterialLibraryPage />} /><Route path="/admin/course-materials" element={<AdminMaterialsPage />} />
    <Route path="/admin/material-projects" element={<AdminMaterialProjectsPage />} />
    <Route path="/admin/material-library" element={<Navigate replace to="/admin/materials" />} />
    <Route path="/admin/assessments/analytics" element={<AdminAssessmentAnalyticsPage />} />
    <Route path="/admin/assessments/analytics/:assessmentId" element={<AdminAssessmentAnalyticsPage />} />
    <Route path="/admin/assessments/attempts/:attemptId" element={<AdminAttemptReportPage />} />
    <Route path="/admin/assessments" element={<AdminAssessmentBuilderPage />} />
    <Route path="/admin/assessments/new" element={<AssessmentEditorPage />} />
    <Route path="/admin/assessments/:assessmentId/edit" element={<AssessmentEditorPage />} />
    <Route path="/admin/checklists" element={<AdminChecklistsPage />} />
    <Route path="/admin/checklists/analytics" element={<AdminChecklistAnalyticsPage />} />
    <Route path="/admin/checklists/sheet-analytics" element={<AdminSheetAnalyticsPage />} />
    <Route path="/admin/checklists/sheet-analytics/:checklistId" element={<AdminSheetAnalyticsPage />} />
    <Route path="/admin/checklists/sessions" element={<AdminChecklistSessionsPage />} />
    <Route path="/admin/checklists/sessions/:id" element={<AdminChecklistSessionReportPage />} />
    <Route path="/admin/assignments" element={<AdminAssignmentCompletionPage />} />
    <Route path="/admin/results/courses/*" element={<AdminCourseAnalyticsPage />} />
    <Route path="/admin/results" element={<AdminResultsCertificatesPage />} />
    <Route path="/admin/reviews" element={<AdminReviewsPage />} />
    <Route path="/admin/analytics" element={<AdminAnalyticsPage />} />
    <Route path="/admin/reports" element={<AdminReportsPage />} />
    <Route path="/admin/bi" element={<AdminBiPage />} />
    <Route path="/admin/notifications" element={<AdminNotificationsPage />} />
    <Route path="/admin/escalation" element={<AdminEscalationPage />} />
    <Route path="/admin/workplaces" element={<AdminWorkplacesPage />} />
    <Route path="/admin/spaces" element={<AdminSpacesPage />} />
    <Route path="/admin/geo-map" element={<AdminGeoMapPage />} />
  </>;
}
