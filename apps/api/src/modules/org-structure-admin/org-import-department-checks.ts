import { MAX_DEPARTMENT_DEPTH } from '../departments/public.js';
import { CLEAR, ROOT, UUID_RE, type Db, type Problem, type Row, type ValidationError } from './org-import-rows.js';
import type { ImportMode } from './org-structure-admin.schemas.js';

const MANAGER_MODE_FIELDS = ['directManagerMode','functionalManagerMode'];
const MANAGER_ID_FIELDS = ['directManagerUserIds','functionalManagerUserIds'];

async function departmentFacts(db: Db, rows: Row[], organizationId: string) {
  const existing = await db.department.findMany({ where: { organizationId }, select: { code: true, status: true, parent: { select: { code: true } } } });
  const existingByCode = new Map(existing.filter(x => x.code).map(x => [x.code!, x]));
  const types = new Map((await db.departmentType.findMany({ where: { organizationId }, select: { code: true, isActive: true } })).map(x => [x.code, x]));
  const managerIds = [...new Set(rows.flatMap(row => [row.directManagerUserIds, row.functionalManagerUserIds].flatMap(value => value && value !== CLEAR ? value.split(';') : [])).filter(Boolean))];
  const activeManagers = new Set((await db.user.findMany({ where: { organizationId, id: { in: managerIds.filter(id => UUID_RE.test(id)) }, status: 'active' }, select: { id: true } })).map(user => user.id));
  const parents = new Map(existing.filter(x => x.code).map(x => [x.code!, x.parent?.code ?? null]));
  return { existingByCode, types, activeManagers, parents };
}

type Facts = Awaited<ReturnType<typeof departmentFacts>>;

/** The code and the name of a row; `codes` are the codes of the rows before it. */
function identityProblems(row: Row, mode: ImportMode, facts: Facts, codes: Set<string>): Problem[] {
  const problems: Problem[] = []; const code = row.code!;
  if (!code || code.length > 60) problems.push({ field: 'code', message: 'Code is required and must be at most 60 characters' });
  if (!row.name || row.name.length > 160) problems.push({ field: 'name', message: 'Name is required and must be at most 160 characters' });
  if (codes.has(code)) problems.push({ field: 'code', message: 'Duplicate code in file' }); codes.add(code);
  if (mode === 'CREATE_ONLY' && facts.existingByCode.has(code)) problems.push({ field: 'code', message: 'Department already exists' });
  if (facts.existingByCode.get(code)?.status === 'archived') problems.push({ field: 'code', message: 'Archived department cannot be updated' });
  return problems;
}

function settingProblems(row: Row, { types }: Facts): Problem[] {
  const problems: Problem[] = [];
  if (row.typeCode && row.typeCode !== CLEAR && !types.get(row.typeCode)?.isActive) problems.push({ field: 'typeCode', message: 'Department type is unknown or archived' });
  if (row.sortOrder && (!/^\d+$/.test(row.sortOrder) || Number(row.sortOrder) > 1_000_000)) problems.push({ field: 'sortOrder', message: 'Invalid sort order' });
  for (const field of MANAGER_MODE_FIELDS) if (row[field] && !['LOCAL','INHERIT','MERGE'].includes(row[field]!)) problems.push({ field, message: 'Invalid manager mode' });
  return problems;
}

function managerProblems(row: Row, { activeManagers }: Facts): Problem[] {
  const problems: Problem[] = [];
  for (const field of MANAGER_ID_FIELDS) {
    const ids = row[field] && row[field] !== CLEAR ? row[field]!.split(';').filter(Boolean) : [];
    if (new Set(ids).size !== ids.length) problems.push({ field, message: 'Duplicate manager' });
    if (ids.some(id => !activeManagers.has(id))) problems.push({ field, message: 'Manager is unknown or inactive' });
  }
  return problems;
}

/** The parent each department will have once the row is applied. */
function planParent(row: Row, { existingByCode, parents }: Facts) {
  const code = row.code!;
  if (row.parentCode === ROOT) parents.set(code, null);
  else if (row.parentCode) parents.set(code, row.parentCode);
  else if (!existingByCode.has(code)) parents.set(code, null);
}

/** Why walking up from the department never ends or goes too deep. */
function chainProblem(code: string, parents: Facts['parents']): string | null {
  const seen = new Set<string>(); let cursor: string | null | undefined = code; let depth = 0;
  while (cursor) {
    if (seen.has(cursor)) return 'Cycle detected';
    seen.add(cursor); cursor = parents.get(cursor); depth += 1;
    if (depth > MAX_DEPARTMENT_DEPTH) return `Depth exceeds ${MAX_DEPARTMENT_DEPTH}`;
  }
  return null;
}

/** The tree the file would leave behind: every parent exists and is active, no cycles, no excessive depth. */
function treeProblems(rows: Row[], { existingByCode, parents }: Facts) {
  const errors: ValidationError[] = [];
  const rowOf = (code: string) => rows.findIndex(r => r.code === code) + 2;
  for (const [code, parent] of parents) {
    if (parent && !parents.has(parent)) errors.push({ row: rowOf(code) || 2, field: 'parentCode', message: `Unknown parent ${parent}` });
    else if (parent && existingByCode.get(parent)?.status === 'archived') errors.push({ row: rowOf(code) || 2, field: 'parentCode', message: `Archived department cannot be used as parent: ${parent}` });
    const message = chainProblem(code, parents);
    if (message) errors.push({ row: Math.max(2, rowOf(code)), field: 'parentCode', message });
  }
  return errors;
}

export async function validateDepartments(db: Db, rows: Row[], mode: ImportMode, organizationId: string): Promise<ValidationError[]> {
  const codes = new Set<string>();
  const facts = await departmentFacts(db, rows, organizationId);
  const errors = rows.flatMap((row, i) => {
    const problems = [...identityProblems(row, mode, facts, codes), ...settingProblems(row, facts), ...managerProblems(row, facts)];
    planParent(row, facts);
    return problems.map((problem) => ({ row: i + 2, ...problem }));
  });
  return [...errors, ...treeProblems(rows, facts)];
}
