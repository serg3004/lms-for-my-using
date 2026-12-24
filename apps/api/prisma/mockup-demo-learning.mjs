// The learning history of the demo organization: lesson progress of the assignments, the dates users joined, and the notices of the
// administrator. The dataset of the mockup keeps only the state of every assignment (done, in progress, overdue), so the history that
// gives the home page its numbers (started, completed in the last 30 days, new people, unread notices) is derived from it here, the same on every run.

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** The clock of the mockup (the dataset keeps it without a zone). */
function demoNow(data) {
  return Date.parse(`${data.fixedTime}Z`);
}

/** The newest dozen of people joined during the last month (the mockup shows «+13 за 30 дней»); the others keep their dates. */
export function joinDates(data) {
  const now = demoNow(data);
  const dates = new Map(data.users.map((u) => [u.id, new Date(u.createdAt)]));
  const newest = data.users.filter((u) => u.role !== 'admin').sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 12);
  newest.forEach((user, index) => dates.set(user.id, new Date(now - (index * 2.4 + 1) * DAY)));
  return dates;
}

function lessonsByCourse(data) {
  const byCourse = new Map();
  for (const lesson of data.lessons) byCourse.set(lesson.course, [...(byCourse.get(lesson.course) ?? []), lesson]);
  for (const list of byCourse.values()) list.sort((a, b) => a.order - b.order);
  return byCourse;
}

/** When a finished course was finished: the day of its certificate, else of the passed test, else a while after the assignment. */
function finishTimes(data) {
  const times = new Map();
  for (const result of data.results) if (result.passed) times.set(`${result.user}:${result.course}`, Date.parse(result.at));
  for (const certificate of data.certificates) times.set(`${certificate.user}:${certificate.course}`, Date.parse(certificate.at));
  return times;
}

/** One progress row per lesson that a person has finished or has begun. «Done» finishes every lesson, «in progress» and «overdue» finish the share the mockup shows. */
export function progressRows(data, demoId, organizationId) {
  const now = demoNow(data);
  const lessons = lessonsByCourse(data);
  const finished = finishTimes(data);
  const rows = [];
  for (const assignment of data.assignments) {
    const list = lessons.get(assignment.course) ?? [];
    const share = assignment.status === 'done' ? 100 : assignment.status === 'progress' || assignment.status === 'overdue' ? assignment.progress : 0;
    if (list.length === 0 || share <= 0) continue;
    const created = Date.parse(assignment.createdAt);
    // A person who has begun has finished at least one lesson (the bar of the page must not be empty) and never all of them (that would be «done»).
    const finishedCount = share >= 100 ? list.length : Math.min(list.length - 1, Math.max(1, Math.round((share / 100) * list.length)));
    const salt = Number.parseInt(assignment.id.replace(/\D/g, ''), 10) || 0;
    const reached = share >= 100
      ? Math.min(now, Math.max(finished.get(`${assignment.user}:${assignment.course}`) ?? created + 0.6 * (Date.parse(assignment.due) - created), created + 6 * HOUR))
      : created + ((salt % 7) + 3) / 10 * (now - created);
    list.slice(0, Math.min(list.length, finishedCount + 1)).forEach((lesson, index) => {
      const complete = index < finishedCount;
      const at = Math.min(now, Math.max(created + (index + 1) * HOUR, reached - (finishedCount - 1 - index) * 4 * HOUR));
      rows.push({
        id: demoId('progress', `${assignment.id}:${lesson.id}`),
        organizationId,
        courseId: demoId('course', assignment.course),
        lessonId: demoId('lesson', lesson.id),
        userId: demoId('user', assignment.user),
        status: complete ? 'completed' : 'in_progress',
        completedAt: complete ? new Date(at) : null,
        createdAt: new Date(at - (complete ? 20 * 60_000 : 0)),
        updatedAt: new Date(at),
      });
    });
  }
  return rows;
}

/** Three unread notices of the administrator about the assignments that are overdue the longest (the same thing as «Требует внимания» of the mockup). */
export function adminNotifications(data, demoId, organizationId, adminId) {
  const now = demoNow(data);
  const users = new Map(data.users.map((u) => [u.id, u]));
  const titles = new Map(data.courses.map((c) => [c.id, c.title]));
  const date = (value) => new Date(value).toISOString().slice(0, 10).split('-').reverse().join('.');
  return data.assignments
    .filter((a) => a.status === 'overdue')
    .sort((a, b) => a.due.localeCompare(b.due) || a.id.localeCompare(b.id))
    .slice(0, 3)
    .map((a, index) => ({
      id: demoId('notification', `admin:${a.id}`),
      organizationId,
      userId: adminId,
      type: 'escalation_overdue',
      data: { name: `${users.get(a.user)?.lastName} ${users.get(a.user)?.firstName}`, title: titles.get(a.course), date: date(a.due) },
      link: '/admin/assignments',
      readAt: null,
      createdAt: new Date(now - (index * 9 + 3) * HOUR),
    }));
}
