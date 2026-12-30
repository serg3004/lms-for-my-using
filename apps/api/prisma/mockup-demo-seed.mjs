import { createHash, scryptSync } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { seedChecksAndReports } from './mockup-demo-checks.mjs';
import { adminNotifications, portalNotifications, escalationRules, joinDates, progressRows, workRows } from './mockup-demo-learning.mjs';
import { seedOrganization } from './mockup-demo-org.mjs';
import { seedStudio } from './mockup-demo-studio.mjs';

// Demo dataset that repeats the data of the admin mockup (stage 26, PR 646).
// It lives in its OWN organization so it never touches the working data or the
// `demo-company` seed. It runs only through scripts/mockup-demo-seed.ts, which
// needs explicit flags. Source of the data: prisma/mockup-demo-data.json,
// exported from the mockup by scripts/admin-mockup-snapshots.mjs (section demo).

const TRANSLIT = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya' };
const titleSlug = (title) => [...String(title).toLowerCase()].map((ch) => TRANSLIT[ch] ?? ch).join('').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);

const dataUrl = new URL('./mockup-demo-data.json', import.meta.url);
const demoPassword = 'Demo1234!';
const passwordSalt = 'mockup-demo-salt-2026';

export const MOCKUP_DEMO_ORG_SLUG = 'learnspace-demo';

