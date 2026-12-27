import { UserRole } from '@prisma/client';
import { z } from 'zod';

import { analyticsFieldFiltersSchema, fieldKeySchema } from '../user-fields/public.js';
import { PROGRESS_DIMENSIONS, PROGRESS_STATES, SORT_KEYS } from './progress-analytics.js';

export const reportsSummaryQuerySchema = z.object({
  groupByField: fieldKeySchema.optional(),
  fieldFilters: analyticsFieldFiltersSchema,
  departmentId: z.guid().optional(),
  includeDescendants: z.enum(['true', 'false']).optional().transform((value) => value === 'true'),
});

export type ReportsSummaryQuery = z.infer<typeof reportsSummaryQuerySchema>;

const analyticsFilterShape = {
  groupByField: fieldKeySchema.optional(),
  fieldFilters: analyticsFieldFiltersSchema,
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  departmentId: z.guid().optional(),
  includeDescendants: z.enum(['true', 'false']).optional().transform((value) => value === 'true'),
  groupId: z.guid().optional(),
  managerId: z.guid().optional(),
  role: z.nativeEnum(UserRole).optional(),
  courseIds: z.string().optional().transform((value) => (value ? value.split(',').filter(Boolean) : undefined))
    .pipe(z.array(z.guid()).max(100).optional()),
};
const periodOrder = (value: { from?: Date; to?: Date }) => !value.from || !value.to || value.from <= value.to;
const periodOrderIssue = { message: 'from must not be after to', path: ['to'] };

/** PR 473: filters of the course and user analytics (period is by the date an assignment was made). */
export const courseAnalyticsQuerySchema = z.object(analyticsFilterShape).refine(periodOrder, periodOrderIssue);

export type CourseAnalyticsQuery = z.infer<typeof courseAnalyticsQuerySchema>;

/** PR 475: the export of one of the three views, with the same filters as the screen. */
export const courseAnalyticsExportQuerySchema = z.object({
  ...analyticsFilterShape,
  view: z.enum(['courses', 'course', 'user']),
  format: z.enum(['csv', 'xlsx']).default('xlsx'),
  courseId: z.guid().optional(),
  userId: z.guid().optional(),
}).refine(periodOrder, periodOrderIssue)
  .refine((value) => (value.view !== 'course' || value.courseId) && (value.view !== 'user' || value.userId), { message: 'courseId or userId is required for this view', path: ['view'] });

export type CourseAnalyticsExportQuery = z.infer<typeof courseAnalyticsExportQuerySchema>;

const progressBase = {
  ...analyticsFilterShape,
  dimension: z.enum(PROGRESS_DIMENSIONS).default('users'),
  userId: z.guid().optional(),
  state: z.enum(PROGRESS_STATES).optional(),
  search: z.string().trim().max(100).optional(),
  /** Without a key the people slice lists the newest accounts first (the viewer last) and the other slices go by name. */
  sort: z.enum(SORT_KEYS).optional(),
  direction: z.enum(['asc', 'desc']).default('asc'),
};

/** Stage 27.12: the analysis of progress (slices, filters, sorting and pages are done by the server). */
export const progressQuerySchema = z.object({
  ...progressBase,
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
}).refine(periodOrder, periodOrderIssue);
export type ProgressQuery = z.infer<typeof progressQuerySchema>;

/** The overview of the analytics page: the same filters without a slice. */
export const analyticsOverviewQuerySchema = z.object({
  from: analyticsFilterShape.from,
  to: analyticsFilterShape.to,
  courseIds: analyticsFilterShape.courseIds,
  userId: z.guid().optional(),
  /** Minutes the viewer's clock is behind UTC (`Date.getTimezoneOffset()`), for the hours of «Когда учатся». */
  tzOffset: z.coerce.number().int().min(-840).max(840).default(0),
}).refine(periodOrder, periodOrderIssue);
export type AnalyticsOverviewQuery = z.infer<typeof analyticsOverviewQuerySchema>;

const reportFormat = z.enum(['csv', 'xlsx', 'pdf']);
export type ReportFormat = z.infer<typeof reportFormat>;

/** What a saved report, a schedule or a download remembers: a period (preset or own) and filters, as the screen holds them. */
export const reportConfigSchema = z.object({
  period: z.enum(['all', '7', '30', '90', '365', 'week', 'pweek', 'month', 'pmonth', 'year', 'custom']).default('all'),
  from: z.string().date().optional(),
  to: z.string().date().optional(),
  dimension: z.enum(PROGRESS_DIMENSIONS).optional(),
  departmentId: z.guid().optional(),
  groupId: z.guid().optional(),
  managerId: z.guid().optional(),
  role: z.nativeEnum(UserRole).optional(),
  courseIds: z.array(z.guid()).max(100).optional(),
  state: z.enum(PROGRESS_STATES).optional(),
  search: z.string().trim().max(100).optional(),
  sort: z.enum(SORT_KEYS).optional(),
  direction: z.enum(['asc', 'desc']).optional(),
  /** The file a saved report is made as. */
  format: reportFormat.optional(),
  /** Keys of the visible columns; empty or missing = the default ones. */
  columns: z.array(z.string().max(40)).max(40).optional(),
}).strict().refine((value) => value.period !== 'custom' || (value.from && value.to && value.from <= value.to), { message: 'A custom period needs from and to, from not after to', path: ['to'] });
export type ReportConfig = z.infer<typeof reportConfigSchema>;

const reportKind = z.string().min(1).max(40);
const reportName = z.string().trim().min(1).max(120);

export const runReportSchema = z.object({ kind: reportKind, config: reportConfigSchema }).strict();
export const exportReportSchema = runReportSchema.extend({ format: reportFormat.default('xlsx') }).strict();
export const saveReportSchema = z.object({ name: reportName, kind: reportKind, config: reportConfigSchema }).strict();
export const updateSavedReportSchema = z.object({ name: reportName.optional(), config: reportConfigSchema.optional() }).strict();
const REPORT_FREQUENCIES = ['daily', 'weekly', 'monthly'] as const;
export const reportScheduleSchema = z.object({
  name: reportName,
  kind: reportKind,
  config: reportConfigSchema,
  frequency: z.enum(REPORT_FREQUENCIES),
  format: reportFormat.default('xlsx'),
  recipientIds: z.array(z.guid()).max(50).default([]),
  /** «Кому (почта)»: the address of a person of the organization; added to the recipients. */
  recipientEmail: z.string().trim().toLowerCase().email().max(200).optional(),
  enabled: z.boolean().default(true),
}).strict();
export const updateReportScheduleSchema = z.object({
  name: reportName.optional(),
  config: reportConfigSchema.optional(),
  frequency: z.enum(REPORT_FREQUENCIES).optional(),
  format: reportFormat.optional(),
  recipientIds: z.array(z.guid()).max(50).optional(),
  enabled: z.boolean().optional(),
}).strict();

/** Stage 27.13: the period of the chart on the home page (the rest of the page does not depend on it). */
export const adminHomeQuerySchema = z.object({ from: analyticsFilterShape.from, to: analyticsFilterShape.to }).refine(periodOrder, periodOrderIssue);

export const biDatasetSchema = z.enum(['learning', 'checks', 'structure', 'summary']);
