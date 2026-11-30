import { randomUUID } from 'node:crypto';

import { Prisma } from '@prisma/client';
import type { PrismaClient } from '@prisma/client';

type TransactionClient = Prisma.TransactionClient;

export type OrgStructureEventType =
  | 'department.created'
  | 'department.updated'
  | 'department.moved'
  | 'department.archived'
  | 'department.restored'
  | 'department.manager_modes_updated'
  | 'department_type.created'
  | 'department_type.updated'
  | 'department_type.archived'
  | 'department_type.restored'
  | 'department_membership.created'
  | 'department_membership.closed'
  | 'department_membership.transferred'
  | 'department_membership.bulk_transferred'
  | 'department_membership.legacy_position_migrated'
  | 'department_manager.created'
  | 'department_manager.closed'
  | 'position.created'
  | 'position.updated'
  | 'position.archived'
  | 'position.restored'
  | 'reporting_line.created'
  | 'reporting_line.updated'
  | 'reporting_line.closed'
  | 'org_structure.import_committed'
  | 'org_external_reference.created'
  | 'org_external_reference.deleted';

export type RecordOrgStructureEventInput = {
  organizationId: string;
  actorId: string | null;
  entityType: 'department' | 'department_type' | 'department_membership' | 'department_manager' | 'position' | 'reporting_line' | 'org_structure_import' | 'org_external_reference';
  entityId: string;
  eventType: OrgStructureEventType;
  operationId: string;
  /** Never put secrets, tokens, raw CSV, email lists, or a full request body here. */
  metadata?: Record<string, unknown>;
};

/**
 * Plan invariant #21: critical org-structure changes are recorded in OrgStructureEvent in
 * the SAME transaction as the domain mutation — unlike AuditLogService's best-effort
 * fire-and-forget write, a failure here must roll back the mutation it describes, so this
 * takes the active transaction client directly and never swallows errors.
 */
export async function recordOrgStructureEvent(
  client: TransactionClient,
  input: RecordOrgStructureEventInput,
): Promise<void> {
  await client.orgStructureEvent.create({
    data: {
      organizationId: input.organizationId,
      actorId: input.actorId,
      entityType: input.entityType,
      entityId: input.entityId,
      eventType: input.eventType,
      operationId: input.operationId,
      metadata: (input.metadata ?? {}) as Prisma.InputJsonValue,
    },
  });
}

export function newOperationId(): string {
  return randomUUID();
}

export const MAX_SERIALIZATION_RETRIES = 5;

/**
 * Runs `fn` in a Serializable transaction, retrying on Postgres serialization failures
 * (Prisma error code P2034) up to `maxAttempts` times, per plan invariant #19. Used for
 * reparent, where two concurrent moves (A under B, B under A) must never both commit.
 */
export async function runSerializableWithRetry<T>(
  prisma: PrismaClient,
  fn: (client: TransactionClient) => Promise<T>,
  maxAttempts = MAX_SERIALIZATION_RETRIES,
  transactionOptions: { maxWait?: number; timeout?: number } = {},
): Promise<T> {
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await prisma.$transaction(fn, { isolationLevel: 'Serializable', ...transactionOptions });
    } catch (error) {
      const isSerializationFailure =
        error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034';
      if (!isSerializationFailure || attempt === maxAttempts) throw error;
      // Short jittered backoff: immediate retries of two identical concurrent requests can all
      // collide with a slower winner and exhaust the attempts before it commits.
      await new Promise((resolve) => setTimeout(resolve, attempt * 60 + Math.floor(Math.random() * 60)));
    }
  }
  throw new Error('unreachable: runSerializableWithRetry exhausted attempts without returning or throwing');
}
