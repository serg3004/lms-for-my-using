import { z } from 'zod';

/** The eight colours of the reference first, then the ones spaces were made with before. */
export const SPACE_COLORS = ['#4f46e5', '#067647', '#b54708', '#c11574', '#0e7090', '#6941c6', '#b42318', '#344054', '#0ea5e9', '#14b8a6', '#22c55e', '#eab308', '#f97316', '#ef4444', '#ec4899', '#a855f7', '#64748b', '#0f766e', '#b45309'] as const;

const color = z.string().regex(/^#[0-9a-fA-F]{6}$/).transform((value) => value.toLowerCase());

export const createSpaceSchema = z.object({ name: z.string().trim().min(1).max(120), color: color.optional() }).strict();

export const updateSpaceSchema = z.object({ name: z.string().trim().min(1).max(120).optional(), color: color.optional() }).strict()
  .refine((value) => value.name !== undefined || value.color !== undefined, { message: 'Nothing to change' });

export const addSpaceAdminSchema = z.object({
  email: z.string().trim().email().max(320).transform((value) => value.toLowerCase()),
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
}).strict();
