import type { Prisma } from '@prisma/client';

import { canEditField, type FieldDefinition, type FieldLabels, type FieldOption, type FieldViewer } from './user-field-values.js';

type DefinitionRow = Prisma.UserFieldDefinitionGetPayload<object>;

export function toDefinition(row: DefinitionRow): FieldDefinition {
  return {
    id: row.id, key: row.key, labels: row.labels as FieldLabels, type: row.type, required: row.required, isUnique: row.isUnique, searchable: row.searchable, inFilters: row.inFilters,
    options: (row.options as FieldOption[] | null) ?? null, visibleTo: row.visibleTo, editableBy: row.editableBy, sortOrder: row.sortOrder, archivedAt: row.archivedAt,
  };
}

/** The definition as an administrator sees it. */
export function presentDefinition(definition: FieldDefinition, valueCount?: number) {
  return {
    id: definition.id, key: definition.key, labels: definition.labels, type: definition.type, required: definition.required, unique: definition.isUnique,
    searchable: definition.searchable, inFilters: definition.inFilters, options: definition.options, visibleTo: definition.visibleTo, editableBy: definition.editableBy,
    sortOrder: definition.sortOrder, archived: definition.archivedAt !== null, ...(valueCount === undefined ? {} : { valueCount }),
  };
}

/** The definition as a non-administrator sees it: no rights lists, only whether they may change the value. */
export function presentDefinitionFor(definition: FieldDefinition, viewer: FieldViewer) {
  return {
    key: definition.key, labels: definition.labels, type: definition.type, required: definition.required, unique: definition.isUnique, searchable: definition.searchable, inFilters: definition.inFilters,
    options: definition.options?.filter((option) => !option.archived) ?? null, sortOrder: definition.sortOrder, editable: canEditField(definition, viewer),
  };
}

export function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: string }).code === 'P2002';
}
