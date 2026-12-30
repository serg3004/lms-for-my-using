// The learning history of the demo organization: lesson progress of the assignments, the dates users joined, and the notices of the
// administrator. The dataset of the mockup keeps only the state of every assignment (done, in progress, overdue), so the history that
// gives the home page its numbers (started, completed in the last 30 days, new people, unread notices) is derived from it here, the same on every run.

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** The clock of the mockup (the dataset keeps it without a zone). */
function demoNow(data) {
  return Date.parse(`${data.fixedTime}Z`);
}

/**
 * The app lists people newest first, the mockup lists them as they are written in the data: the join dates follow that order.
 * The first thirteen joined during the last month (the mockup shows «+13 за 30 дней»), the others earlier.
 */
export function joinDates(data) {
  const now = demoNow(data);
  return new Map(data.users.map((user, index) => [user.id, new Date(now - (index < 13 ? index * 2.2 + 1 : index + 20) * DAY)]));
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

/** The five notices of «Уведомления» of the mockup: three unread ones and two that are already read. */
export function adminNotifications(data, demoId, organizationId, adminId) {
  const now = demoNow(data);
  const notices = [
    ['overdue', 'assignments_overdue', { department: 'Розничная сеть' }, '/admin/assignments', 2 * HOUR, false],
    ['completed', 'course_completed', { name: 'Данияр Серіков', courseTitle: 'Адаптация нового сотрудника' }, '/admin/results', 5 * HOUR, false],
    ['work', 'work_submitted', { courseTitle: 'Практическое задание' }, '/admin/reviews', 24 * HOUR, false],
    ['joined', 'invitation_accepted', { name: 'Иванова Мария' }, '/admin/users', 48 * HOUR, true],
    ['locked', 'login_locked', { failures: 3, count: 3, minutes: 5 }, '/admin/audit-log', 72 * HOUR, true],
  ];
  return notices.map(([key, type, payload, link, age, read]) => ({
    id: demoId('notification', `admin:${key}`),
    organizationId,
    userId: adminId,
    type,
    data: payload,
    link,
    readAt: read ? new Date(now - age + HOUR) : null,
    createdAt: new Date(now - age),
  }));
}

/** What the portal of the reference shows «Серіков Данияр»: the latest first, three of them not read yet. */
export function portalNotifications(data, demoId, organizationId) {
  const now = demoNow(data);
  const reader = data.users.find((user) => user.firstName === 'Данияр');
  if (!reader) return [];
  return [
    ['work', 'work_accepted', 'Работа с кассой и возвраты', HOUR, false],
    ['overdue', 'manager_overdue_reminder', 'Сервис и общение с клиентом', DAY, false],
    ['leadership', 'assignment_new', 'Основы лидерства для смены', 20 * DAY, false],
    ['service', 'assignment_new', 'Сервис и общение с клиентом', 22 * DAY, true],
    ['cash', 'assignment_new', 'Работа с кассой и возвраты', 66 * DAY, true],
  ].map(([key, type, courseTitle, age, read]) => ({
    id: demoId('notification', `portal:${key}`),
    organizationId,
    userId: demoId('user', reader.id),
    type,
    data: { courseTitle },
    link: '/learn/courses',
    readAt: read ? new Date(now - age + HOUR) : null,
    createdAt: new Date(now - age),
  }));
}

/** The four rules of «Уведомления и эскалации» of the mockup. */
export function escalationRules(data, demoId, organizationId, adminId) {
  const now = demoNow(data);
  return [
    ['overdue', 3, 'head', true],
    ['missed', 30, 'head', true],
    ['viol', 0, 'admin', true],
    ['cert', 30, 'user', false],
  ].map(([event, delay, recipient, enabled], index) => ({
    id: demoId('escalation-rule', event),
    organizationId,
    event,
    delay,
    recipient,
    channel: 'app',
    enabled,
    createdById: adminId,
    createdAt: new Date(now - (30 - index) * 24 * HOUR),
  }));
}

const SIGNED = 'Провёл инструктаж смены, лист подписан.';
const DONE = 'Выполнил по инструкции, фото приложено.';
const COUNTED = 'Провёл инвентаризацию стеллажа B, расхождений нет.';

// The works of «Проверка работ» of the reference: learner, course, kind, when sent, text, decision and score.
const WORKS = [
  ['u10', 'c3', 'photo', '2026-12-10T04:50:21.561Z', SIGNED, 'new', null],
  ['u11', 'c6', 'practical', '2026-12-12T12:15:10.216Z', DONE, 'new', null],
  ['u12', 'c3', 'practical', '2026-12-12T06:57:50.974Z', SIGNED, 'new', null],
  ['u13', 'c6', 'practical', '2026-12-14T16:06:29.394Z', DONE, 'new', null],
  ['u14', 'c7', 'workplace_check', '2026-12-12T05:25:36.008Z', COUNTED, 'new', null],
  ['u15', 'c2', 'practical', '2026-12-10T23:48:10.778Z', COUNTED, 'new', null],
  ['u16', 'c7', 'practical', '2026-12-13T22:02:41.105Z', SIGNED, 'new', null],
  ['u17', 'c4', 'practical', '2026-12-13T17:00:04.307Z', DONE, 'accepted', 80],
  ['u18', 'c4', 'practical', '2026-12-15T08:46:39.619Z', DONE, 'accepted', 80],
  ['u19', 'c3', 'photo', '2026-12-14T05:02:43.435Z', DONE, 'returned', 80],
];

export function workRows(data, demoId, organizationId, reviewerId) {
  const lessonOf = (course, kind) => data.lessons.find((l) => l.course === course && (l.type === 'work' ? 'workplace_check' : l.type) === kind);
  return WORKS.map(([user, course, kind, at, text, status, score], index) => {
    const lesson = lessonOf(course, kind);
    const decided = status !== 'new';
    return {
      id: demoId('work', `q${index}`),
      organizationId,
      courseId: demoId('course', course),
      lessonId: lesson ? demoId('lesson', lesson.id) : null,
      userId: demoId('user', user),
      kind,
      text,
      status,
      score,
      submittedAt: new Date(at),
      // The queue is shown in the order the works were added.
      createdAt: new Date(Date.UTC(2026, 11, 10, 0, 0, index)),
      reviewedById: decided ? reviewerId : null,
      reviewedAt: decided ? new Date(Date.parse(at) + 3_600_000) : null,
    };
  });
}
