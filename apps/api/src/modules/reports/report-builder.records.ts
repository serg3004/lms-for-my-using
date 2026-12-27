import type { PrismaService } from '../../database/prisma.service.js';
import { MAX_EXPORT_ROWS } from '../checklists/public.js';
import type { TeamScopeActor } from '../manager-team-scope/public.js';
import type { OrganizationAccessScopeService } from '../organization-access-scope/public.js';
import { materialType } from './analytics-sections.js';
import type { CourseAnalyticsService } from './course-analytics.service.js';
import type { BuilderDataset, BuilderRecord } from './report-builder.js';
import { label, type LabelKey, type ReportLang } from './report-labels.js';
import { courseAnalyticsQuerySchema } from './reports.schemas.js';

/** Stage 28.6: the records of the report builder, one loader per set of data, each inside the viewer's own scope. */
export type RecordContext = {
  prisma: PrismaService;
  analytics: CourseAnalyticsService;
  orgAccessScope: OrganizationAccessScopeService;
  actor: TeamScopeActor;
  lang: ReportLang;
  from?: Date;
  to?: Date;
};

const DAY_MS = 86_400_000;
const ROLE_ORDER = ['admin', 'manager', 'instructor', 'mentor', 'learner'];
const month = (date: Date | null | undefined) => (date ? date.toISOString().slice(0, 7) : '—');
const period = (context: RecordContext, field: string) => (context.from || context.to
  ? { [field]: { ...(context.from ? { gte: context.from } : {}), ...(context.to ? { lte: context.to } : {}) } }
  : {});

type Person = { user: string; dep: string; group: string; role: string; status: string; pos: string; createdAt: Date; active: boolean };

/** The words about people: department, first group, the highest role, position. */
async function people(context: RecordContext, ids: string[]): Promise<Map<string, Person>> {
  const { prisma, actor, lang } = context;
  const users = ids.length === 0 ? [] : await prisma.user.findMany({
    where: { organizationId: actor.organizationId, id: { in: ids } },
    select: {
      id: true, firstName: true, lastName: true, email: true, position: true, status: true, createdAt: true,
      memberships: { select: { role: true } },
      departmentMemberships: { where: { isPrimary: true, effectiveTo: null }, select: { department: { select: { name: true } } }, take: 1 },
      groupMemberships: { where: { deletedAt: null, group: { deletedAt: null } }, select: { group: { select: { name: true } } }, orderBy: { group: { name: 'asc' } }, take: 1 },
    },
  });
  return new Map(users.map((user) => {
    const role = ROLE_ORDER.find((candidate) => user.memberships.some((membership) => membership.role === candidate)) ?? 'learner';
    return [user.id, {
      user: [user.lastName, user.firstName].filter(Boolean).join(' ') || user.email,
      dep: user.departmentMemberships[0]?.department.name ?? '—',
      group: user.groupMemberships[0]?.group.name ?? label('an_noGroup', lang),
      role: label(`role_${role}` as LabelKey, lang),
      status: label(`user_${user.status}` as LabelKey, lang),
      pos: user.position ?? '—',
      createdAt: user.createdAt,
      active: user.status === 'active',
    }];
  }));
}

const words = (person: Person | undefined) => ({ user: person?.user ?? '—', dep: person?.dep ?? '—', group: person?.group ?? '—', role: person?.role ?? '—' });

async function assignmentRecords(context: RecordContext): Promise<BuilderRecord[]> {
  const base = courseAnalyticsQuerySchema.parse({});
  const data = await context.analytics.loadRows(context.actor, { ...base, from: context.from, to: context.to });
  const persons = await people(context, [...data.users.keys()]);
  const titles = new Map(data.courses.map((course) => [course.id, course.title]));
  return data.rows.map((row) => {
    const done = row.status === 'completed';
    const state: LabelKey = done ? 'an_done' : row.overdue ? 'an_overdue' : row.status === 'in_progress' ? 'an_progress' : 'an_new';
    return {
      dims: { ...words(persons.get(row.userId)), course: titles.get(row.courseId) ?? '—', status: label(state, context.lang), month: month(row.dueAt) },
      values: { done: done ? 1 : 0, over: !done && row.overdue ? 1 : 0, prog: done ? 100 : row.lessonsPercent, score: row.testPercent },
    };
  });
}

