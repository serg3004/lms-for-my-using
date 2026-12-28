import type { CourseSummary } from '../../shared/api/types.js';
import { CourseConditions } from '../course-cover/CourseConditions.js';
import { CourseFeedbackPanel } from './CourseFeedbackPanel.js';

/** Under the form of a course in the builder: its conditions, and what learners ask and say about it. */
export function CourseExtras({ course }: { course: CourseSummary }) {
  return (
    <>
      <CourseConditions courseId={course.id} strictOrder={course.strictOrder ?? false} certValidMonths={course.certValidMonths ?? null} selfEnrollment={course.selfEnrollmentEnabled ?? false} />
      <CourseFeedbackPanel courseId={course.id} />
    </>
  );
}
