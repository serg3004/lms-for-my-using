import { contextValuesToStore } from './checklist-session-context-values.js';
import { applyFeedbackPatch, legacyFeedbackColumns, normalizeFeedbackPatch, readFeedbackAnswers, type FeedbackAnswersPatch } from './checklist-feedback-layout.js';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import type { ChecklistSessionStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service.js';
import { runSerializableWithRetry } from '../departments/public.js';
import { createIncompleteAfterStartReminder, suppressPendingReminders } from './checklist-session-reminders.js';
import { notifySessionChange } from './checklist-session-notifications.js';
import { assertCompletionAllowed } from './checklist-session-completion-checks.js';
import { afterCheck } from './checklist-remediation.js';
import { ChecklistsService } from './checklists.service.js';
import type { SubmitChecklistSessionContextInput, SubmitChecklistSessionFeedbackInput } from './checklists.schemas.js';
import { type ChecklistSessionAction, TRANSITIONS, STALE_WRITE_MESSAGE, parseContextFields, parseContextValues, contextFieldsFromSessionStart, type ChecklistSessionView, present, sessionFeedbackConfig } from './checklist-session-view.js';
import type { ChecklistSessionReplays } from './checklist-session-replays.js';

type TransitionSession = Prisma.ChecklistSessionGetPayload<{
  include: { instance: { select: { templateSnapshot: true; checklist: { select: { contextFields: true } } } } };
}>;

function transitionColumns(action: ChecklistSessionAction, session: TransitionSession, now: Date) {
  if (action === 'start') {
    const contextFieldsSnapshot = contextFieldsFromSessionStart(session);
    return { startedAt: now, contextFieldsSnapshot: contextFieldsSnapshot as unknown as Prisma.InputJsonValue };
  }
  if (action === 'pause') return { pausedAt: now };
  if (action === 'resume') return { pausedAt: null };
  return {};
}

/** Running a check: start, pause, finish and what is filled in along the way. */
export class ChecklistSessionConduct {
  constructor(
    private readonly prisma: PrismaService,
    private readonly replays: ChecklistSessionReplays,
    private readonly checklistsService: ChecklistsService,
  ) {}

  /**
   * PR 301: `idempotencyKey`, when present, is checked before any version/status logic runs --
   * that ordering is what lets a genuine retry of "my own complete request" (same key, same
   * expectedVersion) succeed with the original response instead of a 409, while a truly
   * conflicting concurrent request (different key, or none) still gets STALE_WRITE_MESSAGE.
   */
  async transition(
    ...args: [
      sessionId: string, organizationId: string, action: ChecklistSessionAction, expectedVersion: number,
      actorId: string, scope: object, idempotencyKey?: string,
    ]
  ) {
    const [sessionId, organizationId, action, expectedVersion, actorId, scope, idempotencyKey] = args;
    const { from } = TRANSITIONS[action];
    const idempotencyScope = `session.transition:${action}`;

    return runSerializableWithRetry(this.prisma, async (tx) => {
      const cached = await this.replays.findIdempotentResponse<ChecklistSessionView>(tx, organizationId, idempotencyScope, idempotencyKey);
      const session = await tx.checklistSession.findFirst({
        where: { id: sessionId, organizationId, deletedAt: null, ...scope },
        include: { instance: { select: { templateSnapshot: true, checklist: { select: { contextFields: true } } } } },
      });
      if (!session) throw new NotFoundException('Checklist session not found');
      if (session.observerId !== actorId && action !== 'cancel') throw new NotFoundException('Checklist session not found');
      // A replay still requires current object access. An operation key cannot identify another
      // session, even when the caller may conduct both of them.
      if (cached) {
        if (cached.id !== sessionId) throw new ConflictException('Idempotency key belongs to another session transition');
        return cached;
      }
      if (!from.includes(session.status)) {
        throw new BadRequestException(`Cannot ${action} a session in status "${session.status}"`);
      }
      if (session.version !== expectedVersion) throw new ConflictException(STALE_WRITE_MESSAGE);

      await this.prepare(tx, action, session);
      const now = new Date();
      await this.moveStatus(tx, session, action, now);
      await this.followUp(tx, session, action, { actorId, now });

      const presented = present(await tx.checklistSession.findUniqueOrThrow({ where: { id: sessionId } }));
      await this.replays.recordIdempotentResponse(tx, organizationId, idempotencyScope, idempotencyKey, presented);
      return presented;
    });
  }

  /** Everything that has to hold, or be written down, before the status changes. */
  private async prepare(tx: Prisma.TransactionClient, action: ChecklistSessionAction, session: TransitionSession) {
    if (action === 'complete') {
      await assertCompletionAllowed(tx, session);
      // PR 330: on a checklist that allows finishing incomplete, unanswered criteria are recorded as
      // skipped before the session closes. It runs after every check above that can still reject the
      // request, so a refused completion never skips anything; recording a skip is idempotent.
      await this.checklistsService.finishIncompleteInstance(session.instanceId, session.organizationId);
    }
    if (action === 'start') {
      await this.checklistsService.refreshScaleSnapshot(session.instanceId, session.organizationId);
    }
  }

  private async moveStatus(tx: Prisma.TransactionClient, session: TransitionSession, action: ChecklistSessionAction, now: Date) {
    const { from, to } = TRANSITIONS[action];
    const result = await tx.checklistSession.updateMany({
      where: { id: session.id, organizationId: session.organizationId, version: session.version, status: { in: from as ChecklistSessionStatus[] } },
      data: { status: to, version: { increment: 1 }, ...transitionColumns(action, session, now) },
    });
    // Belt-and-suspenders: under Serializable isolation a genuine race causes the losing
    // transaction to retry with a fresh read (via runSerializableWithRetry), which then hits
    // one of the checks above — but a count mismatch here is still caught rather than assumed.
    if (result.count !== 1) throw new ConflictException(STALE_WRITE_MESSAGE);
  }

  private async followUp(
    tx: Prisma.TransactionClient,
    session: TransitionSession,
    action: ChecklistSessionAction,
    { actorId, now }: { actorId: string; now: Date },
  ) {
    const { id: sessionId, organizationId } = session;
    if (action === 'start') {
      await createIncompleteAfterStartReminder(tx, { organizationId, sessionId, startedAt: now });
    }
    if (action === 'complete' || action === 'cancel') {
      // A terminal session must never leave a pending reminder behind for the worker to find.
      await suppressPendingReminders(tx, { organizationId, sessionId });
    }

    await tx.checklistSessionEvent.create({ data: { organizationId, sessionId, eventType: TRANSITIONS[action].event, actorUserId: actorId } });

    if (action === 'complete') await Promise.all([notifySessionChange(tx, session, 'checklist_session_completed'), afterCheck(tx, organizationId, session.instanceId, actorId)]);
  }

  /**
   * Structured feedback (PR 297): the observer records strengths/development areas/next steps
   * during or right after the session. Only meaningful once the session has actually started --
   * a `scheduled` session has nothing to give feedback on yet, and a `cancelled` one never will --
   * so this reuses the same "started" gate as item results, just expressed directly against
   * status rather than TRANSITIONS (there's no session-status transition involved here).
   * Same optimistic-concurrency contract (version, 409 on stale write) as update()/transition().
   */
  async submitFeedback(sessionId: string, organizationId: string, input: SubmitChecklistSessionFeedbackInput, actorId: string, scope: object) {
    const { version: expectedVersion, answers, ...legacy } = input;
    // The three classic fields keep their own request keys; both spellings land in the same answers.
    const requested: FeedbackAnswersPatch = {
      ...Object.fromEntries(Object.entries(legacy).filter(([, value]) => value !== undefined)),
      ...answers,
    };

    return runSerializableWithRetry(this.prisma, async (tx) => {
      const session = await tx.checklistSession.findFirst({
        where: { id: sessionId, organizationId, deletedAt: null, ...scope },
        include: { instance: { select: { templateSnapshot: true } } },
      });
      if (!session) throw new NotFoundException('Checklist session not found');
      if (session.observerId !== actorId) throw new NotFoundException('Checklist session not found');
      if (session.status === 'scheduled' || session.status === 'cancelled') {
        throw new BadRequestException(`Cannot record feedback for a session in status "${session.status}"`);
      }
      if (session.version !== expectedVersion) throw new ConflictException(STALE_WRITE_MESSAGE);

      const feedback = sessionFeedbackConfig(session.instance?.templateSnapshot);
      const patch = normalizeFeedbackPatch(feedback?.layout ?? null, feedback?.answerSets, requested);
      const next = applyFeedbackPatch(readFeedbackAnswers(session), patch);

      const result = await tx.checklistSession.updateMany({
        where: { id: sessionId, organizationId, version: expectedVersion },
        data: {
          feedbackAnswers: next as Prisma.InputJsonValue,
          // The classic fields stay mirrored in their own columns for readers that predate the layout.
          ...Object.fromEntries(Object.entries(legacyFeedbackColumns(next)).filter(([column]) => column in patch)),
          version: { increment: 1 },
        },
      });
      if (result.count !== 1) throw new ConflictException(STALE_WRITE_MESSAGE);

      await tx.checklistSessionEvent.create({
        data: { organizationId, sessionId, eventType: 'feedback_updated', actorUserId: actorId },
      });

      return present(await tx.checklistSession.findUniqueOrThrow({ where: { id: sessionId } }));
    });
  }

  async submitContext(sessionId: string, organizationId: string, input: SubmitChecklistSessionContextInput, scope: object, actorId: string) {
    const { version: expectedVersion, values } = input;
    return runSerializableWithRetry(this.prisma, async (tx) => {
      const session = await tx.checklistSession.findFirst({ where: { id: sessionId, organizationId, deletedAt: null, ...scope } });
      if (!session) throw new NotFoundException('Checklist session not found');
      if (session.observerId !== actorId) throw new NotFoundException('Checklist session not found');
      if (session.status !== 'in_progress' && session.status !== 'paused') {
        throw new BadRequestException(`Cannot record context for a session in status "${session.status}"`);
      }
      if (session.version !== expectedVersion) throw new ConflictException(STALE_WRITE_MESSAGE);

      const cleaned = contextValuesToStore(parseContextFields(session.contextFieldsSnapshot), values);
      const merged = { ...parseContextValues(session.contextValues), ...cleaned };
      const result = await tx.checklistSession.updateMany({
        where: { id: sessionId, organizationId, version: expectedVersion, status: { in: ['in_progress', 'paused'] } },
        data: { contextValues: merged as Prisma.InputJsonValue, version: { increment: 1 } },
      });
      if (result.count !== 1) throw new ConflictException(STALE_WRITE_MESSAGE);
      return present(await tx.checklistSession.findUniqueOrThrow({ where: { id: sessionId } }));
    });
  }
}
