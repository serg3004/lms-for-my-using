import type { PrismaService } from '../../database/prisma.service.js';
import { MAX_EXPORT_ROWS } from '../checklists/public.js';
import { getSubtreeDepartmentIds } from '../departments/public.js';
import type { TeamScopeActor } from '../manager-team-scope/public.js';
import { progressColumns } from './progress-report.service.js';
import type { ProgressReportService } from './progress-report.service.js';
import { progressQueryFromConfig } from './report-config.js';
import { highestRole, label, type LabelKey, type ReportLang } from './report-labels.js';
import type { ReportConfig } from './reports.schemas.js';

type Cell = string | number;
type CatalogRow = Record<string, Cell>;
type CatalogColumn = { key: string; label: string; defaultOn: boolean };

type Context = {
  prisma: PrismaService;
  progress: ProgressReportService;
  actor: TeamScopeActor & { locale?: string | null };
  organizationId: string;
  config: ReportConfig;
  lang: ReportLang;
  from?: Date;
  to?: Date;
  /** Employees of the chosen department and its subdepartments; null when no department is chosen. */
  userIds: string[] | null;
};

type Template = {
  id: string;
  area: LabelKey;
  title: LabelKey;
  description: LabelKey;
  columns: (lang: ReportLang) => CatalogColumn[];
  rows: (context: Context) => Promise<{ rows: CatalogRow[]; truncated?: boolean }>;
};

const TAKE = MAX_EXPORT_ROWS + 1;
const MISSING = '—';
const day = (date: Date | null | undefined) => (date ? date.toISOString().slice(0, 10) : MISSING);
const moment = (date: Date) => `${date.toISOString().slice(0, 10)} ${date.toISOString().slice(11, 16)}`;
const range = (context: Context, field: string) => (context.from || context.to ? { [field]: { ...(context.from ? { gte: context.from } : {}), ...(context.to ? { lte: context.to } : {}) } } : {});
const peopleIn = (context: Context) => (context.userIds ? { userId: { in: context.userIds } } : {});
const personName = (user: { firstName: string; lastName: string; email?: string } | undefined) => (user ? [user.lastName, user.firstName].filter(Boolean).join(' ') || user.email || MISSING : MISSING);
const cols = (lang: ReportLang, list: Array<[LabelKey, boolean?]>): CatalogColumn[] => list.map(([key, defaultOn = true]) => ({ key, label: label(key, lang), defaultOn }));
const cut = <T>(rows: T[]) => ({ rows: rows.slice(0, MAX_EXPORT_ROWS), truncated: rows.length > MAX_EXPORT_ROWS });

async function people(context: Context, ids: string[]): Promise<Map<string, { firstName: string; lastName: string; email: string; department: string }>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const users = await context.prisma.user.findMany({
    where: { organizationId: context.organizationId, id: { in: unique } },
    select: {
      id: true, firstName: true, lastName: true, email: true,
      departmentMemberships: { where: { isPrimary: true, effectiveTo: null }, select: { department: { select: { name: true } } }, take: 1 },
    },
  });
  return new Map(users.map((user) => [user.id, { ...user, department: user.departmentMemberships[0]?.department.name ?? MISSING }]));
}

async function courseTitles(context: Context, ids: string[]): Promise<Map<string, string>> {
  const courses = await context.prisma.course.findMany({ where: { organizationId: context.organizationId, id: { in: [...new Set(ids)] } }, select: { id: true, title: true } });
  return new Map(courses.map((course) => [course.id, course.title]));
}

const userStatus = (status: string, lang: ReportLang) => label(`user_${status}` as LabelKey, lang);

