import { z } from 'zod';
import { richTextSchema } from '@lms/shared/rich-text';

import { paginationQuerySchema } from '../../common/pagination.schema.js';

/** Plan invariant: adjacency-list tree, PostgreSQL recursive CTE traversal, 32-level cap. */
export const MAX_DEPARTMENT_DEPTH = 32;

export const departmentStatusSchema = z.enum(['active', 'archived']);
export const departmentManagerModeSchema = z.enum(['LOCAL', 'INHERIT', 'MERGE']);

const departmentCodeSchema = z.string().trim().min(1).max(60);
const departmentNameSchema = z.string().trim().min(1).max(160);
const departmentDescriptionSchema = richTextSchema(1000);
const departmentAddressSchema = z.string().trim().min(1).max(300);
const departmentTimezoneSchema = z.string().trim().min(1).max(64).refine((value) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}, 'Unknown time zone');
const departmentLanguageSchema = z.enum(['ru', 'en', 'kk', 'zh']);
const sortOrderSchema = z.number().int().min(0).max(1_000_000);

export const createDepartmentSchema = z.object({
  organizationId: z.guid(),
  parentId: z.guid().optional(),
  departmentTypeId: z.guid().optional(),
  name: departmentNameSchema,
  code: departmentCodeSchema.optional(),
  description: departmentDescriptionSchema.optional(),
  address: departmentAddressSchema.optional(),
  timezone: departmentTimezoneSchema.optional(),
  language: departmentLanguageSchema.optional(),
  sortOrder: sortOrderSchema.default(0),
  directManagerMode: departmentManagerModeSchema.default('LOCAL'),
  functionalManagerMode: departmentManagerModeSchema.default('LOCAL'),
});
export type CreateDepartmentInput = z.infer<typeof createDepartmentSchema>;

export const updateDepartmentSchema = z
  .object({
    name: departmentNameSchema,
    departmentTypeId: z.guid().nullable(),
    code: departmentCodeSchema.nullable(),
    description: departmentDescriptionSchema.nullable(),
    address: departmentAddressSchema.nullable(),
    timezone: departmentTimezoneSchema.nullable(),
    language: departmentLanguageSchema.nullable(),
    sortOrder: sortOrderSchema,
  })
  .partial();
export type UpdateDepartmentInput = z.infer<typeof updateDepartmentSchema>;

export const moveDepartmentSchema = z.object({
  parentId: z.guid().nullable(),
});
export type MoveDepartmentInput = z.infer<typeof moveDepartmentSchema>;

export const listDepartmentsQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().min(1).max(120).optional(),
  departmentTypeId: z.guid().optional(),
  status: departmentStatusSchema.optional(),
});
export type ListDepartmentsQuery = z.infer<typeof listDepartmentsQuerySchema>;

export const departmentStatusFilterQuerySchema = z.object({
  status: departmentStatusSchema.optional(),
});
export type DepartmentStatusFilterQuery = z.infer<typeof departmentStatusFilterQuerySchema>;

export const createDepartmentTypeSchema = z.object({
  organizationId: z.guid(),
  code: departmentCodeSchema,
  name: departmentNameSchema,
  sortOrder: sortOrderSchema.default(0),
});
export type CreateDepartmentTypeInput = z.infer<typeof createDepartmentTypeSchema>;

export const updateDepartmentTypeSchema = z
  .object({
    code: departmentCodeSchema,
    name: departmentNameSchema,
    sortOrder: sortOrderSchema,
  })
  .partial();
export type UpdateDepartmentTypeInput = z.infer<typeof updateDepartmentTypeSchema>;
