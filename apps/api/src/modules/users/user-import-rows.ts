import { noEmailAddress } from '../../common/no-email.js';
import { checkPassword, describePasswordViolations, type PasswordPolicy } from '../../common/password-policy.js';
import { validateFieldValues, WORK_SCHEDULE_KEY, type UserFieldsService, type FieldViewer } from '../user-fields/public.js';
import { lookupImportDepartment, resolveImportRole } from './user-import.js';
import { hasEmployeeNumber, type ImportRow, type ImportUserData } from './user-service-types.js';
import { importUserItemSchema, type ImportUsersInput } from './users.schemas.js';

/** What the rows of one file are checked against. */
export type ImportRowContext = {
  departments: Array<{ id: string; name: string }>;
  /** The departments a limited registrar may place people in; null without a limit. */
  allowedDepartmentIds: string[] | null;
  batchDepartmentId: string | null;
  isAdmin: boolean;
};

type ParsedRow = ReturnType<typeof importUserItemSchema.parse>;

const isClean = (row: ImportRow) => row.report.errors.length === 0;

function skip(row: ImportRow, message: string) {
  row.report.status = 'skipped';
  row.report.errors.push(message);
}

function unreadableRow(rawUser: Record<string, unknown>, index: number, errors: string[]): ImportRow {
  const email = typeof rawUser.email === 'string' ? rawUser.email.trim().toLowerCase() : null;
  return { index, data: null, report: { index, email, status: 'skipped', userId: null, errors } };
}

/** PR 501: a row without an email, or with activation by employee number, needs the number and no password of its own. */
function checkIdentity(row: ImportRow, parsed: ParsedRow) {
  const { email, activateByIdentity, customFields } = parsed;
  if (email === undefined && !activateByIdentity) row.report.errors.push('Without an email choose activation by employee number');
  if (activateByIdentity && row.data?.password !== undefined) row.report.errors.push('Activation by employee number cannot be combined with a password');
  if ((email === undefined || activateByIdentity) && !hasEmployeeNumber(customFields)) row.report.errors.push('The employee number is required for a person without an email or with activation by employee number');
}

/** PR 492: the department and the role the row names itself. */
function checkPlacement(row: ImportRow, { department, role }: ParsedRow, context: ImportRowContext) {
  if (department !== undefined) {
    const found = lookupImportDepartment(department, context.departments, context.allowedDepartmentIds);
    if (found.kind === 'found') row.departmentId = found.id;
    else row.report.errors.push(found.kind === 'missing' ? 'Department not found' : found.kind === 'outside' ? 'The department is outside your area' : 'Department name is ambiguous');
  }
  if (role !== undefined) {
    const resolved = resolveImportRole(role);
    if (!resolved) row.report.errors.push('Role not found');
    else if (!context.isAdmin) row.report.errors.push('Roles are granted by an administrator');
    else row.role = resolved;
  }
  // A department-limited registrar places every row in the own tree: by the row's own department or the batch one.
  const unplaced = context.allowedDepartmentIds && row.departmentId === undefined && !context.batchDepartmentId;
  if (unplaced && !row.report.errors.some((message) => message.startsWith('Department') || message.startsWith('The department'))) {
    row.report.errors.push('Department is required');
  }
}

export function readImportRow(rawUser: ImportUsersInput['users'][number], index: number, context: ImportRowContext): ImportRow {
  const parsed = importUserItemSchema.safeParse(rawUser);
  if (!parsed.success) return unreadableRow(rawUser, index, parsed.error.issues.map((issue) => issue.message));

  const rest: Record<string, unknown> = { ...parsed.data };
  for (const own of ['department', 'role', 'customFields', 'activateByIdentity', 'email']) delete rest[own];
  const { customFields, activateByIdentity, email: givenEmail } = parsed.data;
  const data = { ...rest, email: givenEmail ?? noEmailAddress() } as ImportUserData;
  const row: ImportRow = {
    index,
    data,
    ...(customFields ? { customFields } : {}),
    ...(activateByIdentity ? { activateByIdentity: true } : {}),
    report: { index, email: givenEmail ?? null, status: 'valid', userId: null, errors: [] },
  };
  checkIdentity(row, parsed.data);
  checkPlacement(row, parsed.data, context);
  if (!isClean(row)) row.report.status = 'skipped';
  return row;
}

export function markDuplicateEmails(rows: ImportRow[]) {
  const counts = new Map<string, number>();
  for (const row of rows) {
    if (row.data) counts.set(row.data.email, (counts.get(row.data.email) ?? 0) + 1);
  }
  for (const row of rows) {
    if (row.data && (counts.get(row.data.email) ?? 0) > 1) skip(row, 'Duplicate user email in import payload');
  }
}

export function markWeakPasswords(rows: ImportRow[], policy: PasswordPolicy) {
  for (const row of rows) {
    const violations = row.data?.password !== undefined ? checkPassword(row.data.password, policy, row.data) : [];
    if (violations.length > 0) skip(row, `Password: ${describePasswordViolations(violations, policy)}`);
  }
}

export function cleanEmails(rows: ImportRow[]) {
  return rows.filter((row) => row.data && isClean(row)).map((row) => row.data!.email);
}

export function markTakenEmails(rows: ImportRow[], taken: ReadonlySet<string>) {
  for (const row of rows) {
    if (row.data && taken.has(row.data.email)) skip(row, 'User email already exists in organization');
  }
}

/**
 * PR 499: custom field values are checked per row exactly as POST /users checks them (rights, types, required, unique).
 * Answers whether the organization has the work schedule field.
 */
export async function checkCustomFields(fields: UserFieldsService, rows: ImportRow[], organizationId: string, viewer: FieldViewer) {
  const definitions = await fields.loadActive(organizationId);
  const seenUnique = new Set<string>();
  for (const row of rows) {
    if (!row.data || !isClean(row)) continue;
    const { writes, problems } = validateFieldValues(definitions, viewer, row.customFields ?? {}, { mode: 'create' });
    if (problems.length > 0) problems.forEach((problem) => row.report.errors.push(problem.message));
    for (const write of writes) {
      if (write.clear || !write.definition.isUnique) continue;
      const mark = `${write.definition.id}\u0000${write.normalized}`;
      if (seenUnique.has(mark)) row.report.errors.push(`The value of "${write.definition.key}" repeats in the import`);
      seenUnique.add(mark);
    }
    if (isClean(row)) {
      const taken = await fields.takenUniqueFields(organizationId, writes, null);
      taken.forEach((key) => row.report.errors.push(`The value of "${key}" is already used by another person`));
    }
    if (!isClean(row)) row.report.status = 'skipped';
    else row.fieldWrites = writes;
  }
  return definitions.some((definition) => definition.key === WORK_SCHEDULE_KEY);
}
