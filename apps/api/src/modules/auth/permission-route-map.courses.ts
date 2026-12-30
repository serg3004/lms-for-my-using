import type { PermissionActionKey } from '@lms/shared/permission-catalog';

/** The catalog actions of the course cover, self-enrolment, ratings, questions, extra attempts and the portal lists (kept apart so `permission-route-map.ts` stays short). */
export const courseRoutes: Readonly<Record<string, readonly PermissionActionKey[]>> = {
  'AssessmentAttemptsController.grantExtraAttempt': ['assessment.author'],
  'CourseCoverController.getCoverFile': ['course.read'],
  'CourseCoverController.removeCover': ['course.edit'],
  'CourseCoverController.uploadCover': ['course.edit'],
  'CourseFeedbackController.answer': ['course.edit'],
  'CourseFeedbackController.ask': ['course.read'],
  'CourseFeedbackController.overview': ['course.edit'],
  'CourseFeedbackController.questions': ['course.read'],
  'CourseFeedbackController.rate': ['course.read'],
  'CourseFeedbackController.rating': ['course.read'],
  'CoursesController.enrollSelf': ['course.read'],
  'CoursesController.selfEnrollmentCatalog': ['course.read'],
  'MyCoursesController.list': ['course.read'],
  'OpenMaterialsController.download': ['material.read'],
  'OpenMaterialsController.list': ['material.read'],
};