const TEMPLATES: Template[] = [
  {
    id: 'users', area: 'area_people', title: 't_users', description: 'd_users',
    columns: (lang) => cols(lang, [['fullName'], ['email'], ['role'], ['department'], ['status'], ['lastLogin'], ['position', false], ['phone', false]]),
    async rows(context) {
      const users = await context.prisma.user.findMany({
        where: { organizationId: context.organizationId, deletedAt: null, ...(context.userIds ? { id: { in: context.userIds } } : {}) },
        select: {
          firstName: true, lastName: true, email: true, position: true, phone: true, status: true, lastLoginAt: true,
          memberships: { select: { role: true } },
          departmentMemberships: { where: { isPrimary: true, effectiveTo: null }, select: { department: { select: { name: true } } }, take: 1 },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        take: TAKE,
      });
      return cut(users.map((user) => ({
        fullName: personName(user), email: user.email,
        role: user.memberships.length ? label(`role_${highestRole(user.memberships)}` as LabelKey, context.lang) : MISSING,
        department: user.departmentMemberships[0]?.department.name ?? MISSING, status: userStatus(user.status, context.lang),
        lastLogin: user.lastLoginAt ? moment(user.lastLoginAt) : MISSING, position: user.position ?? MISSING, phone: user.phone ?? MISSING,
      })));
    },
  },
  {
    id: 'uact', area: 'area_people', title: 't_uact', description: 'd_uact',
    columns: (lang) => progressColumns('users', lang),
    async rows(context) {
      const result = await context.progress.slice(context.actor, progressQueryFromConfig({ ...context.config, dimension: 'users' }), context.lang);
      return cut(result.rows.map((row) => ({ ...row, avgScore: row.avgScore ?? MISSING })));
    },
  },
  {
    id: 'inv', area: 'area_people', title: 't_inv', description: 'd_inv',
    columns: (lang) => cols(lang, [['fullName'], ['email'], ['sentAt'], ['sendCount'], ['expiresAt']]),
    async rows(context) {
      const invitations = await context.prisma.userInvitation.findMany({
        where: { organizationId: context.organizationId, revokedAt: null, ...peopleIn(context), ...range(context, 'createdAt') },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], take: TAKE,
        select: { userId: true, createdAt: true, sendCount: true, expiresAt: true },
      });
      const owners = await people(context, invitations.map((item) => item.userId));
      return cut(invitations.map((item) => ({
        fullName: personName(owners.get(item.userId)), email: owners.get(item.userId)?.email ?? MISSING,
        sentAt: day(item.createdAt), sendCount: item.sendCount, expiresAt: day(item.expiresAt),
      })));
    },
  },
  // Stage 28.10: the marks of presence («Проверено» on a scanned badge) of the whole organization in one list.
  {
    id: 'mrk', area: 'area_people', title: 't_mrk', description: 'd_mrk',
    columns: (lang) => cols(lang, [['time'], ['fullName'], ['department'], ['markedBy']]),
    async rows(context) {
      const marks = await context.prisma.auditLog.findMany({
        where: {
          organizationId: context.organizationId, targetType: 'user', action: 'user.card_checked',
          ...(context.userIds ? { targetId: { in: context.userIds } } : {}), ...range(context, 'createdAt'),
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], take: TAKE,
        select: { createdAt: true, targetId: true, actorId: true },
      });
      const persons = await people(context, marks.flatMap((mark) => [mark.targetId, mark.actorId].filter((id): id is string => id !== null)));
      return cut(marks.map((mark) => ({
        time: moment(mark.createdAt), fullName: personName(persons.get(mark.targetId ?? '')),
        department: persons.get(mark.targetId ?? '')?.department ?? MISSING, markedBy: personName(persons.get(mark.actorId ?? '')),
      })));
    },
  },
  {
    id: 'crs', area: 'area_learning', title: 't_crs', description: 'd_crs',
    columns: (lang) => progressColumns('courses', lang),
    async rows(context) {
      const result = await context.progress.slice(context.actor, progressQueryFromConfig({ ...context.config, dimension: 'courses' }), context.lang);
      return cut(result.rows.map((row) => ({ ...row, avgScore: row.avgScore ?? MISSING })));
    },
  },
  {
    id: 'ovr', area: 'area_learning', title: 't_ovr', description: 'd_ovr',
    columns: (lang) => cols(lang, [['fullName'], ['department'], ['course'], ['dueAt'], ['overdueDays']]),
    async rows(context) {
      const result = await context.progress.overdueRows(context.actor, progressQueryFromConfig({ ...context.config, dimension: 'users' }));
      return { ...cut(result.rows.map((row) => ({ fullName: row.name, department: row.department, course: row.course, dueAt: day(row.dueAt), overdueDays: row.days }))), truncated: result.truncated || result.rows.length > MAX_EXPORT_ROWS };
    },
  },
  {
    id: 'asg', area: 'area_learning', title: 't_asg', description: 'd_asg',
    columns: (lang) => cols(lang, [['assignee'], ['course'], ['dueAt'], ['status'], ['source'], ['date', false]]),
    async rows(context) {
      const assignments = await context.prisma.assignment.findMany({
        where: { organizationId: context.organizationId, deletedAt: null, ...peopleIn(context), ...range(context, 'createdAt') },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], take: TAKE,
        select: { courseId: true, userId: true, groupId: true, departmentId: true, dueAt: true, status: true, source: true, createdAt: true },
      });
      const owners = await people(context, assignments.flatMap((item) => (item.userId ? [item.userId] : [])));
      const titles = await courseTitles(context, assignments.map((item) => item.courseId));
      const groups = new Map((await context.prisma.group.findMany({ where: { organizationId: context.organizationId, id: { in: assignments.flatMap((item) => (item.groupId ? [item.groupId] : [])) } }, select: { id: true, name: true } })).map((group) => [group.id, group.name]));
      const departments = new Map((await context.prisma.department.findMany({ where: { organizationId: context.organizationId, id: { in: assignments.flatMap((item) => (item.departmentId ? [item.departmentId] : [])) } }, select: { id: true, name: true } })).map((department) => [department.id, department.name]));
      return cut(assignments.map((item) => ({
        assignee: item.userId ? personName(owners.get(item.userId)) : item.groupId ? (groups.get(item.groupId) ?? MISSING) : (departments.get(item.departmentId ?? '') ?? MISSING),
        course: titles.get(item.courseId) ?? MISSING, dueAt: day(item.dueAt),
        status: label(`as_${item.status}` as LabelKey, context.lang),
        source: label((['manual', 'rule', 'recert'].includes(item.source) ? `src_${item.source}` : 'src_other') as LabelKey, context.lang),
        date: day(item.createdAt),
      })));
    },
  },
  {
    id: 'tsk', area: 'area_learning', title: 't_tsk', description: 'd_tsk',
    columns: (lang) => cols(lang, [['title'], ['course'], ['kind'], ['status']]),
    async rows(context) {
      const lessons = await context.prisma.lesson.findMany({
        where: { organizationId: context.organizationId, deletedAt: null }, orderBy: [{ courseId: 'asc' }, { order: 'asc' }, { id: 'asc' }], take: TAKE,
        select: { title: true, courseId: true, type: true, status: true },
      });
      const titles = await courseTitles(context, lessons.map((lesson) => lesson.courseId));
      return cut(lessons.map((lesson) => ({ title: lesson.title, course: titles.get(lesson.courseId) ?? MISSING, kind: lesson.type, status: label(`lesson_${lesson.status}` as LabelKey, context.lang) })));
    },
  },
  {
    id: 'tst', area: 'area_knowledge', title: 't_tst', description: 'd_tst',
    columns: (lang) => cols(lang, [['fullName'], ['test'], ['score'], ['threshold'], ['result'], ['date'], ['department', false]]),
    async rows(context) {
      const attempts = await context.prisma.assessmentAttempt.findMany({
        where: { organizationId: context.organizationId, deletedAt: null, status: 'completed', countsTowardResults: true, ...peopleIn(context), ...range(context, 'completedAt') },
        orderBy: [{ completedAt: 'desc' }, { id: 'asc' }], take: TAKE,
        select: { userId: true, percentage: true, passed: true, completedAt: true, assessment: { select: { title: true, passingScore: true } } },
      });
      const owners = await people(context, attempts.map((attempt) => attempt.userId));
      return cut(attempts.map((attempt) => ({
        fullName: personName(owners.get(attempt.userId)), test: attempt.assessment.title, score: attempt.percentage, threshold: attempt.assessment.passingScore,
        result: label(attempt.passed ? 'passedWord' : 'failedWord', context.lang), date: day(attempt.completedAt), department: owners.get(attempt.userId)?.department ?? MISSING,
      })));
    },
  },
  {
    id: 'chk', area: 'area_knowledge', title: 't_chk', description: 'd_chk',
    columns: (lang) => cols(lang, [['fullName'], ['checklist'], ['score'], ['result'], ['date']]),
    async rows(context) {
      const instances = await context.prisma.checklistInstance.findMany({
        where: { organizationId: context.organizationId, deletedAt: null, completedAt: { not: null }, ...peopleIn(context), ...range(context, 'completedAt') },
        orderBy: [{ completedAt: 'desc' }, { id: 'asc' }], take: TAKE,
        select: { userId: true, guestName: true, percentage: true, scored: true, passed: true, completedAt: true, checklist: { select: { title: true } } },
      });
      const owners = await people(context, instances.map((instance) => instance.userId));
      return cut(instances.map((instance) => ({
        fullName: instance.guestName ?? personName(owners.get(instance.userId)), checklist: instance.checklist.title, score: instance.scored ? instance.percentage : MISSING,
        result: label(!instance.scored ? 'chk_open' : instance.percentage >= 80 ? 'chk_good' : instance.percentage >= 60 ? 'chk_mid' : 'chk_bad', context.lang),
        date: day(instance.completedAt),
      })));
    },
  },
  {
    id: 'lr', area: 'area_knowledge', title: 't_lr', description: 'd_lr',
    columns: (lang) => cols(lang, [['longread'], ['readers'], ['readersDone']]),
    async rows(context) {
      const readings = await context.prisma.longreadReading.groupBy({
        by: ['longreadId', 'status'], where: { organizationId: context.organizationId, ...peopleIn(context), ...range(context, 'createdAt') }, _count: { _all: true },
      });
      const titles = new Map((await context.prisma.longread.findMany({ where: { organizationId: context.organizationId, deletedAt: null, id: { in: [...new Set(readings.map((reading) => reading.longreadId))] } }, select: { id: true, title: true } })).map((longread) => [longread.id, longread.title]));
      const perLongread = new Map<string, { readers: number; done: number }>();
      for (const reading of readings) {
        if (!titles.has(reading.longreadId)) continue;
        const entry = perLongread.get(reading.longreadId) ?? { readers: 0, done: 0 };
        entry.readers += reading._count._all;
        if (reading.status === 'completed') entry.done += reading._count._all;
        perLongread.set(reading.longreadId, entry);
      }
      return cut([...perLongread].map(([id, entry]) => ({ longread: titles.get(id) ?? MISSING, readers: entry.readers, readersDone: entry.done })).sort((a, b) => b.readers - a.readers || a.longread.localeCompare(b.longread, 'ru')));
    },
  },
  {
    id: 'crt', area: 'area_documents', title: 't_crt', description: 'd_crt',
    columns: (lang) => cols(lang, [['fullName'], ['course'], ['issuedAt'], ['validUntil'], ['status']]),
    async rows(context) {
      const certificates = await context.prisma.certificate.findMany({
        where: { organizationId: context.organizationId, deletedAt: null, ...peopleIn(context), ...range(context, 'issuedAt') },
        orderBy: [{ issuedAt: 'desc' }, { id: 'asc' }], take: TAKE,
        select: { userId: true, courseId: true, issuedAt: true, validUntil: true, status: true },
      });
      const owners = await people(context, certificates.map((certificate) => certificate.userId));
      const titles = await courseTitles(context, certificates.map((certificate) => certificate.courseId));
      return cut(certificates.map((certificate) => ({
        fullName: personName(owners.get(certificate.userId)), course: titles.get(certificate.courseId) ?? MISSING, issuedAt: day(certificate.issuedAt),
        validUntil: day(certificate.validUntil), status: label(`cert_${certificate.status}` as LabelKey, context.lang),
      })));
    },
  },
  {
    id: 'mat', area: 'area_documents', title: 't_mat', description: 'd_mat',
    columns: (lang) => cols(lang, [['title'], ['kind'], ['folder'], ['sizeMb'], ['used'], ['addedAt']]),
    async rows(context) {
      const materials = await context.prisma.courseMaterial.findMany({
        where: { organizationId: context.organizationId, deletedAt: null, ...range(context, 'createdAt') }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], take: TAKE,
        select: { title: true, kind: true, folderId: true, sizeBytes: true, createdAt: true, _count: { select: { links: true } } },
      });
      const folders = new Map((await context.prisma.libraryFolder.findMany({ where: { organizationId: context.organizationId, id: { in: materials.flatMap((material) => (material.folderId ? [material.folderId] : [])) } }, select: { id: true, name: true } })).map((folder) => [folder.id, folder.name]));
      return cut(materials.map((material) => ({
        title: material.title, kind: label(material.kind === 'file' ? 'mat_file' : material.kind === 'link' ? 'mat_link' : 'mat_other', context.lang),
        folder: folders.get(material.folderId ?? '') ?? MISSING, sizeMb: material.sizeBytes ? Math.round((material.sizeBytes / 1_048_576) * 10) / 10 : MISSING,
        used: label(material._count.links > 0 ? 'yes' : 'no', context.lang), addedAt: day(material.createdAt),
      })));
    },
  },
  {
    id: 'dep', area: 'area_organization', title: 't_dep', description: 'd_dep',
    columns: (lang) => progressColumns('departments', lang),
    async rows(context) {
      const result = await context.progress.slice(context.actor, progressQueryFromConfig({ ...context.config, dimension: 'departments' }), context.lang);
      return cut(result.rows.map((row) => ({ ...row, avgScore: row.avgScore ?? MISSING })));
    },
  },
  {
    id: 'act', area: 'area_system', title: 't_act', description: 'd_act',
    columns: (lang) => cols(lang, [['time'], ['action'], ['summary'], ['actor', false]]),
    async rows(context) {
      const events = await context.prisma.auditLog.findMany({
        where: { organizationId: context.organizationId, ...range(context, 'createdAt') }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], take: TAKE,
        select: { createdAt: true, action: true, summary: true, actorId: true },
      });
      const actors = await people(context, events.flatMap((event) => (event.actorId ? [event.actorId] : [])));
      return cut(events.map((event) => ({ time: moment(event.createdAt), action: event.action, summary: event.summary, actor: event.actorId ? personName(actors.get(event.actorId)) : MISSING })));
    },
  },
];

