import { z } from 'zod';

const KINDS = ['checklist', 'course', 'material', 'longread'] as const;
export type WorkplaceKind = (typeof KINDS)[number];

const latitude = z.number().min(-90).max(90);
const longitude = z.number().min(-180).max(180);

/** A point is either both numbers or none: half a point cannot be measured against. */
const pointIsWhole = (value: { latitude?: number | null; longitude?: number | null }) => (value.latitude == null) === (value.longitude == null);
const pointIssue = { message: 'Latitude and longitude go together', path: ['latitude'] };

const base = z.object({
  name: z.string().trim().min(1).max(120),
  departmentId: z.guid().nullable(),
  kind: z.enum(KINDS),
  targetId: z.guid(),
  latitude: latitude.nullable(),
  longitude: longitude.nullable(),
  mapOnly: z.boolean().optional(),
});

export const createWorkplaceSchema = base.partial({ departmentId: true, latitude: true, longitude: true }).refine(pointIsWhole, pointIssue);
export const updateWorkplaceSchema = base.partial().refine((value) => Object.keys(value).length > 0, { message: 'Nothing to change' }).refine(pointIsWhole, pointIssue);

export const geoMapQuerySchema = z.object({
  days: z.coerce.number().int().refine((value) => [7, 30, 90].includes(value), { message: 'days must be 7, 30 or 90' }).default(30),
});

/** `policy` is the existing organization-wide choice of the checklist sessions; `radiusMeters` is the allowed distance from the workplace. */
export const geoRulesSchema = z.object({
  policy: z.enum(['off', 'optional', 'required']).optional(),
  radiusMeters: z.number().int().min(10).max(5000).optional(),
  requirePhoto: z.boolean().optional(),
}).refine((value) => value.policy !== undefined || value.radiusMeters !== undefined || value.requirePhoto !== undefined, { message: 'Nothing to change' });

export const resolveParamSchema = z.object({ token: z.string().trim().min(16).max(64).regex(/^[A-Za-z0-9_-]+$/) });
