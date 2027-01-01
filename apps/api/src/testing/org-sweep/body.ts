import { isIdentifierField, tablesOfField } from './identifiers.js';

/**
 * Builds a body the validation of a route accepts, from nothing but its answers: send, read what is wrong, correct,
 * send again. No list of bodies to keep up to date with the API.
 */
export type Detail = { field?: string; message: string; code?: string };
export type Ids = (table: string) => string | undefined;

/** Fields that may hold a reference and are not required, so validation never asks for them. */
export const OPTIONAL_REFERENCES = [
  'userId', 'userIds', 'learnerId', 'learnerIds', 'observerId', 'managerId', 'instructorId', 'courseId', 'courseIds', 'lessonId',
  'departmentId', 'departmentIds', 'parentId', 'positionId', 'positionIds', 'groupId', 'groupIds', 'folderId', 'assessmentId', 'checklistId',
  'longreadId', 'materialId', 'roleId', 'competencyId', 'templateId', 'workplaceId', 'ids',
];

export function referenceValue(name: string, ids: Ids, variant: number, fallback: string[]): unknown {
  const named = tablesOfField(name);
  const tables = named.length ? named : fallback;
  const found = tables.map(ids).filter((id): id is string => Boolean(id));
  const id = found[variant % Math.max(found.length, 1)];
  if (id === undefined) return undefined;
  return /Ids$|^ids$/.test(name) ? [id] : id;
}

function containerOf(body: Record<string, unknown>, path: string[]) {
  let node: Record<string, unknown> = body;
  for (const [index, key] of path.slice(0, -1).entries()) {
    if (typeof node[key] !== 'object' || node[key] === null) node[key] = /^\d+$/.test(path[index + 1]!) ? [] : {};
    node = node[key] as Record<string, unknown>;
  }
  return node;
}

const EXPECTED: Record<string, () => unknown> = {
  string: () => 'sweep text', number: () => 1, int: () => 1, boolean: () => true, array: () => [], object: () => ({}),
  date: () => new Date().toISOString(), record: () => ({}),
};

/** What one validation message asks for; `undefined` means the message says nothing usable. */
function asked(detail: Detail): unknown {
  const option = /expected (?:one of )?"([^"]*)"/.exec(detail.message)?.[1];
  if (option !== undefined) return option;
  const type = /expected (\w+), received/.exec(detail.message)?.[1];
  if (type && EXPECTED[type]) return EXPECTED[type]();
  if (/is required$/.test(detail.message)) return 'sweep text';
  if (/must be in the future/.test(detail.message)) return new Date(Date.now() + 86_400_000).toISOString();
  if (/email/i.test(detail.message)) return 'sweep@example.test';
  if (/datetime/i.test(detail.message)) return new Date().toISOString();
  if (/ISO date/i.test(detail.message)) return new Date().toISOString().slice(0, 10);
  if (/url/i.test(detail.message)) return 'https://example.test/sweep';
  const characters = /expected string to have >=?(\d+)/.exec(detail.message)?.[1];
  if (characters) return 'x'.repeat(Number(characters));
  const bound = /expected number to be >=?(\d+)/.exec(detail.message)?.[1];
  if (bound) return Number(bound) + 1;
  return undefined;
}

function removeUnknown(body: Record<string, unknown>, detail: Detail): boolean {
  if (!/Unrecognized key/.test(detail.message)) return false;
  const parent = detail.field ? containerOf(body, [...detail.field.split('.'), '_']) : body;
  for (const match of detail.message.matchAll(/"([^"]+)"/g)) delete parent[match[1]!];
  return true;
}

export type Fill = { ids: Ids; variant: number; fallback: string[] };

/** A list of records under a name without `Ids` (`places`): one record, as the list that was asked for. */
const asList = (value: unknown, detail: Detail) => (/expected array, received/.test(detail.message) && !Array.isArray(value) ? [value] : value);

function correctOne(body: Record<string, unknown>, detail: Detail, fill: Fill): boolean {
  if (removeUnknown(body, detail)) return true;
  if (!detail.field) return false;
  const path = detail.field.split('.');
  const parent = containerOf(body, path);
  const key = path[path.length - 1]!;
  const named = /^\d+$/.test(key) ? path[path.length - 2] ?? key : key;
  if (/expected array to have/.test(detail.message)) {
    const element = isIdentifierField(named) ? referenceValue(named.replace(/s$/, ''), fill.ids, fill.variant, fill.fallback) : {};
    parent[key] = [element ?? 'sweep'];
    return true;
  }
  // `options.0.id` is the caller's own label of an entry, not a record — unless validation insists on an identifier.
  const label = named === 'id' && path.length > 1;
  const reference = (isIdentifierField(named) && !label) || /UUID|GUID/.test(detail.message) ? referenceValue(named, fill.ids, fill.variant, fill.fallback) : undefined;
  const value = reference ?? asked(detail);
  if (value === undefined) return false;
  parent[key] = asList(value, detail);
  return true;
}

/** True when the body changed, so it is worth sending again. */
export function correct(body: Record<string, unknown>, details: Detail[], fill: Fill): boolean {
  let changed = false;
  for (const detail of details) changed = correctOne(body, detail, fill) || changed;
  return changed;
}