export const REPORT_TEMPLATE_IDS: readonly string[] = TEMPLATES.map((template) => template.id);

export function listTemplates(lang: ReportLang) {
  return TEMPLATES.map((template) => ({
    id: template.id, area: template.area.replace('area_', ''), areaLabel: label(template.area, lang),
    title: label(template.title, lang), description: label(template.description, lang), columns: template.columns(lang),
  }));
}

/** Runs a ready-made report: every column of the result is named in `columns`, the cells follow the chosen ones. */
export async function runTemplate(base: Omit<Context, 'from' | 'to' | 'userIds'> & { from?: Date; to?: Date }, id: string) {
  const template = TEMPLATES.find((candidate) => candidate.id === id);
  if (!template) return null;
  const userIds = base.config.departmentId
    ? (await base.prisma.departmentMembership.findMany({
      where: { organizationId: base.organizationId, departmentId: { in: await getSubtreeDepartmentIds(base.prisma, [base.config.departmentId], base.organizationId) }, isPrimary: true, effectiveTo: null },
      select: { userId: true },
    })).map((membership) => membership.userId)
    : null;
  const result = await template.rows({ ...base, userIds });
  const all = template.columns(base.lang);
  const wanted = base.config.columns?.length ? all.filter((column) => base.config.columns!.includes(column.key)) : all.filter((column) => column.defaultOn);
  const chosen = wanted.length > 0 ? wanted : all.filter((column) => column.defaultOn);
  return {
    title: label(template.title, base.lang),
    head: chosen.map((column) => column.label),
    rows: result.rows.map((row) => chosen.map((column) => row[column.key] ?? '')),
    truncated: result.truncated ?? false,
  };
}
