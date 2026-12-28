import type { RightKey } from '@lms/shared/role-rights';

/**
 * Stage 28.9: which right of the screen «Роли и права» a route belongs to (`Controller.handler`). A route that is not
 * listed is not touched by the matrix: its policy in `roles.ts` decides alone.
 */
const routes: Partial<Record<RightKey, readonly string[]>> = {
  'dash.view': ['ReportsController.getAdminDashboard', 'ReportsController.getAdminHome'],
  'course.view': ['CoursesController.listCourses', 'CoursesController.listCourseSummaries', 'CoursesController.getCourse', 'CoursesController.listPrerequisites', 'CoursesController.getLockState', 'CoursesController.getCourseCompletion', 'CoursesController.listInstructors', 'CourseCoverController.getCoverFile'],
  'course.edit': ['CoursesController.setPrerequisites', 'CoursesController.createCourse', 'CoursesController.updateCourse', 'CoursesController.addInstructor', 'CoursesController.removeInstructor', 'CourseCoverController.uploadCover', 'CourseCoverController.removeCover'],
  'course.publish': ['CoursesController.updateCourseStatus'],
  'course.delete': ['CoursesController.deleteCourse'],
  'task.view': ['LessonsController.listLessons', 'LessonsController.getLesson', 'LessonsController.listAllLessons', 'LessonsController.lessonBoard'],
  'task.edit': ['LessonsController.createLesson', 'LessonsController.reorderLessons', 'LessonsController.updateLessonStatus', 'LessonsController.updateLesson'],
  'task.delete': ['LessonsController.deleteLesson'],
  'user.view': ['UsersController.listUsers', 'UsersController.getUser', 'UserFieldsController.forUsers'],
  'user.edit': ['UsersController.createUser', 'UsersController.createBulkUsers', 'UsersController.updateUser', 'UsersController.listInvitations', 'UsersController.resendInvitation', 'UsersController.resendInvitations', 'UsersController.revokeInvitation', 'UsersController.extendInvitation', 'UsersController.sendLink', 'UsersController.sendInvitationToTelegram', 'UsersController.resetUserPassword', 'UsersController.issueTemporaryPassword'],
  'user.status': ['UsersController.updateUserStatus'],
  'user.import': ['UsersController.importUsers'],
  'assign.view': ['AssignmentsController.listAssignments', 'AssignmentsController.getAssignment'],
  'assign.edit': ['AssignmentsController.createAssignment', 'AssignmentsController.updateAssignmentDue', 'AssignmentsController.sendReminders', 'AssignmentProgressController.recordProgress'],
  'assign.cancel': ['AssignmentsController.updateAssignmentStatus', 'AssignmentsController.deleteAssignment'],
  'res.view': ['AssessmentAttemptsController.listAttempts', 'AssessmentAttemptsController.listAssessmentResults', 'AssessmentAttemptsController.getAssessmentAnalytics', 'AssessmentAttemptsController.getAssessmentReport', 'AssessmentAttemptsController.getSurveyReport', 'AssessmentAttemptsController.getFeedbackReport', 'AssessmentAttemptsController.getAttempt', 'ReportsController.getProgress'],
  'res.export': ['ReportsController.getSummary', 'ReportsController.exportReport', 'ReportsController.exportCourseAnalytics', 'AssessmentAttemptsController.startAnalyticsExport', 'AssessmentAttemptsController.getAnalyticsExportStatus', 'AssessmentAttemptsController.downloadAnalyticsExport', 'AssessmentAttemptsController.exportSurveyReport'],
  'res.cert': ['CertificatesController.issueCertificate'],
  'an.build': ['AnalyticsController.build', 'AnalyticsController.listSaved', 'AnalyticsController.createSaved', 'AnalyticsController.deleteSaved'],
  'mat.view': ['CourseMaterialsController.listCourseMaterials', 'CourseMaterialsController.getCourseMaterial', 'CourseMaterialsController.getMaterialDownload', 'CourseMaterialsController.listMaterialLibrary', 'CourseMaterialsController.materialLibrarySummary', 'CourseMaterialsController.getMaterialUsage'],
  'mat.upload': ['CourseMaterialsController.initiateMultipartUpload', 'CourseMaterialsController.completeMultipartUpload', 'CourseMaterialsController.abortMultipartUpload', 'CourseMaterialsController.createLibraryMaterial', 'CourseMaterialsController.connectMaterial', 'CourseMaterialsController.disconnectMaterial', 'CourseMaterialsController.uploadMaterialFile', 'CourseMaterialsController.createCourseMaterial', 'CourseMaterialsController.updateCourseMaterialStatus', 'CourseMaterialsController.updateCourseMaterial'],
  'mat.delete': ['CourseMaterialsController.deleteMaterialFile', 'CourseMaterialsController.deleteCourseMaterial'],
  'studio.use': ['LongreadEntityController.list', 'LongreadEntityController.create', 'LongreadEntityController.get', 'LongreadEntityController.rename', 'LongreadEntityController.getDraft', 'LongreadEntityController.saveDraft', 'LongreadEntityController.preview', 'LongreadsController.getDraft', 'LongreadsController.saveDraft', 'LongreadsController.preview', 'AssessmentsController.listLibrary', 'AssessmentsController.createAssessment', 'AssessmentsController.getEditor', 'AssessmentsController.saveEditor'],
  'studio.publish': ['LongreadEntityController.publish', 'LongreadEntityController.unpublish', 'LongreadsController.publish', 'LongreadsController.unpublish', 'AssessmentsController.updateAssessmentStatus'],
  'set.org': ['DepartmentsController.createDepartment', 'DepartmentsController.updateDepartment', 'DepartmentsController.moveDepartment', 'DepartmentsController.archiveDepartment', 'DepartmentsController.restoreDepartment'],
  'set.roles': ['CustomRolesController.list', 'CustomRolesController.create', 'CustomRolesController.update', 'CustomRolesController.archive', 'CustomRolesController.assign', 'CustomRolesController.revoke', 'RoleRightsController.matrix', 'RoleRightsController.update', 'RoleRightsController.createRole', 'RoleRightsController.editRole', 'RoleRightsController.userRights'],
  'set.look': ['OrganizationsController.updateThemeSettings', 'OrganizationsController.resetThemeSettings', 'OrganizationsController.uploadLogo'],
  'set.security': ['OrganizationsController.updatePasswordPolicy'],
  'set.ai': ['AiController.settings', 'AiController.saveSettings', 'AiController.usage'],
};

