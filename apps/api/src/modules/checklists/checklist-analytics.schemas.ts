import { z } from 'zod';
import { analyticsFieldFiltersSchema, fieldKeySchema } from '../user-fields/public.js';

// Requests of the analytics pages: queries, cuts, exports, filter sets and dashboards.

export const checklistAnalyticsQuerySchema = z.object({
  checklistId: z.guid().optional(), from: z.string().datetime().optional(), to: z.string().datetime().optional(),
});
export type ChecklistAnalyticsQuery = z.infer<typeof checklistAnalyticsQuerySchema>;

// ---- PR 299: manager checklist analytics ----
export const checklistManagerAnalyticsQuerySchema = z.object({
  fieldFilters: analyticsFieldFiltersSchema,
  managerId: z.union([z.guid().toLowerCase(), z.literal('unassigned')]).optional(),
  from: z.string().datetime(),
  to: z.string().datetime(),
  checklistId: z.guid().optional(),
  departmentId: z.guid().optional(),
});
export type ChecklistManagerAnalyticsQuery = z.infer<typeof checklistManagerAnalyticsQuerySchema>;

// PR 459: analytics over several sheets (the "Analytics" tab); `checklistIds` is a comma-separated list, empty = every accessible sheet.
// PR 518: several departments or employees at once, sent as a comma separated list.
const analyticsIdList = z.preprocess(
  (value) => (typeof value === 'string' ? value.split(',').map((part) => part.trim().toLowerCase()).filter(Boolean) : value),
  z.array(z.guid()).max(100).optional(),
);

export const checklistSheetAnalyticsQuerySchema = z.object({
  groupByField: fieldKeySchema.optional(),
  fieldFilters: analyticsFieldFiltersSchema,
  from: z.string().datetime(),
  to: z.string().datetime(),
  checklistIds: z.preprocess(
    (value) => (typeof value === 'string' ? value.split(',').map((part) => part.trim().toLowerCase()).filter(Boolean) : value),
    z.array(z.guid()).max(100).optional(),
  ),
  departmentId: z.guid().optional(),
  departmentIds: analyticsIdList,
  employeeIds: analyticsIdList,
  managerId: z.union([z.guid().toLowerCase(), z.literal('unassigned')]).optional(),
  // PR 520: the viewer's offset from UTC in minutes, so the weekday/hour heat map is drawn in their own time.
  tzOffset: z.coerce.number().int().min(-840).max(840).optional(),
});
export type ChecklistSheetAnalyticsQuery = z.infer<typeof checklistSheetAnalyticsQuerySchema>;

// PR 520: the finished results behind one slice of the dashboard: a result band of the pie, or a weekday and two-hour block of the heat map.
export const checklistAnalyticsSliceQuerySchema = checklistSheetAnalyticsQuerySchema.extend({
  result: z.enum(['good', 'mid', 'bad']).optional(),
  weekday: z.coerce.number().int().min(0).max(6).optional(),
  block: z.coerce.number().int().min(0).max(11).optional(),
}).refine((query) => query.result !== undefined || (query.weekday !== undefined && query.block !== undefined), { message: 'Pick a result band or a weekday with a block' });
export type ChecklistAnalyticsSliceQuery = z.infer<typeof checklistAnalyticsSliceQuerySchema>;

// PR 460: one sheet cut by criteria, groups, feedback fields or notes (the notes list is paged by 20).
export const checklistItemAnalyticsQuerySchema = z.object({
  fieldFilters: analyticsFieldFiltersSchema,
  by: z.enum(['criteria', 'groups', 'feedback', 'notes']),
  from: z.string().datetime(),
  to: z.string().datetime(),
  departmentId: z.guid().optional(),
  departmentIds: analyticsIdList,
  employeeIds: analyticsIdList,
  managerId: z.union([z.guid().toLowerCase(), z.literal('unassigned')]).optional(),
  observerId: z.guid().toLowerCase().optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  // PR 462: the notes list of one criterion only.
  itemId: z.string().trim().min(1).max(100).optional(),
});
export type ChecklistItemAnalyticsQuery = z.infer<typeof checklistItemAnalyticsQuerySchema>;

