import type { PermissionActionKey } from '@lms/shared/permission-catalog';

/** The catalog actions of the analytics page and the report builder (kept apart so `permission-route-map.ts` stays short). */
export const analyticsRoutes: Readonly<Record<string, readonly PermissionActionKey[]>> = {
  'AnalyticsController.getAnalyticsOverview': ['report.course.read', 'report.analytics.read'],
  'AnalyticsController.getDashboards': ['report.course.read', 'report.analytics.read'],
  'AnalyticsController.saveDashboards': ['report.course.read', 'report.analytics.read'],
  'AnalyticsController.build': ['report.course.read'],
  'AnalyticsController.listSaved': ['report.course.read'],
  'AnalyticsController.createSaved': ['report.course.read'],
  'AnalyticsController.deleteSaved': ['report.course.read'],
};
