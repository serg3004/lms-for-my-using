import { NotFoundException } from '@nestjs/common';
import type { ChecklistScoreRevision, Prisma } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { runSerializableWithRetry } from '../departments/public.js';
import type { ChecklistSessionReplays } from './checklist-session-replays.js';
import type { ChecklistsService } from './checklists.service.js';
import type { ChecklistScoreFormula } from './checklists.schemas.js';

type CachedRevision = Omit<ChecklistScoreRevision, 'formula'> & { formula?: ChecklistScoreFormula; scored?: boolean };

/**
 * The client needs to know whether `newPercentage` is a real score or the placeholder 0
 * computeInstanceScore() returns for an all-skipped, not-scored instance -- otherwise it
 * can't tell "recalculated to 0%" from "still not scored" apart. `ChecklistInstance.scored`
 * can't answer this for a *replay*: it's mutable (a later submitItemResult() can change it),
 * so reading it for an old cached response would return today's value, not the one this
 * exact recalculation actually produced. `ChecklistScoreRevision.newScored` is the immutable
 * historical fact instead -- re-reading it by the cached revision's own id is correct no
 * matter how much has happened to the instance since, and also covers cache rows written
 * before this response started including `scored` at all (raw historical JSON, never
 * migrated): those fall back to the same lookup.
 */
async function replayedRevision(tx: Prisma.TransactionClient, cached: CachedRevision) {
  const historical = cached.scored === undefined || cached.formula === undefined
    ? await tx.checklistScoreRevision.findUnique({ where: { id: cached.id }, select: { newScored: true, formula: true } })
    : null;
  const scored = cached.scored ?? historical?.newScored ?? false;
  const formula = cached.formula ?? historical?.formula ?? 'snapshot';
  return { revision: { ...cached, scored, newScored: cached.newScored ?? scored, formula }, previousPercentage: cached.previousPercentage, newPercentage: cached.newPercentage, replayed: true };
}

/** An administrator's recount of a score. */
export class ChecklistSessionRecalculation {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
    private readonly replays: ChecklistSessionReplays,
    private readonly checklistsService: ChecklistsService,
  ) {}

  /**
   * PR 300 — admin-only recalculate: re-derives the score purely from persisted
   * `ChecklistItemResult` rows + the immutable template snapshot (`ChecklistsService.
   * computeInstanceScore`), never touching status or results. Always records a
   * `ChecklistScoreRevision` -- even a no-op recalculation is a meaningful audit event ("an admin
   * explicitly re-checked this score") -- inside a Serializable transaction with retry so a
   * concurrent item-result submission can't race the recalculation into a stale write.
   *
   * PR 301: unlike the lifecycle transitions, recalculate has no version/status guard at all
   * (deliberately -- PR 300 wants every explicit re-check recorded, no-op or not), so without an
   * idempotency key a bare network retry of the same request would write a second, spurious
   * revision. `idempotencyKey` is checked first and, on a hit, replays the first call's revision
   * without touching the audit log a second time.
   */
  async recalculateScore(
    ...args: [
      sessionId: string, organizationId: string, reason: string, actorId: string, scope: object,
      idempotencyKey?: string, formula?: ChecklistScoreFormula,
    ]
  ) {
    const [sessionId, organizationId, reason, actorId, scope, idempotencyKey, formula = 'snapshot'] = args;
    const idempotencyScope = 'session.recalculate';
    const { revision, previousPercentage, newPercentage, replayed } = await runSerializableWithRetry(this.prisma, async (tx) => {
      const cached = await this.replays.findIdempotentResponse<CachedRevision>(tx, organizationId, idempotencyScope, idempotencyKey);
      if (cached) return replayedRevision(tx, cached);

      const session = await tx.checklistSession.findFirst({
        where: { id: sessionId, organizationId, deletedAt: null, ...scope },
        select: {
          id: true,
          instanceId: true,
          instance: { select: { status: true, percentage: true, passed: true } },
        },
      });
      if (!session) throw new NotFoundException('Checklist session not found');

      const revisionWithScored = await this.writeRevision(tx, session, { organizationId, reason, actorId, formula });
      await this.replays.recordIdempotentResponse(tx, organizationId, idempotencyScope, idempotencyKey, revisionWithScored);

      return { revision: revisionWithScored, previousPercentage: session.instance.percentage, newPercentage: revisionWithScored.newPercentage, replayed: false };
    });

    // A replayed retry didn't mutate anything the first call hadn't already audited -- recording
    // a second audit-log entry for it would misrepresent the timeline as two recalculations.
    if (!replayed) {
      await this.auditLog.record({
        organizationId,
        actorId,
        action: 'checklist_score_revision.created',
        targetType: 'checklist_instance',
        targetId: revision.instanceId,
        summary: `Recalculated checklist score (${previousPercentage}% -> ${newPercentage}%)`,
        metadata: { sessionId, reason, formula },
      });
    }

    return revision;
  }

  /** The new score of one recount, written with its history entry. */
  private async writeRevision(
    tx: Prisma.TransactionClient,
    session: { id: string; instanceId: string; instance: { status: string; percentage: number; passed: boolean } },
    by: { organizationId: string; reason: string; actorId: string; formula: ChecklistScoreFormula },
  ) {
    const { organizationId, reason, actorId, formula } = by;
    const sessionId = session.id;
    const { totalScore, maxScore, scored, percentage, passThreshold } = await this.checklistsService.computeInstanceScore(
      session.instanceId,
      organizationId,
      tx,
      formula,
    );
    const passed = scored && session.instance.status === 'completed' && percentage >= passThreshold;

    const createdRevision = await tx.checklistScoreRevision.create({
      data: {
        organizationId,
        instanceId: session.instanceId,
        formula,
        previousPercentage: session.instance.percentage,
        newPercentage: percentage,
        previousPassed: session.instance.passed,
        newPassed: passed,
        newScored: scored,
        reason,
        actorUserId: actorId,
      },
    });

    await tx.checklistInstance.update({
      where: { id: session.instanceId },
      data: { totalScore, maxScore, percentage, passed, scored },
    });

    await tx.checklistSessionEvent.create({
      data: {
        organizationId,
        sessionId,
        eventType: 'score_recalculated',
        actorUserId: actorId,
        metadata: { revisionId: createdRevision.id, formula, previousPercentage: session.instance.percentage, newPercentage: percentage },
      },
    });

    return { ...createdRevision, scored };
  }
}