/** Stable UUID (sha-256) from a kind and an id of the mockup. */
export function demoId(kind, key) {
  const h = createHash('sha256').update(`mockup-demo:${kind}:${key}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export function loadMockupDemoData() {
  return JSON.parse(readFileSync(dataUrl, 'utf8'));
}

const USER_STATUS = { active: 'active', pending: 'invited', inactive: 'suspended' };
const ASSIGNMENT_STATUS = { done: 'completed', cancelled: 'cancelled' };
const MIME_OF_TYPE = {
  pdf: 'application/pdf', doc: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xls: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', img: 'image/png', video: 'video/mp4', zip: 'application/zip',
};
const COVER_BY_INDEX = ['purple', 'blue', 'green', 'orange', 'pink', 'violet', 'teal', 'red'];

function slugOf(text, fallback) {
  const s = String(text).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return s || fallback;
}

export async function seedMockupDemo(prisma) {
  const data = loadMockupDemoData();
  const org = demoId('org', 'main');
  const hash = `scrypt:${passwordSalt}:${scryptSync(demoPassword, passwordSalt, 64).toString('hex')}`;
  const at = (v) => (v ? new Date(v) : undefined);
  const joined = joinDates(data);

  await prisma.organization.createMany({
    data: [{ id: org, name: data.organization.name, slug: data.organization.slug, status: 'active', plan: 'enterprise', spaceColor: '#4f46e5', longreadEnabled: true,
      // The password rules of the reference. Two-step sign-in by role is left off: the demo accounts sign in with a password only.
      passwordRequireUpper: true, passwordRequireLower: true, passwordMaxAgeDays: 90, passwordHistoryCount: 5, sessionIdleMinutes: 30 }],
    skipDuplicates: true,
  });

  const admin = demoId('user', data.users.find((u) => u.role === 'admin')?.id ?? data.users[0].id);

  // Users and roles
  await prisma.user.createMany({
    data: data.users.map((u) => ({
      id: demoId('user', u.id),
      organizationId: org,
      email: u.email,
      passwordHash: hash,
      firstName: u.firstName,
      lastName: u.lastName,
      middleName: u.middleName ?? null,
      position: u.position ?? null,
      phone: u.phone ?? null,
      status: USER_STATUS[u.status] ?? 'active',
      lastLoginAt: at(u.lastLoginAt),
      createdAt: joined.get(u.id),
      // Passwords expire after 90 days: count from the moment of loading, so the demo accounts stay usable.
      passwordChangedAt: new Date(),
    })),
    skipDuplicates: true,
  });
  // Stage 27.21: the demo organization is the first space of its own account; the demo administrator is the account owner.
  const account = demoId('account', 'main');
  const owner = demoId('account-owner', 'main');
  await prisma.account.createMany({ data: [{ id: account, name: data.organization.name }], skipDuplicates: true });
  await prisma.accountIdentity.createMany({ data: [{ id: owner, accountId: account, isOwner: true }], skipDuplicates: true });
  await prisma.organization.updateMany({ where: { id: org, accountId: null }, data: { accountId: account } });
  await prisma.user.updateMany({ where: { id: admin, accountIdentityId: null }, data: { accountIdentityId: owner } });
  await prisma.membership.createMany({
    data: data.users.flatMap((u) => (u.roles?.length ? u.roles : [u.role]).map((role) => ({
      id: demoId('membership', `${u.id}:${role}`),
      organizationId: org,
      userId: demoId('user', u.id),
      role,
      assignedBy: admin,
    }))),
    skipDuplicates: true,
  });

  // Departments (one type), positions, groups
  await prisma.departmentType.createMany({
    data: [{ id: demoId('deptype', 'unit'), organizationId: org, code: 'unit', name: 'Подразделение' }],
    skipDuplicates: true,
  });
  await prisma.department.createMany({
    data: data.departments.map((d, i) => ({
      id: demoId('dept', d.id),
      organizationId: org,
      departmentTypeId: demoId('deptype', 'unit'),
      name: d.name,
      code: d.id,
      sortOrder: i,
    })),
    skipDuplicates: true,
  });
  // parents are set after all rows exist
  for (const d of data.departments.filter((x) => x.parent)) {
    await prisma.department.update({ where: { id: demoId('dept', d.id) }, data: { parentId: demoId('dept', d.parent) } });
  }
  await prisma.position.createMany({
    data: data.positions.map((p) => ({ id: demoId('pos', p.id), organizationId: org, code: p.id, title: p.name })),
    skipDuplicates: true,
  });
  const posByTitle = new Map(data.positions.map((p) => [p.name, p.id]));
  await prisma.departmentMembership.createMany({
    data: data.users.filter((u) => u.department).map((u) => ({
      id: demoId('dmem', u.id),
      organizationId: org,
      departmentId: demoId('dept', u.department),
      userId: demoId('user', u.id),
      positionId: posByTitle.has(u.position) ? demoId('pos', posByTitle.get(u.position)) : null,
      isPrimary: true,
    })),
    skipDuplicates: true,
  });
  await prisma.group.createMany({
    data: data.groups.map((g) => ({ id: demoId('group', g.id), organizationId: org, name: g.name, slug: slugOf(g.id, g.id), status: 'active' })),
    skipDuplicates: true,
  });
  await prisma.groupMember.createMany({
    data: data.users.flatMap((u) => (u.groups ?? []).map((g) => ({
      groupId: demoId('group', g), userId: demoId('user', u.id), organizationId: org,
    }))),
    skipDuplicates: true,
  });

  // Course folders, courses, lessons
  const folderId = (name) => demoId('folder', `course:${name}`);
  await prisma.libraryFolder.createMany({
    data: (data.folders.courses ?? []).map((name, i) => ({
      id: folderId(name), organizationId: org, scope: 'course', name, color: 'orange', createdBy: admin, createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, i)),
    })),
    skipDuplicates: true,
  });
  await prisma.course.createMany({
    data: data.courses.map((c, index) => ({
      id: demoId('course', c.id),
      // The app lists courses newest first: this keeps the order of the mockup data.
      createdAt: new Date(Date.UTC(2026, 0, 2) - index * 60_000),
      organizationId: org,
      title: c.title,
      slug: `course-${c.id}`,
      description: c.description ?? null,
      status: c.status,
      folderId: c.folder && data.folders.courses.includes(c.folder) ? folderId(c.folder) : null,
      color: COVER_BY_INDEX[c.color % COVER_BY_INDEX.length],
      certValidMonths: certMonthsOf(c) || null,
      updatedAt: at(c.updatedAt),
    })),
    skipDuplicates: true,
  });
  // A short change history for the first courses (the «История изменений» window): who did what and when.
  const HISTORY_VERBS = ['created', 'updated', 'attached', 'updated', 'published', 'updated', 'attached', 'updated', 'created', 'updated', 'published', 'updated', 'archived', 'restored', 'updated'];
  // The first course has the five entries the reference shows for it, word for word: an action the history window has no
  // words of its own for shows the stored text, and the audit log still has a label for it.
  const FIRST_COURSE_HISTORY = [
    ['u1', 'Добавил пользователя', 1796756486834], ['u1', 'Назначил курс', 1796621940323], ['u5', 'Изменил настройки', 1796586721036],
    ['u2', 'Вход в систему', 1796220466247], ['u1', 'Изменил роль пользователя', 1796157280364],
  ];
  await prisma.auditLog.createMany({
    data: FIRST_COURSE_HISTORY.map(([who, summary, time], i) => ({
      id: demoId('audit', `course-${data.courses[0].id}-${i}`), organizationId: org, actorId: demoId('user', who),
      action: 'membership.assigned', targetType: 'course', targetId: demoId('course', data.courses[0].id), summary, createdAt: new Date(time),
    })),
    skipDuplicates: true,
  });
  await prisma.auditLog.createMany({
    data: data.courses.slice(1).flatMap((c, ci) => HISTORY_VERBS.map((verb, i) => ({
      id: demoId('audit', `course-${c.id}-${i}`), organizationId: org, actorId: demoId('user', data.users[(i + ci) % Math.min(data.users.length, 6)].id),
      action: `course.${verb}`, targetType: 'course', targetId: demoId('course', c.id), summary: `Course ${verb}`,
      createdAt: new Date(Date.UTC(2026, 11, 14, 10, 22) - i * 31 * 3600 * 1000 - (ci + 1) * 3600 * 1000),
    }))),
    skipDuplicates: true,
  });
  // «Основы лидерства для смены» opens only after «Сервис и общение с клиентом»: the window «Курс пока закрыт» of the reference has something to show.
  await prisma.coursePrerequisite.createMany({
    data: [{ id: demoId('prerequisite', 'c6-c4'), organizationId: org, courseId: demoId('course', 'c6'), requiredCourseId: demoId('course', 'c4') }],
    skipDuplicates: true,
  });
  await prisma.courseInstructor.createMany({
    data: data.courses.flatMap((c) => (c.instructors ?? []).map((u) => ({
      courseId: demoId('course', c.id), instructorId: demoId('user', u), organizationId: org,
    }))),
    skipDuplicates: true,
  });
  // Task folders (the task list keeps its own tree) and material folders
  const taskFolderId = (name) => demoId('folder', `lesson:${name}`);
  await prisma.libraryFolder.createMany({
    data: (data.folders.tasks ?? []).map((name, i) => ({
      id: taskFolderId(name), organizationId: org, scope: 'lesson', name, color: 'orange', createdBy: admin, createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, i)),
    })),
    skipDuplicates: true,
  });
  const materialFolderId = (name) => demoId('folder', `material:${name}`);
  await prisma.libraryFolder.createMany({
    data: (data.folders.materials ?? []).map((name, i) => ({
      id: materialFolderId(name), organizationId: org, scope: 'material', name, color: 'orange', createdBy: admin, createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, i)),
    })),
    skipDuplicates: true,
  });
  await prisma.lesson.createMany({
    data: data.lessons.map((l, i) => ({
      id: demoId('lesson', l.id),
      createdAt: new Date(Date.UTC(2026, 0, 1, 12, 0, 0) - i * 1000),
      organizationId: org,
      courseId: demoId('course', l.course),
      title: l.title,
      slug: titleSlug(l.title) || `lesson-${l.id}`,
      description: l.desc || null,
      type: l.type === 'work' ? 'workplace_check' : l.type,
      order: l.order,
      durationMinutes: l.dur ?? null,
      folderId: l.folder && data.folders.tasks.includes(l.folder) ? taskFolderId(l.folder) : null,
      status: l.status,
    })),
    skipDuplicates: true,
  });

  // Materials (files are records without stored objects, links keep their address)
  await prisma.courseMaterial.createMany({
    data: data.materials.map((m) => ({
      id: demoId('material', m.id),
      organizationId: org,
      title: m.title,
      slug: `material-${m.id}`,
      description: m.description ?? null,
      kind: m.kind === 'link' ? 'link' : 'file',
      fileName: m.kind === 'link' ? null : m.fileName,
      fileUrl: m.kind === 'link' ? m.url : null,
      folderId: m.folder && (data.folders.materials ?? []).includes(m.folder) ? materialFolderId(m.folder) : null,
      mimeType: m.kind === 'link' ? null : MIME_OF_TYPE[m.mime] ?? null,
      sizeBytes: m.kind === 'link' ? null : Math.round(m.size * 1024 * 1024),
      status: m.status === 'archived' ? 'archived' : 'active',
      createdAt: at(m.addedAt),
    })),
    skipDuplicates: true,
  });

  // Assignments
  await prisma.assignment.createMany({
    data: data.assignments.map((a, index) => ({
      id: demoId('assignment', a.id),
      organizationId: org,
      courseId: demoId('course', a.course),
      userId: demoId('user', a.user),
      status: ASSIGNMENT_STATUS[a.status] ?? 'assigned',
      // Assignments due on the same day are listed in the reference's order: a second apart, the date stays.
      dueAt: a.due ? new Date(at(a.due).getTime() + index * 1000) : null,
      createdAt: at(a.createdAt),
      // The share the reference shows for a course that is not finished: the app keeps it as recorded progress.
      progressPercent: a.status === 'progress' || a.status === 'overdue' ? a.progress : null,
    })),
    skipDuplicates: true,
  });
  // «Проверка работ»: the queue and the reviewed works of the reference
  await prisma.workSubmission.createMany({ data: workRows(data, demoId, org, admin), skipDuplicates: true });
  await prisma.progress.createMany({ data: progressRows(data, demoId, org), skipDuplicates: true });
  await prisma.notification.createMany({ data: [...adminNotifications(data, demoId, org, admin), ...portalNotifications(data, demoId, org)], skipDuplicates: true });
  await prisma.escalationRule.createMany({ data: escalationRules(data, demoId, org, admin), skipDuplicates: true });
  // Stage 28.10: the helper as the reference shows it, agreed and switched on; no provider is connected by the demo.
  await prisma.organizationAiSettings.createMany({
    data: [{ organizationId: org, enabled: true, features: ['ask', 'exercise', 'summary', 'analysis'], dailyUserLimit: 50, consentVersion: 2, consentAt: new Date('2026-12-01T09:00:00Z'), consentBy: admin,
      profile: { name: 'Лумо', style: 'friendly', model: 'balanced', languages: ['ru', 'en', 'kk', 'zh'], sources: { materials: true, courses: true, results: false }, roles: ['admin', 'manager', 'instructor'], noPersonalData: true,
        instruction: 'Ты помощник по обучению в компании. Отвечай коротко и по делу, опирайся только на материалы и курсы организации. Если ответа нет в материалах, так и скажи.' } }],
    skipDuplicates: true,
  });

  // Tests: one single-choice question each (a true statement, «Верно» / «Неверно»), then attempts
  const questionTexts = {
    t1: 'О нарушении правил нужно сообщить руководителю в тот же день.',
    t2: 'Аварийные выходы и проходы к ним всегда должны быть свободны.',
    t3: 'Возврат товара оформляется только по чеку или записи о покупке.',
    t4: 'Возражение клиента сначала выслушивают до конца, а потом отвечают на него.',
    t5: 'Тяжёлые коробки ставят на нижние полки стеллажа.',
  };
  await prisma.assessment.createMany({
    data: data.tests.map((t) => ({
      id: demoId('assessment', t.id),
      organizationId: org,
      courseId: demoId('course', t.course),
      title: t.title,
      slug: `test-${t.id}`,
      status: 'published',
      passingScore: t.pass,
      maxAttempts: 3,
      availableAfterCourseCompletion: false,
    })),
    skipDuplicates: true,
  });
  await prisma.assessmentQuestion.createMany({
    data: data.tests.map((t) => ({
      id: demoId('question', t.id),
      organizationId: org,
      assessmentId: demoId('assessment', t.id),
      type: 'single_choice',
      title: t.title,
      text: questionTexts[t.id],
      order: 1,
      points: 100,
    })),
    skipDuplicates: true,
  });
  await prisma.assessmentAnswerOption.createMany({
    data: data.tests.flatMap((t) => [
      { id: demoId('option', `${t.id}:1`), organizationId: org, questionId: demoId('question', t.id), text: 'Верно', isCorrect: true, order: 1 },
      { id: demoId('option', `${t.id}:2`), organizationId: org, questionId: demoId('question', t.id), text: 'Неверно', isCorrect: false, order: 2 },
    ]),
    skipDuplicates: true,
  });
  await prisma.assessmentAttempt.createMany({
    data: data.results.map((r) => ({
      id: demoId('attempt', r.id),
      organizationId: org,
      assessmentId: demoId('assessment', r.test),
      courseId: demoId('course', r.course),
      userId: demoId('user', r.user),
      status: 'completed',
      score: r.score,
      maxScore: 100,
      percentage: r.score,
      passed: r.passed,
      startedAt: new Date(new Date(r.at).getTime() - r.time * 60_000),
      completedAt: at(r.at),
    })),
    skipDuplicates: true,
  });

  // Projects of «Учебные материалы»: the owner, an editor and an assigner as in the reference
  await prisma.materialProject.createMany({
    data: (data.materialProjects ?? []).map((p, i) => ({
      id: demoId('material-project', p.id), organizationId: org, name: p.name, orgAccess: p.orgAccess, createdById: demoId('user', p.members.find((m) => m.role === 'owner')?.user ?? data.users[0].id),
      createdAt: new Date(Date.UTC(2026, 11, 10, 9, i)), updatedAt: at(p.at),
    })),
    skipDuplicates: true,
  });
  await prisma.materialProjectMember.createMany({
    data: (data.materialProjects ?? []).flatMap((p) => p.members.map((m) => ({
      id: demoId('material-project-member', `${p.id}:${m.user}`), projectId: demoId('material-project', p.id), userId: demoId('user', m.user), role: m.role,
    }))),
    skipDuplicates: true,
  });

  // Certificates: valid for the months of the course (12 when the course names none; the reference counts a month as 30 days)
  const monthsOfCourse = new Map(data.courses.map((c) => [c.id, certMonthsOf(c)]));
  await prisma.certificate.createMany({
    data: data.certificates.map((c) => {
      const months = monthsOfCourse.get(c.course) ?? 12;
      return {
        id: demoId('certificate', c.id),
        organizationId: org,
        courseId: demoId('course', c.course),
        userId: demoId('user', c.user),
        status: 'issued',
        issuedAt: at(c.at),
        validUntil: months ? new Date(at(c.at).getTime() + months * 30 * 86_400_000) : null,
      };
    }),
    skipDuplicates: true,
  });
  await seedChecksAndReports(prisma, data, demoId, org, admin);
  await seedStudio(prisma, demoId, org, admin);
  await seedOrganization(prisma, data, demoId, org, admin);
  await seedSignInJournal(prisma, data, org);
}

const DEVICES = ['Safari · iPhone', 'Edge · Windows', 'Chrome · Android', 'Chrome · Windows'];

/** The sign-in journal of «Безопасность»: the last sign-in of everybody who has one, a few of them refused, as in the reference. */
async function seedSignInJournal(prisma, data, org) {
  await prisma.loginEvent.createMany({
    data: data.users.filter((u) => u.lastLoginAt).map((u, i) => ({
      id: demoId('login-event', u.id), organizationId: org, userId: demoId('user', u.id),
      outcome: i % 6 === 5 ? 'failed' : 'success', deviceLabel: DEVICES[i % DEVICES.length], ipMasked: `10.0.${i % 30}.x`, createdAt: new Date(u.lastLoginAt),
    })),
    skipDuplicates: true,
  });
}

const certMonthsOf = (course) => (course.certMonths === undefined || course.certMonths === null ? 12 : course.certMonths);

/** Expected sizes, used by the CLI check and the database test. */
export function mockupDemoCounts() {
  const d = loadMockupDemoData();
  return {
    users: d.users.length,
    departments: d.departments.length,
    positions: d.positions.length,
    groups: d.groups.length,
    courses: d.courses.length,
    lessons: d.lessons.length,
    materials: d.materials.length,
    assignments: d.assignments.length,
    assessments: d.tests.length,
    attempts: d.results.length,
    certificates: d.certificates.length,
    workSubmissions: workRows(d, demoId, '', '').length,
  };
}
