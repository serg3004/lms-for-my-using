import { listAssignments } from '../shared/api/assignments.js';
import { getCourseCompletion, listMyCourses, listSelfEnrollment, type EnrollableCourse } from '../shared/api/courses.js';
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
  return (await loadPortalShelf()).mine;
}

/** The person's courses, and apart from them those they may enroll into themselves (stage 28.10). */
export async function loadPortalShelf(): Promise<{ mine: PortalCourse[]; open: EnrollableCourse[] }> {
  const [listed, assignments, offered] = await Promise.all([
    listMyCourses(),
    listAssignments({ page: 1, pageSize: 100 }).catch(() => ({ items: [] })),
    listSelfEnrollment().catch(() => []),
  ]);
  const open = Array.isArray(offered) ? offered : [];
  const openIds = new Set(open.map((course) => course.id));
  const courses = { items: listed.items.filter((course) => !openIds.has(course.id)) };
  const completions = await Promise.all(courses.items.map((course) => getCourseCompletion(course.id).catch(() => EMPTY)));
  const dueByCourse = new Map<string, string>();
  // Open assignments first: a finished one gives its date only when the course has no open one.
  const byOpenFirst = [...assignments.items].sort((a, b) => Number(a.status === 'completed') - Number(b.status === 'completed'));
  for (const assignment of byOpenFirst) {
    if (!assignment.dueAt) continue;
    const known = dueByCourse.get(assignment.courseId);
    if (!known || (assignment.status !== 'completed' && assignment.dueAt < known)) dueByCourse.set(assignment.courseId, assignment.dueAt);
  }
  const mine = mergeCourseProgress(courses.items, completions).map((course, index): PortalCourse => {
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
  return { mine, open };
}

/** The course to continue: not completed, furthest along; an overdue one wins a tie. */
export function pickContinueCourse(courses: readonly PortalCourse[]): PortalCourse | null {
  const open = courses.filter((course) => !course.isCompleted);
  return [...open].sort((a, b) => b.percentage - a.percentage || Number(b.status === 'overdue') - Number(a.status === 'overdue'))[0] ?? null;
}

export function averageProgress(courses: readonly PortalCourse[]): number {
  return courses.length ? Math.round(courses.reduce((sum, course) => sum + course.percentage, 0) / courses.length) : 0;
}