// PR 463: the export of the "Analytics" tab repeats its current view; the cuts of one sheet need `checklistId`.
export const checklistAnalyticsExportQuerySchema = z.object({
  groupByField: fieldKeySchema.optional(),
  fieldFilters: analyticsFieldFiltersSchema,
  view: z.enum(['sheets', 'criteria', 'groups', 'feedback', 'notes']),
  from: z.string().datetime(),
  to: z.string().datetime(),
  checklistIds: checklistSheetAnalyticsQuerySchema.shape.checklistIds,
  checklistId: z.guid().toLowerCase().optional(),
  departmentId: z.guid().optional(),
  departmentIds: analyticsIdList,
  employeeIds: analyticsIdList,
  managerId: z.union([z.guid().toLowerCase(), z.literal('unassigned')]).optional(),
  // Picked criteria or groups of the screen (empty = all), the text search and the sorting of the table.
  pick: z.preprocess(
    (value) => (typeof value === 'string' ? value.split(',').map((part) => part.trim()).filter(Boolean) : value),
    z.array(z.string().min(1).max(100)).max(500).optional(),
  ),
  q: z.string().trim().min(1).max(120).optional(),
  sort: z.enum(['order', 'completion', 'average']).optional(),
  itemId: z.string().trim().min(1).max(100).optional(),
  // Only recorded in the audit entry: the client builds the .xlsx from the same `rows`.
  format: z.enum(['csv', 'xlsx']).default('csv'),
}).refine((value) => value.view === 'sheets' || value.checklistId !== undefined, { message: 'checklistId is required for a cut of one sheet', path: ['checklistId'] });
export type ChecklistAnalyticsExportQuery = z.infer<typeof checklistAnalyticsExportQuerySchema>;

// PR 336: the export repeats the dashboard filters and the table view (search, toggle, sort).
export const checklistManagerAnalyticsExportQuerySchema = checklistManagerAnalyticsQuerySchema.extend({
  table: z.enum(['employees', 'managers']).optional(),
  q: z.string().trim().min(1).max(120).optional(),
  noCompletion: z.enum(['true', 'false']).optional(),
  // PR 350: band of the employee's average against the settings thresholds.
  performance: z.enum(['low', 'high']).optional(),
  sort: z.enum(['employee', 'department', 'sessions', 'average']).optional(),
  dir: z.enum(['asc', 'desc']).optional(),
  // Only recorded in the audit entry: the client builds the .xlsx from the same `rows`.
  format: z.enum(['csv', 'xlsx']).default('csv'),
});
export type ChecklistManagerAnalyticsExportQuery = z.infer<typeof checklistManagerAnalyticsExportQuerySchema>;

// PR 518: the filters the analytics shows and their order; the same list is kept per user and as the organization default.
export const ANALYTICS_FILTER_KEYS = ['period', 'sheets', 'department', 'employee', 'manager', 'userFields'] as const;
export const checklistAnalyticsFilterSetSchema = z.object({
  filters: z.array(z.enum(ANALYTICS_FILTER_KEYS)).max(ANALYTICS_FILTER_KEYS.length).refine((list) => new Set(list).size === list.length, { message: 'Duplicate filter' }),
  scope: z.enum(['user', 'organization']).default('user'),
});
export type ChecklistAnalyticsFilterSetInput = z.infer<typeof checklistAnalyticsFilterSetSchema>;
// PR 520: the dashboards of the analytics page. A person may keep several named dashboards (an empty name is the default "Main" one),
// each a list of widgets with a size and the source options the person picked for the card. `null` resets (user) or removes the default (organization).
export const ANALYTICS_WIDGET_IDS = ['kpi', 'levels', 'donut', 'trend', 'depts', 'weak', 'heat', 'people', 'map'] as const;
export const MAX_ANALYTICS_DASHBOARDS = 10;
export const analyticsWidgetOptionsSchema = z.record(z.string().max(20), z.union([z.string().max(40), z.array(z.string().max(40)).max(10)]))
  .refine((options) => Object.keys(options).length <= 6, { message: 'Too many options' });
export const analyticsWidgetSchema = z.object({ id: z.enum(ANALYTICS_WIDGET_IDS), size: z.enum(['S', 'M', 'L']), options: analyticsWidgetOptionsSchema.optional() }).strict();
export const analyticsDashboardSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,24}$/),
  name: z.string().trim().max(60),
  widgets: z.array(analyticsWidgetSchema).max(ANALYTICS_WIDGET_IDS.length)
    .refine((list) => new Set(list.map((widget) => widget.id)).size === list.length, { message: 'Duplicate widget' }),
}).strict();
export const checklistAnalyticsDashboardLayoutSchema = z.object({
  dashboards: z.array(analyticsDashboardSchema).min(1).max(MAX_ANALYTICS_DASHBOARDS)
    .refine((list) => new Set(list.map((dashboard) => dashboard.id)).size === list.length, { message: 'Duplicate dashboard' }).nullable(),
  current: z.string().regex(/^[a-z0-9-]{1,24}$/).optional(),
  scope: z.enum(['user', 'organization']).default('user'),
}).refine((body) => body.dashboards === null || body.current === undefined || body.dashboards.some((dashboard) => dashboard.id === body.current), { message: 'Unknown current dashboard', path: ['current'] });
export type ChecklistAnalyticsDashboardLayoutInput = z.infer<typeof checklistAnalyticsDashboardLayoutSchema>;
export const checklistAnalyticsEmployeesQuerySchema = z.object({ search: z.string().trim().max(120).optional() });
