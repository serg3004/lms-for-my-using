const RISK_COMPLETION_THRESHOLD = 50;

/** What the team screen needs to know about a person besides their numbers. */
const standing = (user: { status: string; memberships?: Array<{ role: string }> }) => ({ learner: studies(user), invited: user.status === 'invited' });

/** «Моя команда» lists the people who study: active accounts, and invited ones that have not signed in yet, with no other role. */
const studies = (user: { status: string; memberships?: Array<{ role: string }> }) => (user.status === 'active' || user.status === 'invited') && (user.memberships ?? []).every((membership) => membership.role === 'learner');

type ProgressRow = { userId: string; courseId: string; lessonId: string | null; status: string };

/** Per person: the courses they started and the lessons they completed in each. */
export function tallyProgress(rows: ProgressRow[]) {
  const started = new Map<string, Set<string>>();
  const completed = new Map<string, Map<string, Set<string>>>();
  for (const row of rows) {
    const courses = started.get(row.userId) ?? new Set<string>();
    courses.add(row.courseId);
    started.set(row.userId, courses);

    if (row.status === 'completed') {
      const byCourse = completed.get(row.userId) ?? new Map<string, Set<string>>();
      const lessons = byCourse.get(row.courseId) ?? new Set<string>();
      lessons.add(row.lessonId as string);
      byCourse.set(row.courseId, lessons);
      completed.set(row.userId, byCourse);
    }
  }
  return { started, completed };
}

type AssignmentRow = { id: string; userId: string | null; groupId: string | null; status: string; dueAt: Date | null; course: { title: string }; group: { name: string } | null };
type Upcoming = { courseTitle: string; userId: string; dueAt: string };
type Overdue = { assignmentId: string; courseTitle: string; userId: string | null; groupId: string | null; groupName: string | null; dueAt: string };

const soonestFirst = (a: { dueAt: string }, b: { dueAt: string }) => (a.dueAt < b.dueAt ? -1 : 1);
const addOne = (counts: Map<string, number>, key: string) => counts.set(key, (counts.get(key) ?? 0) + 1);

/** The open assignments split into overdue ones and ones due within the window. */
export function tallyDeadlines(assignments: AssignmentRow[], now: Date, dueSoonAt: Date) {
  const overdueByUser = new Map<string, number>();
  let overdueCount = 0;
  let dueThisWeekCount = 0;
  const upcomingDeadlines: Upcoming[] = [];
  const overdueAssignments: Overdue[] = [];

  for (const assignment of assignments) {
    if (assignment.status === 'completed' || !assignment.dueAt) continue;

    if (assignment.dueAt < now) {
      overdueCount += 1;
      if (assignment.userId) addOne(overdueByUser, assignment.userId);
      overdueAssignments.push({
        assignmentId: assignment.id,
        courseTitle: assignment.course.title,
        userId: assignment.userId,
        groupId: assignment.groupId,
        groupName: assignment.group?.name ?? null,
        dueAt: assignment.dueAt.toISOString(),
      });
    } else if (assignment.dueAt <= dueSoonAt && assignment.userId) {
      dueThisWeekCount += 1;
      upcomingDeadlines.push({ courseTitle: assignment.course.title, userId: assignment.userId, dueAt: assignment.dueAt.toISOString() });
    }
  }
  upcomingDeadlines.sort(soonestFirst);
  overdueAssignments.sort(soonestFirst);
  return { overdueByUser, overdueCount, dueThisWeekCount, upcomingDeadlines, overdueAssignments };
}

type TeamUser = { id: string; firstName: string; lastName: string; email: string; status: string; memberships?: Array<{ role: string }> };
const percent = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

/** One row per team member with their completion, and the completion of the team as a whole. */
export function teamMembers(users: TeamUser[], progress: ReturnType<typeof tallyProgress>, totalLessonsByCourseId: Map<string, number>, overdueByUser: Map<string, number>) {
  let teamCompletedLessons = 0;
  let teamTotalLessons = 0;

  const members = users.map((user) => {
    const startedCourseIds = [...(progress.started.get(user.id) ?? new Set<string>())];
    const completedByCourse = progress.completed.get(user.id) ?? new Map<string, Set<string>>();

    let completedLessons = 0;
    let totalLessons = 0;
    for (const courseId of startedCourseIds) {
      completedLessons += completedByCourse.get(courseId)?.size ?? 0;
      totalLessons += totalLessonsByCourseId.get(courseId) ?? 0;
    }
    teamCompletedLessons += completedLessons;
    teamTotalLessons += totalLessons;

    const completionPercent = percent(completedLessons, totalLessons);
    const overdueCount = overdueByUser.get(user.id) ?? 0;
    const status: 'good' | 'risk' = completionPercent < RISK_COMPLETION_THRESHOLD || overdueCount > 0 ? 'risk' : 'good';

    return {
      userId: user.id,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email, ...standing(user),
      activeCoursesCount: startedCourseIds.length, overdueCount,
      completionPercent,
      status,
    };
  });

  return { members, completionRate: percent(teamCompletedLessons, teamTotalLessons) };
}