async function resultRecords(context: RecordContext): Promise<BuilderRecord[]> {
  const data = await context.analytics.loadRows(context.actor, courseAnalyticsQuerySchema.parse({}));
  const userIds = [...data.users.keys()];
  if (userIds.length === 0) return [];
  const attempts = await context.prisma.assessmentAttempt.findMany({
    where: {
      organizationId: context.actor.organizationId, userId: { in: userIds }, courseId: { in: data.courses.map((course) => course.id) },
      status: 'completed', deletedAt: null, countsTowardResults: true, ...period(context, 'completedAt'),
    },
    select: { userId: true, courseId: true, passed: true, percentage: true, startedAt: true, completedAt: true, assessment: { select: { title: true } } },
    orderBy: [{ completedAt: 'desc' }, { id: 'asc' }], take: MAX_EXPORT_ROWS,
  });
  const persons = await people(context, [...new Set(attempts.map((attempt) => attempt.userId))]);
  const titles = new Map(data.courses.map((course) => [course.id, course.title]));
  return attempts.map((attempt) => ({
    dims: {
      ...words(persons.get(attempt.userId)), test: attempt.assessment.title, course: titles.get(attempt.courseId ?? '') ?? '—',
      result: label(attempt.passed ? 'passedWord' : 'failedWord', context.lang), month: month(attempt.completedAt),
    },
    values: {
      score: attempt.percentage, pass: attempt.passed ? 1 : 0,
      time: attempt.completedAt ? Math.min(DAY_MS, attempt.completedAt.getTime() - attempt.startedAt.getTime()) / 60_000 : null,
    },
  }));
}

/** The administrator sees everyone, a manager the team, others the people on the courses they teach. */
async function userIdsInScope(context: RecordContext): Promise<string[]> {
  const { actor, prisma } = context;
  const admin = actor.roles.includes('admin');
  if (!admin && !actor.roles.includes('manager')) {
    const data = await context.analytics.loadRows(actor, courseAnalyticsQuerySchema.parse({}));
    return [...data.users.keys()];
  }
  const scope = admin ? {} : await context.orgAccessScope.user(actor);
  const found = await prisma.user.findMany({
    where: { AND: [{ organizationId: actor.organizationId, deletedAt: null, memberships: { some: {} } }, scope] },
    select: { id: true }, orderBy: [{ id: 'asc' }], take: MAX_EXPORT_ROWS,
  });
  return found.map((user) => user.id);
}

async function userRecords(context: RecordContext): Promise<BuilderRecord[]> {
  const persons = await people(context, await userIdsInScope(context));
  return [...persons.values()]
    .filter((person) => (!context.from || person.createdAt >= context.from) && (!context.to || person.createdAt <= context.to))
    .map((person) => ({
      dims: { role: person.role, status: person.status, dep: person.dep, group: person.group, month: month(person.createdAt), pos: person.pos },
      values: { act: person.active ? 1 : 0 },
    }));
}

async function materialRecords(context: RecordContext): Promise<BuilderRecord[]> {
  const { prisma, actor, lang } = context;
  const materials = await prisma.courseMaterial.findMany({
    where: { organizationId: actor.organizationId, deletedAt: null, ...period(context, 'createdAt') },
    select: { kind: true, mimeType: true, folderId: true, status: true, sizeBytes: true, createdAt: true, _count: { select: { links: true } } },
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], take: MAX_EXPORT_ROWS,
  });
  const folderIds = materials.flatMap((material) => (material.folderId ? [material.folderId] : []));
  const folders = new Map((await prisma.libraryFolder.findMany({ where: { organizationId: actor.organizationId, id: { in: folderIds } }, select: { id: true, name: true } })).map((folder) => [folder.id, folder.name]));
  return materials.map((material) => ({
    dims: {
      kind: label(`mtype_${materialType(material)}` as LabelKey, lang), folder: folders.get(material.folderId ?? '') ?? label('an_noFolder', lang),
      status: label(material.status === 'archived' ? 'user_archived' : 'an_available', lang), month: month(material.createdAt),
    },
    values: { size: (material.sizeBytes ?? 0) / 1_048_576, uses: material._count.links },
  }));
}

/** The records of the chosen data set. A switch, so that the name sent by a caller never picks what gets called. */
export function loadRecords(dataset: BuilderDataset, context: RecordContext): Promise<BuilderRecord[]> {
  switch (dataset) {
    case 'assign': return assignmentRecords(context);
    case 'results': return resultRecords(context);
    case 'users': return userRecords(context);
    case 'mats': return materialRecords(context);
  }
}
