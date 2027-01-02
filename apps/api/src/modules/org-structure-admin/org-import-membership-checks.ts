import { UUID_RE, type Db, type Problem, type Row, type ValidationError } from './org-import-rows.js';
import type { ImportMode } from './org-structure-admin.schemas.js';

async function membershipFacts(db: Db, rows: Row[], organizationId: string) {
  const userIds = [...new Set(rows.map(r => r.userId))]; const validUserIds = userIds.filter(id => UUID_RE.test(id ?? '')); const departmentCodes = [...new Set(rows.map(r => r.departmentCode))]; const positionCodes = [...new Set(rows.map(r => r.positionCode).filter(Boolean))];
  const [users, departments, positions, current] = await Promise.all([
    db.user.findMany({ where: { organizationId, id: { in: validUserIds } }, select: { id: true, status: true } }),
    db.department.findMany({ where: { organizationId, code: { in: departmentCodes } }, select: { id: true, code: true, status: true } }),
    db.position.findMany({ where: { organizationId, code: { in: positionCodes } }, select: { id: true, code: true, status: true } }),
    db.departmentMembership.findMany({ where: { organizationId, effectiveTo: null, userId: { in: validUserIds } }, select: { userId: true, department: { select: { code: true } }, isPrimary: true, effectiveFrom: true } }),
  ]);
  return {
    users: new Map(users.map(x => [x.id, x])),
    departments: new Map(departments.map(x => [x.code!, x])),
    positions: new Map(positions.map(x => [x.code, x])),
    current,
  };
}

type Facts = Awaited<ReturnType<typeof membershipFacts>>;

const isActive = (record: { status: string } | undefined) => record?.status === 'active';

/** The values of the row taken by themselves. */
function valueProblems(row: Row, { users, departments, positions }: Facts): Problem[] {
  const problems: Problem[] = [];
  if (!isActive(users.get(row.userId!))) problems.push({ field: 'userId', message: 'User is unknown or inactive' });
  if (!isActive(departments.get(row.departmentCode!))) problems.push({ field: 'departmentCode', message: 'Department is unknown or archived' });
  if (!['PRIMARY','ADDITIONAL'].includes(row.membershipType!)) problems.push({ field: 'membershipType', message: 'Must be PRIMARY or ADDITIONAL' });
  if (row.positionCode && !isActive(positions.get(row.positionCode))) problems.push({ field: 'positionCode', message: 'Position is unknown or archived' });
  if (row.effectiveFrom && Number.isNaN(Date.parse(row.effectiveFrom))) problems.push({ field: 'effectiveFrom', message: 'Invalid date' });
  return problems;
}

/** A new primary membership cannot start before the one it replaces. */
function startsTooEarly(row: Row, prior: Facts['current'][number]) {
  if (prior.department.code === row.departmentCode || !row.effectiveFrom) return false;
  const newFrom = Date.parse(row.effectiveFrom);
  return !Number.isNaN(newFrom) && newFrom < prior.effectiveFrom.getTime();
}

/** The row against the memberships people hold now. */
function currentProblems(row: Row, mode: ImportMode, { current }: Facts): Problem[] {
  const problems: Problem[] = [];
  const same = current.find(x => x.userId === row.userId && x.department.code === row.departmentCode);
  if (mode === 'CREATE_ONLY' && same) problems.push({ field: 'departmentCode', message: 'Current membership already exists' });
  const priorPrimary = current.find(x => x.userId === row.userId && x.isPrimary);
  if (row.membershipType !== 'PRIMARY' || !priorPrimary) return problems;
  if (mode === 'CREATE_ONLY') problems.push({ field: 'membershipType', message: 'User already has a primary membership' });
  if (mode === 'UPSERT' && startsTooEarly(row, priorPrimary)) problems.push({ field: 'effectiveFrom', message: 'Effective date cannot be earlier than the current primary membership it would replace' });
  return problems;
}

export async function validateMemberships(db: Db, rows: Row[], mode: ImportMode, organizationId: string): Promise<ValidationError[]> {
  const intents = new Set<string>();
  const facts = await membershipFacts(db, rows, organizationId);
  return rows.flatMap((row, i) => {
    const intent = `${row.userId}:${row.departmentCode}`;
    const repeated: Problem[] = intents.has(intent) ? [{ field: 'userId', message: 'Duplicate membership intent' }] : [];
    intents.add(intent);
    return [...repeated, ...valueProblems(row, facts), ...currentProblems(row, mode, facts)].map((problem) => ({ row: i + 2, ...problem }));
  });
}