export const rightRoutes: Readonly<Partial<Record<RightKey, readonly string[]>>> = routes;

const byRoute = new Map<string, RightKey>();
for (const [right, handlers] of Object.entries(routes)) for (const handler of handlers) byRoute.set(handler, right as RightKey);

/**
 * The right one request needs. Archiving a person («Удалять пользователей») goes through the same route as blocking, and
 * a bulk action is one route for moving, blocking and archiving, so the body decides for those two.
 */
export function rightOfRequest(route: string, body: unknown): RightKey | undefined {
  const asked = typeof body === 'object' && body !== null ? (body as { status?: unknown; action?: unknown }) : {};
  if (route === 'UsersController.updateUserStatus' && asked.status === 'archived') return 'user.delete';
  if (route === 'UsersController.runBulkAction') {
    return asked.action === 'archive' ? 'user.delete' : asked.action === 'suspend' || asked.action === 'activate' ? 'user.status' : 'user.edit';
  }
  return byRoute.get(route);
}

/** What a confirmation reads before blocking or archiving: either of the two rights opens it. */
const IMPACT_ROUTES = ['UsersController.getStatusImpact', 'UsersController.bulkImpact'];

/** The rights that may open one request; most routes belong to one. */
export function rightsOfRequest(route: string, body: unknown): RightKey[] {
  if (IMPACT_ROUTES.includes(route)) return ['user.status', 'user.delete'];
  const right = rightOfRequest(route, body);
  return right ? [right] : [];
}
