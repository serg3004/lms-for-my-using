import type { PrismaService } from '../../database/prisma.service.js';
import { MAX_EXPORT_ROWS } from '../checklists/public.js';
import type { TeamScopeActor } from '../manager-team-scope/public.js';
import type { ProgressReportService } from './progress-report.service.js';
import { label, type LabelKey, type ReportLang } from './report-labels.js';
import type { ReportConfig } from './reports.schemas.js';

/** What every ready-made report of the catalogue is made of. */
type Cell = string | number;
type CatalogRow = Record<string, Cell>;
type CatalogColumn = { key: string; label: string; defaultOn: boolean };

export type Context = {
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

export type Template = {
  id: string;
  area: LabelKey;
  title: LabelKey;
  description: LabelKey;
  columns: (lang: ReportLang) => CatalogColumn[];
  rows: (context: Context) => Promise<{ rows: CatalogRow[]; truncated?: boolean }>;
};

export const TAKE = MAX_EXPORT_ROWS + 1;
export const MISSING = '—';
export const day = (date: Date | null | undefined) => (date ? date.toISOString().slice(0, 10) : MISSING);
export const moment = (date: Date) => `${date.toISOString().slice(0, 10)} ${date.toISOString().slice(11, 16)}`;
export const range = (context: Context, field: string) => (context.from || context.to ? { [field]: { ...(context.from ? { gte: context.from } : {}), ...(context.to ? { lte: context.to } : {}) } } : {});
export const peopleIn = (context: Context) => (context.userIds ? { userId: { in: context.userIds } } : {});
export const personName = (user: { firstName: string; lastName: string; email?: string } | undefined) => (user ? [user.lastName, user.firstName].filter(Boolean).join(' ') || user.email || MISSING : MISSING);
export const cols = (lang: ReportLang, list: Array<[LabelKey, boolean?]>): CatalogColumn[] => list.map(([key, defaultOn = true]) => ({ key, label: label(key, lang), defaultOn }));
export const cut = <T>(rows: T[]) => ({ rows: rows.slice(0, MAX_EXPORT_ROWS), truncated: rows.length > MAX_EXPORT_ROWS });

export async function people(context: Context, ids: string[]): Promise<Map<string, { firstName: string; lastName: string; email: string; department: string }>> {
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

export async function courseTitles(context: Context, ids: string[]): Promise<Map<string, string>> {
  const courses = await context.prisma.course.findMany({ where: { organizationId: context.organizationId, id: { in: [...new Set(ids)] } }, select: { id: true, title: true } });
  return new Map(courses.map((course) => [course.id, course.title]));
}

export const userStatus = (status: string, lang: ReportLang) => label(`user_${status}` as LabelKey, lang);
