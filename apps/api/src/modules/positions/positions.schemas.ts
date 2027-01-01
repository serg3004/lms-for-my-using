import { z } from 'zod';
import { richTextSchema } from '@lms/shared/rich-text';

import { paginationQuerySchema } from '../../common/pagination.schema.js';

export const positionStatusSchema = z.enum(['active', 'archived']);

const positionCodeSchema = z.string().trim().min(1).max(60);
const positionTitleSchema = z.string().trim().min(1).max(160);
const positionDescriptionSchema = richTextSchema(1000);

export const createPositionSchema = z.object({
  organizationId: z.guid(),
  code: positionCodeSchema,
  title: positionTitleSchema,
  description: positionDescriptionSchema.optional(),
});
export type CreatePositionInput = z.infer<typeof createPositionSchema>;

export const updatePositionSchema = z
  .object({
    code: positionCodeSchema,
    title: positionTitleSchema,
    description: positionDescriptionSchema.nullable(),
  })
  .partial();
export type UpdatePositionInput = z.infer<typeof updatePositionSchema>;

export const listPositionsQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().min(1).max(120).optional(),
  status: positionStatusSchema.optional(),
});
export type ListPositionsQuery = z.infer<typeof listPositionsQuerySchema>;

/** What the routes answer with. The database test of the positions checks real answers against these. */
export const positionResponseSchema = z.strictObject({
  id: z.guid(),
  organizationId: z.guid(),
  code: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  status: positionStatusSchema,
  archivedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const positionPageResponseSchema = z.strictObject({
  items: z.array(positionResponseSchema),
  page: z.int(),
  pageSize: z.int(),
  total: z.int(),
});
