import { BadRequestException, ForbiddenException } from '@nestjs/common';

import { canEditField, canSeeField, isEmptyInput, normalizeFieldValue, type FieldDefinition, type FieldViewer, type NormalizeFailure } from './user-field-values.js';
import type { CustomFieldValues } from './user-fields.schemas.js';

export type FieldWrite =
  | { definition: FieldDefinition; clear: true }
  | { definition: FieldDefinition; clear?: false; value: string; normalized: string };
type FieldProblem = { key: string; status: 400 | 403; message: string };
export type FieldChange = { key: string; from: string | number | boolean | null; to: string | number | boolean | null; unique: boolean };

type Checked = { write: FieldWrite } | { problem: FieldProblem };

const REJECTIONS: Record<NormalizeFailure, (key: string) => string> = {
  option: (key) => `The value of "${key}" is not one of the options`,
  tooLong: (key) => `The value of "${key}" is too long`,
  invalid: (key) => `The value of "${key}" is not valid`,
};

const missing = (key: string): FieldProblem => ({ key, status: 400, message: `The field "${key}" is required` });

/** One value of the input: what to write, or why it cannot be written. */
function checkValue(definition: FieldDefinition | undefined, { key, raw }: { key: string; raw: unknown },
  viewer: FieldViewer, current?: ReadonlyMap<string, string>): Checked {
  if (!definition || definition.archivedAt || !canSeeField(definition, viewer)) return { problem: { key, status: 400, message: `Unknown field "${key}"` } };
  if (!canEditField(definition, viewer)) return { problem: { key, status: 403, message: `The field "${key}" cannot be changed by you` } };
  if (isEmptyInput(raw)) return definition.required ? { problem: missing(key) } : { write: { definition, clear: true } };
  const result = normalizeFieldValue(definition, raw, current?.get(definition.id));
  if (!result.ok) return { problem: { key, status: 400, message: REJECTIONS[result.code](key) } };
  return { write: { definition, value: result.value, normalized: result.normalized } };
}

/** The required fields a new person was not given. */
function missingRequired(definitions: FieldDefinition[], viewer: FieldViewer, input: CustomFieldValues) {
  const provided = new Set(Object.keys(input));
  return definitions
    .filter((definition) => definition.required && !definition.archivedAt && canEditField(definition, viewer) && !provided.has(definition.key))
    .map((definition) => missing(definition.key));
}

/**
 * Checks the values a client sends against the active definitions, without touching the database. A field the viewer cannot see is
 * reported exactly like a field that does not exist; a visible field the viewer may not change is a 403.
 */
export function validateFieldValues(
  definitions: FieldDefinition[], viewer: FieldViewer, input: CustomFieldValues,
  options: { mode: 'create' | 'update'; current?: ReadonlyMap<string, string> },
): { writes: FieldWrite[]; problems: FieldProblem[] } {
  const byKey = new Map(definitions.map((definition) => [definition.key, definition]));
  const writes: FieldWrite[] = [];
  const problems: FieldProblem[] = [];
  for (const [key, raw] of Object.entries(input)) {
    const checked = checkValue(byKey.get(key), { key, raw }, viewer, options.current);
    if ('problem' in checked) problems.push(checked.problem);
    else writes.push(checked.write);
  }
  if (options.mode === 'create') problems.push(...missingRequired(definitions, viewer, input));
  return { writes, problems };
}

export function throwProblem(problem: FieldProblem): never {
  if (problem.status === 403) throw new ForbiddenException(problem.message);
  throw new BadRequestException(problem.message);
}
