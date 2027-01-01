// The tables and charts of the manager dashboard, computed from already scoped employees and session rows.
import { performanceBand } from './checklist-performance-band.js';
import type { ScopedEmployee, Thresholds } from './checklist-manager-analytics-data.js';
import type { AnalyticsRow, ManagerAnalyticsDepartmentRow, ManagerAnalyticsEmployeeRow, ManagerAnalyticsManagerRow } from './checklist-selects.js';

export type Manager = { id: string; name: string };
export type Band = 'low' | 'mid' | 'high';
type SessionRow = { status: string; self?: boolean; instance: { userId: string; status: string; percentage: number; scored: boolean } };

export const departmentOf = (employee: ScopedEmployee) => employee.departmentMemberships[0]?.department ?? null;

export const managersOf = (employee: ScopedEmployee): Manager[] => [...new Map(
  (departmentOf(employee)?.managers ?? []).map(({ user }) => [user.id, { id: user.id, name: [user.firstName, user.lastName].filter(Boolean).join(' ').trim() || '—' }] as const),
).values()];

export function managerOptionsOf(employees: ScopedEmployee[]): Manager[] {
  return [...new Map(employees.flatMap((employee) => managersOf(employee).map((manager) => [manager.id, manager] as const))).values()]
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

export function departmentOptionsOf(employees: ScopedEmployee[]) {
  return [...new Map(employees.flatMap((employee) => { const department = departmentOf(employee); return department ? [[department.id, department.name] as const] : []; })).entries()]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function filterByManager(employees: ScopedEmployee[], managerId: string | undefined): ScopedEmployee[] {
  if (!managerId) return employees;
  return employees.filter((employee) =>
    managerId === 'unassigned' ? managersOf(employee).length === 0 : managersOf(employee).some((manager) => manager.id === managerId));
}

const average = (values: number[]) => (values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : null);

/** A sheet's own thresholds come first; without a low threshold a failed result under the high one counts as low. */
export function bucketOf(row: AnalyticsRow['instance'], sheetThresholds: Map<string, Thresholds>, thresholds: Thresholds): Band {
  const own = sheetThresholds.get(row.checklistId) ?? thresholds;
  if (own.low === null && row.percentage < own.high) return row.passed ? 'mid' : 'low';
  return performanceBand(row.percentage, own);
}

export function trendOf(scored: AnalyticsRow[]) {
  const byDay = new Map<string, { total: number; count: number }>();
  for (const session of scored) {
    const day = session.scheduledAt!.toISOString().slice(0, 10);
    const bucket = byDay.get(day) ?? { total: 0, count: 0 };
    bucket.total += session.instance.percentage;
    bucket.count += 1;
    byDay.set(day, bucket);
  }
  return [...byDay.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([date, bucket]) => ({ date, averagePercentage: Math.round(bucket.total / bucket.count), count: bucket.count }));
}

type EmployeeTotals = { sessionsCount: number; completed: number[]; lastSessionAt: Date | null };

const isScored = (session: SessionRow) => session.instance.status === 'completed' && session.instance.scored;

function totalsByEmployee(sessions: AnalyticsRow[]) {
  const map = new Map<string, EmployeeTotals>();
  for (const session of sessions) {
    const userId = session.instance.userId;
    const entry = map.get(userId) ?? { sessionsCount: 0, completed: [], lastSessionAt: null };
    if (!session.self) entry.sessionsCount += 1;
    if (isScored(session)) entry.completed.push(session.instance.percentage);
    if (session.scheduledAt && (!entry.lastSessionAt || session.scheduledAt > entry.lastSessionAt)) entry.lastSessionAt = session.scheduledAt;
    map.set(userId, entry);
  }
  return map;
}

function trendDirection(current: number | null, previous: number | null): 'up' | 'down' | 'flat' | null {
  if (current === null || previous === null) return null;
  if (current === previous) return 'flat';
  return current > previous ? 'up' : 'down';
}

function employeeRow(employee: ScopedEmployee, current: EmployeeTotals | undefined, previous: EmployeeTotals | undefined, thresholds: Thresholds): ManagerAnalyticsEmployeeRow {
  const currentAverage = average(current?.completed ?? []);
  const department = departmentOf(employee);
  return {
    userId: employee.id,
    firstName: employee.firstName,
    lastName: employee.lastName,
    email: employee.email,
    department: department?.name ?? null,
    departmentId: department?.id ?? null,
    sessionsCount: current?.sessionsCount ?? 0,
    completedCount: current?.completed.length ?? 0,
    averagePercentage: currentAverage,
    trend: trendDirection(currentAverage, average(previous?.completed ?? [])),
    performance: currentAverage === null ? null : performanceBand(currentAverage, thresholds),
    lastSessionAt: current?.lastSessionAt?.toISOString() ?? null,
  };
}

export function employeeRowsOf(employees: ScopedEmployee[], current: AnalyticsRow[], previous: AnalyticsRow[], thresholds: Thresholds) {
  const currentByEmployee = totalsByEmployee(current);
  const previousByEmployee = totalsByEmployee(previous);
  return employees.map((employee) => employeeRow(employee, currentByEmployee.get(employee.id), previousByEmployee.get(employee.id), thresholds));
}

type ManagerTotals = ManagerAnalyticsManagerRow & { total: number; scoredCount: number };

const orUnassigned = (managers: Manager[]): (Manager | null)[] => (managers.length ? managers : [null]);

function countManagerEmployees(managerByEmployee: Map<string, Manager[]>) {
  const rows = new Map<string | null, ManagerTotals>();
  for (const managers of managerByEmployee.values()) {
    for (const manager of orUnassigned(managers)) {
      const id = manager?.id ?? null;
      const row = rows.get(id) ?? { managerId: id, name: manager?.name ?? null, employeesCount: 0, completedCount: 0, averagePercentage: null, total: 0, scoredCount: 0 };
      row.employeesCount++;
      rows.set(id, row);
    }
  }
  return rows;
}

const byManagerName = (a: ManagerAnalyticsManagerRow, b: ManagerAnalyticsManagerRow) => {
  if (a.managerId === b.managerId) return 0;
  if (a.managerId === null) return 1;
  if (b.managerId === null) return -1;
  return a.name!.localeCompare(b.name!) || a.managerId.localeCompare(b.managerId);
};

/** Both primary manager types; deduplicated by user so one person in both roles counts once. */
export function managerBreakdown(managerByEmployee: Map<string, Manager[]>, sessions: SessionRow[]): ManagerAnalyticsManagerRow[] {
  const rows = countManagerEmployees(managerByEmployee);
  for (const session of sessions) {
    const managers = managerByEmployee.get(session.instance.userId);
    if (session.status !== 'completed' || !managers) continue;
    for (const manager of orUnassigned(managers)) {
      const row = rows.get(manager?.id ?? null)!;
      row.completedCount++;
      if (isScored(session)) {
        row.total += session.instance.percentage;
        row.scoredCount++;
      }
    }
  }
  return [...rows.values()]
    .map(({ total, scoredCount, ...row }) => ({ ...row, averagePercentage: scoredCount ? Math.round(total / scoredCount) : null }))
    .sort(byManagerName);
}

type DepartmentTotals = { name: string; employees: Set<string>; sessionsCount: number; completed: number[]; completedEmployees: Set<string> };
type DepartmentEmployee = { id: string; departmentMemberships: { department: { id: string; name: string } }[] };

function groupByDepartment(employees: DepartmentEmployee[]) {
  const rows = new Map<string, DepartmentTotals>();
  const departmentByUser = new Map<string, string>();
  for (const employee of employees) {
    const department = employee.departmentMemberships[0]?.department;
    if (!department) continue;
    departmentByUser.set(employee.id, department.id);
    const row = rows.get(department.id) ?? { name: department.name, employees: new Set<string>(), sessionsCount: 0, completed: [], completedEmployees: new Set<string>() };
    row.employees.add(employee.id);
    rows.set(department.id, row);
  }
  return { rows, departmentByUser };
}

/** Per-department roll-up over the whole scoped zone (independent of the selected department filter). */
export function departmentBreakdown(employees: DepartmentEmployee[], sessions: Pick<SessionRow, 'self' | 'instance'>[]): ManagerAnalyticsDepartmentRow[] {
  const { rows, departmentByUser } = groupByDepartment(employees);
  for (const session of sessions) {
    const row = rows.get(departmentByUser.get(session.instance.userId) ?? '');
    if (!row) continue;
    if (!session.self) row.sessionsCount += 1;
    if (session.instance.status === 'completed' && session.instance.scored) {
      row.completed.push(session.instance.percentage);
      row.completedEmployees.add(session.instance.userId);
    }
  }
  return [...rows.entries()]
    .map(([departmentId, row]) => ({
      departmentId,
      name: row.name,
      employeesCount: row.employees.size,
      sessionsCount: row.sessionsCount,
      completedCount: row.completed.length,
      averagePercentage: average(row.completed),
      noCompletionCount: row.employees.size - row.completedEmployees.size,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function summaryOf(employees: ScopedEmployee[], rows: ManagerAnalyticsEmployeeRow[], sessions: AnalyticsRow[], counts: Record<Band, number>) {
  const own = sessions.filter((session) => !session.self);
  return {
    totalEmployees: employees.length,
    totalSessions: own.length,
    completedSessions: own.filter((session) => session.instance.status === 'completed').length,
    selfCompletedCount: sessions.length - own.length,
    averagePercentage: average(sessions.filter(isScored).map((session) => session.instance.percentage)) ?? 0,
    lowCount: counts.low,
    highCount: counts.high,
    noCompletionCount: rows.filter((row) => row.completedCount === 0).length,
  };
}
