import { listAssignments } from '../shared/api/assignments.js';
import { getCourseCompletion, listCourses } from '../shared/api/courses.js';
import type { CourseCompletion, CourseSummary } from '../shared/api/types.js';

type CourseWithProgress = CourseSummary & {
  totalLessons: number;
  completedLessons: number;
  percentage: number;
  isCompleted: boolean;
};

export function mergeCourseProgress(
  courses: CourseSummary[],
  completions: ReadonlyArray<Pick<CourseCompletion, 'totalLessons' | 'completedLessons' | 'percentage' | 'isCompleted'>>,
): CourseWithProgress[] {
  return courses.map((course, index) => ({
    ...course,
    totalLessons: completions[index]!.totalLessons,
    completedLessons: completions[index]!.completedLessons,
    percentage: completions[index]!.percentage,
    isCompleted: completions[index]!.isCompleted,
  }));
}

export type PortalCourseStatus = 'progress' | 'overdue' | 'done';

export type PortalCourse = {
  id: string;
  title: string;
  description: string | null;
  percentage: number;
  completedLessons: number;
  totalLessons: number;
  isCompleted: boolean;
  dueAt: string | null;
  status: PortalCourseStatus;
  colorIndex: number;
};

const EMPTY: Pick<CourseCompletion, 'totalLessons' | 'completedLessons' | 'percentage' | 'isCompleted'> = { totalLessons: 0, completedLessons: 0, percentage: 0, isCompleted: false };

function courseStatus(isCompleted: boolean, dueAt: string | null, now = Date.now()): PortalCourseStatus {
  if (isCompleted) return 'done';
  return dueAt !== null && Date.parse(dueAt) < now ? 'overdue' : 'progress';
}

/** The courses of the signed-in person with their progress and the nearest due date of an assignment to them. */
export async function loadPortalCourses(): Promise<PortalCourse[]> {
  const [courses, assignments] = await Promise.all([
    listCourses({ page: 1, pageSize: 100 }),
    listAssignments({ page: 1, pageSize: 100 }).catch(() => ({ items: [] })),
  ]);
  const completions = await Promise.all(courses.items.map((course) => getCourseCompletion(course.id).catch(() => EMPTY)));
  const dueByCourse = new Map<string, string>();
  for (const assignment of assignments.items) {
    if (assignment.status === 'completed' || !assignment.dueAt) continue;
    const known = dueByCourse.get(assignment.courseId);
    if (!known || assignment.dueAt < known) dueByCourse.set(assignment.courseId, assignment.dueAt);
  }
  return mergeCourseProgress(courses.items, completions).map((course, index) => {
    const completion = course;
    const dueAt = dueByCourse.get(course.id) ?? null;
    return {
      id: course.id,
      title: course.title,
      description: course.description ?? null,
      percentage: completion.percentage,
      completedLessons: completion.completedLessons,
      totalLessons: completion.totalLessons,
      isCompleted: completion.isCompleted,
      dueAt,
      status: courseStatus(completion.isCompleted, dueAt),
      colorIndex: index,
    };
  });
}

/** The course to continue: not completed, furthest along; an overdue one wins a tie. */
export function pickContinueCourse(courses: readonly PortalCourse[]): PortalCourse | null {
  const open = courses.filter((course) => !course.isCompleted);
  return [...open].sort((a, b) => b.percentage - a.percentage || Number(b.status === 'overdue') - Number(a.status === 'overdue'))[0] ?? null;
}

export function averageProgress(courses: readonly PortalCourse[]): number {
  return courses.length ? Math.round(courses.reduce((sum, course) => sum + course.percentage, 0) / courses.length) : 0;
}
