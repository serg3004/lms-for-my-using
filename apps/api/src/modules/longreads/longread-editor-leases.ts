import { ConflictException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';

export const editorPresenceSchema = z.object({
  sessionId: z.uuid(),
  target: z.object({ kind: z.enum(['chapter', 'block']), id: z.uuid() }).nullable(),
}).strict();

const leasesSchema = z.record(z.string(), z.object({
  kind: z.enum(['chapter', 'block']),
  id: z.uuid(),
  userId: z.uuid(),
  sessionId: z.uuid(),
  name: z.string(),
  expiresAt: z.number(),
}));

export function activeEditorLeases(value: Prisma.JsonValue, now = Date.now()) {
  const leases = leasesSchema.parse(value);
  return Object.values(leases).filter((lease) => lease.expiresAt > now);
}

export function assertNoForeignLeases(value: Prisma.JsonValue, actorId: string | null) {
  if (activeEditorLeases(value).some((lease) => lease.userId !== actorId)) {
    throw new ConflictException('Longread content is being edited');
  }
}
