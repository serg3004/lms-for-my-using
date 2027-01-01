import type { Prisma } from '@prisma/client';

/** A repeated request gets the answer of the first one (idempotency keys). */
export class ChecklistSessionReplays {
  /**
   * PR 301: the shared idempotency-key read half. `scope` distinguishes which endpoint the key
   * belongs to (`session.create`, `session.transition:<action>`, `session.recalculate`) so the
   * same client-chosen key string can never accidentally collide across unrelated operations --
   * the (organizationId, scope, key) tuple is what the unique constraint on
   * ChecklistIdempotencyKey actually enforces. Returns undefined (never throws) when no key was
   * supplied -- the caller always proceeds with a fresh mutation in that case.
   */
  async findIdempotentResponse<T>(
    tx: Prisma.TransactionClient,
    organizationId: string,
    scope: string,
    key: string | undefined,
  ): Promise<T | undefined> {
    if (!key) return undefined;
    const existing = await tx.checklistIdempotencyKey.findUnique({
      where: { organizationId_scope_key: { organizationId, scope, key } },
    });
    return existing ? (existing.responseBody as T) : undefined;
  }

  /** The write half of the pair above -- a no-op when the caller supplied no key. */
  async recordIdempotentResponse(
    tx: Prisma.TransactionClient,
    organizationId: string,
    scope: string,
    key: string | undefined,
    responseBody: unknown,
  ): Promise<void> {
    if (!key) return;
    await tx.checklistIdempotencyKey.create({
      data: { organizationId, scope, key, responseBody: responseBody as Prisma.InputJsonValue },
    });
  }
}
