import { BadRequestException, ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { jest } from '@jest/globals';

import { PrismaService } from '../../database/prisma.service.js';
import { ACTIVE_ASSIGNMENT_CONFLICT_MESSAGE, type ChecklistsService } from './checklists.service.js';
import { ChecklistSessionService } from './checklist-session.service.js';

const organizationId = '11111111-1111-1111-1111-111111111111';
const sessionId = '22222222-2222-2222-2222-222222222222';
const instanceId = '33333333-3333-3333-3333-333333333333';
const observerId = '44444444-4444-4444-4444-444444444444';
const actorId = '55555555-5555-5555-5555-555555555555';
// Never masks -- most existing list/get tests care about projection shape, not visibility, so
// this is the "nothing special happening" default; the PR 298 describe block below exercises the
// masking behavior itself with its own explicit viewer contexts.
const adminViewer = { isLearnerOnly: false, feedbackVisibility: 'after_completion' as const };

function baseSession(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: sessionId,
    organizationId,
    instanceId,
    observerId,
    status: 'scheduled',
    version: 1,
    scheduledAt: null,
    durationMinutes: null,
    startedAt: null,
    pausedAt: null,
    locationCapturePolicy: 'off',
    timezone: 'Asia/Almaty',
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

/**
 * `$transaction` just invokes the callback with this same mock object, which is enough for
 * unit-level branch coverage of the state machine. Real Serializable-conflict/retry behavior
 * is covered separately by the database integration spec (race-safety of terminal actions).
 */
function createPrisma(overrides: {
  checklistSession?: Partial<Record<'findFirst' | 'findUniqueOrThrow' | 'findMany' | 'count' | 'create' | 'updateMany', jest.Mock>>;
  checklistSessionEvent?: Partial<Record<'create' | 'findMany' | 'findUnique' | 'delete', jest.Mock>>;
  checklistSessionReminder?: Partial<Record<'upsert' | 'updateMany' | 'findMany', jest.Mock>>;
  checklistLocationCapture?: Partial<Record<'create' | 'findMany', jest.Mock>>;
  checklistInstance?: Partial<Record<'findFirst', jest.Mock>>;
  checklistIdempotencyKey?: Partial<Record<'findUnique' | 'create', jest.Mock>>;
  user?: Partial<Record<'findFirst' | 'findMany' | 'count', jest.Mock>>;
  membership?: Partial<Record<'findMany', jest.Mock>>;
  notification?: Partial<Record<'create' | 'createMany', jest.Mock>>;
} = {}) {
  const base: Record<string, unknown> = {
    checklistWorkplaceSettings: { findUnique: jest.fn(async () => null) },
    checklist: { findFirst: jest.fn(async () => null) },
    outboxEvent: { create: jest.fn(async () => ({ id: 'outbox-1' })) },
    auditLog: { create: jest.fn(async () => ({})) },
    checklistSession: {
      findFirst: jest.fn(async () => baseSession()),
      findUniqueOrThrow: jest.fn(async () => baseSession()),
      findMany: jest.fn(async () => []),
      count: jest.fn(async () => 0),
      create: jest.fn(async () => baseSession()),
      updateMany: jest.fn(async () => ({ count: 1 })),
      ...overrides.checklistSession,
    },
    checklistSessionEvent: {
      create: jest.fn(async () => ({})),
      findMany: jest.fn(async () => []),
      ...overrides.checklistSessionEvent,
    },
    checklistSessionReminder: {
      upsert: jest.fn(async () => ({})),
      updateMany: jest.fn(async () => ({ count: 0 })),
      findMany: jest.fn(async () => []),
      ...overrides.checklistSessionReminder,
    },
    checklistLocationCapture: {
      create: jest.fn(async (args: { data: Record<string, unknown> }) => ({ id: 'capture-1', ...args.data })),
      findMany: jest.fn(async () => []),
      findUnique: jest.fn(async () => null),
      delete: jest.fn(async () => ({})),
      ...overrides.checklistLocationCapture,
    },
    checklistInstance: {
      findFirst: jest.fn(async () => ({ id: instanceId, userId: '55555555-5555-5555-5555-555555555555' })),
      ...overrides.checklistInstance,
    },
    checklistIdempotencyKey: {
      findUnique: jest.fn(async () => null),
      create: jest.fn(async () => ({})),
      ...overrides.checklistIdempotencyKey,
    },
    user: {
      findFirst: jest.fn(async () => ({ id: observerId })),
      // Default: every requested id is "in scope" (mirrors an empty `{}` scope) -- tests that
      // need to simulate an out-of-scope learner override this explicitly.
      findMany: jest.fn(async (args: { where?: { id?: { in?: string[] } } } = {}) =>
        (args.where?.id?.in ?? []).map((id) => ({ id })),
      ),
      count: jest.fn(async () => 0),
      ...overrides.user,
    },
    membership: {
      findMany: jest.fn(async () => [{ userId: 'admin-1' }]),
      ...overrides.membership,
    },
    notification: {
      create: jest.fn(async () => ({ id: 'notification-1' })),
      createMany: jest.fn(async () => ({ count: 0 })),
      ...overrides.notification,
    },
  };
  base['$transaction'] = jest.fn(async (arg: unknown) =>
    Array.isArray(arg) ? Promise.all(arg) : (arg as (tx: unknown) => unknown)(base),
  );
  return base as unknown as PrismaService;
}

function fakeChecklists() {
  return { refreshScaleSnapshot: jest.fn(async () => undefined) } as never;
}

describe('ChecklistSessionService', () => {
  describe('create', () => {
    it('creates a session and records a "created" event', async () => {
      const prisma = createPrisma();
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      const result = await service.create(organizationId, { instanceId, observerId }, actorId);

      expect(result).toMatchObject({ id: sessionId, status: 'scheduled', overdue: false });
      expect(prisma.checklistSession.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ organizationId, instanceId, observerId }) }),
      );
      expect(prisma.checklistSessionEvent.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ eventType: 'created', sessionId, actorUserId: actorId }) }),
      );
    });

    it('rejects an observer who is not eligible', async () => {
      const prisma = createPrisma({ user: { findFirst: jest.fn(async () => null) } });
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await expect(service.create(organizationId, { instanceId, observerId }, actorId)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('rejects a session for an instance that does not exist in this tenant', async () => {
      const prisma = createPrisma({ checklistInstance: { findFirst: jest.fn(async () => null) } });
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await expect(service.create(organizationId, { instanceId, observerId }, actorId)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('maps a unique-instance-id constraint violation to 409 (the instance already has a session)', async () => {
      const conflict = Object.assign(new Error('duplicate'), { code: 'P2002', meta: { target: ['instance_id'] } });
      const prisma = createPrisma({
        checklistSession: {
          create: jest.fn(async () => {
            throw conflict;
          }),
        },
      });
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await expect(service.create(organizationId, { instanceId, observerId }, actorId)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it.each([true, false])('rechecks the committed creation key after a concurrent unique conflict (matching=%s)', async (matches) => {
      const conflict = Object.assign(new Error('concurrent duplicate'), { code: 'P2002', meta: { target: ['instance_id'] } });
      const cachedResponse = baseSession({ observerId: matches ? observerId : 'another-observer' });
      const lookup = jest.fn<() => Promise<unknown>>()
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ responseBody: cachedResponse });
      const prisma = createPrisma({
        checklistSession: { create: jest.fn(async () => { throw conflict; }) },
        checklistIdempotencyKey: { findUnique: lookup },
      });
      const operation = new ChecklistSessionService(prisma, fakeChecklists()).create(organizationId, { instanceId, observerId, idempotencyKey: 'racing-key' }, actorId);
      if (matches) await expect(operation).resolves.toEqual(cachedResponse);
      else await expect(operation).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.auditLog.create).not.toHaveBeenCalled();
      expect(prisma.checklistSessionEvent.create).not.toHaveBeenCalled();
    });

    it('replays the stored response for a retry carrying the same idempotencyKey, without creating a second session', async () => {
      const cachedResponse = { instanceId, observerId, id: sessionId, status: 'scheduled', overdue: false, replayed: true };
      const prisma = createPrisma({
        checklistIdempotencyKey: { findUnique: jest.fn(async () => ({ responseBody: cachedResponse })) },
      });
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      const result = await service.create(organizationId, { instanceId, observerId, idempotencyKey: 'retry-key-1' }, actorId);

      expect(result).toEqual(cachedResponse);
      expect(prisma.checklistSession.create).not.toHaveBeenCalled();
    });

    it("rejects reuse of another observer's creation key without returning their cached response (PR 331)", async () => {
      const prisma = createPrisma({ checklistIdempotencyKey: {
        findUnique: jest.fn(async () => ({ responseBody: { ...baseSession(), observerId: 'other-observer' } })),
      } });
      const service = new ChecklistSessionService(prisma, fakeChecklists());
      await expect(service.create(organizationId, { instanceId, observerId, idempotencyKey: 'known-key' }, actorId)).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.checklistSession.create).not.toHaveBeenCalled();
    });

    it('stores the response under the given idempotencyKey on a fresh (first) create', async () => {
      const prisma = createPrisma();
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await service.create(organizationId, { instanceId, observerId, idempotencyKey: 'retry-key-2' }, actorId);

      expect(prisma.checklistIdempotencyKey.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ organizationId, scope: 'session.create', key: 'retry-key-2' }),
        }),
      );
    });
  });

  describe('transition', () => {
    it('starts a scheduled session and records a "started" event with startedAt set', async () => {
      const prisma = createPrisma();
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await service.transition(sessionId, organizationId, 'start', 1, observerId, {});

      expect(prisma.checklistSession.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: sessionId, organizationId, version: 1, status: { in: ['scheduled'] } },
          data: expect.objectContaining({ status: 'in_progress', version: { increment: 1 }, startedAt: expect.any(Date) }),
        }),
      );
      expect(prisma.checklistSessionEvent.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ eventType: 'started', actorUserId: observerId }) }),
      );
    });

    it('rejects an invalid transition (e.g. completing a scheduled session) as a 400, not a 409', async () => {
      const prisma = createPrisma({ checklistSession: { findFirst: jest.fn(async () => baseSession({ status: 'scheduled' })) } });
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await expect(service.transition(sessionId, organizationId, 'complete', 1, observerId, {})).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(prisma.checklistSession.updateMany).not.toHaveBeenCalled();
    });

    it('rejects a stale version with 409 before attempting the write', async () => {
      const prisma = createPrisma({ checklistSession: { findFirst: jest.fn(async () => baseSession({ version: 2 })) } });
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await expect(service.transition(sessionId, organizationId, 'start', 1, observerId, {})).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(prisma.checklistSession.updateMany).not.toHaveBeenCalled();
    });

    it('treats a lost race on the conditional update itself as a stale write (409)', async () => {
      const prisma = createPrisma({ checklistSession: { updateMany: jest.fn(async () => ({ count: 0 })) } });
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await expect(service.transition(sessionId, organizationId, 'start', 1, observerId, {})).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(prisma.checklistSessionEvent.create).not.toHaveBeenCalled();
    });

    it('throws 404 when the session is outside the caller scope', async () => {
      const prisma = createPrisma({ checklistSession: { findFirst: jest.fn(async () => null) } });
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await expect(
        service.transition(sessionId, organizationId, 'start', 1, observerId, { observerId: 'someone-else' }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('pauses an in-progress session, resumes it, then completes it — the full lifecycle', async () => {
      let status = 'in_progress';
      const prisma = createPrisma({ checklistSession: { findFirst: jest.fn(async () => baseSession({ status })) } });
      const checklistsService = { finishIncompleteInstance: jest.fn(async () => undefined), refreshScaleSnapshot: jest.fn(async () => undefined) };
      const service = new ChecklistSessionService(prisma, checklistsService as unknown as ChecklistsService);

      await service.transition(sessionId, organizationId, 'pause', 1, observerId, {});
      expect(prisma.checklistSession.updateMany).toHaveBeenLastCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ status: 'paused', pausedAt: expect.any(Date) }) }),
      );

      status = 'paused';
      await service.transition(sessionId, organizationId, 'resume', 1, observerId, {});
      expect(prisma.checklistSession.updateMany).toHaveBeenLastCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ status: 'in_progress', pausedAt: null }) }),
      );

      status = 'in_progress';
      expect(checklistsService.finishIncompleteInstance).not.toHaveBeenCalled();
      await service.transition(sessionId, organizationId, 'complete', 1, observerId, {});
      expect(prisma.checklistSession.updateMany).toHaveBeenLastCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ status: 'completed' }) }),
      );
      // PR 330: completing is the one transition that lets the checklist skip unanswered criteria.
      expect(checklistsService.finishIncompleteInstance).toHaveBeenCalledWith(instanceId, organizationId);
    });

    it('rejects completing a paused session directly (must resume first, per the ADR diagram)', async () => {
      const prisma = createPrisma({ checklistSession: { findFirst: jest.fn(async () => baseSession({ status: 'paused' })) } });
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await expect(service.transition(sessionId, organizationId, 'complete', 1, observerId, {})).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('rejects completion when a required context field is empty', async () => {
      const fieldId = '77777777-7777-4777-8777-777777777777';
      const prisma = createPrisma({
        checklistSession: {
          findFirst: jest.fn(async () => baseSession({
            status: 'in_progress',
            contextFieldsSnapshot: [{ id: fieldId, label: 'Store', type: 'text', required: true, order: 0 }],
            contextValues: {},
          })),
        },
      });
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await expect(service.transition(sessionId, organizationId, 'complete', 1, observerId, {})).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.checklistSession.updateMany).not.toHaveBeenCalled();
    });

    it('rejects completion without strengths and development areas when the sheet requires feedback (PR 368)', async () => {
      const instance = { templateSnapshot: { checklist: { feedbackEnabled: true, feedbackRequired: true } } };
      const missing = createPrisma({
        checklistSession: { findFirst: jest.fn(async () => baseSession({ status: 'in_progress', instance, strengths: 'Good', developmentAreas: ' ' })) },
      });
      await expect(new ChecklistSessionService(missing, fakeChecklists()).transition(sessionId, organizationId, 'complete', 1, observerId, {})).rejects.toBeInstanceOf(
        UnprocessableEntityException,
      );
      expect(missing.checklistSession.updateMany).not.toHaveBeenCalled();

      const filled = createPrisma({
        checklistSession: { findFirst: jest.fn(async () => baseSession({ status: 'in_progress', instance, strengths: 'Good', developmentAreas: 'Tidy up' })) },
      });
      await new ChecklistSessionService(filled, { finishIncompleteInstance: jest.fn(async () => undefined), refreshScaleSnapshot: jest.fn(async () => undefined) } as never).transition(sessionId, organizationId, 'complete', 1, observerId, {});
      expect(filled.checklistSession.updateMany).toHaveBeenCalled();
    });

    it('does not require feedback on older snapshots or when the section is off (PR 368)', async () => {
      for (const instance of [{ templateSnapshot: { checklist: {} } }, { templateSnapshot: { checklist: { feedbackEnabled: false, feedbackRequired: true } } }]) {
        const prisma = createPrisma({ checklistSession: { findFirst: jest.fn(async () => baseSession({ status: 'in_progress', instance })) } });
        await new ChecklistSessionService(prisma, { finishIncompleteInstance: jest.fn(async () => undefined), refreshScaleSnapshot: jest.fn(async () => undefined) } as never).transition(sessionId, organizationId, 'complete', 1, observerId, {});
        expect(prisma.checklistSession.updateMany).toHaveBeenCalled();
      }
    });

    it('only allows cancel from scheduled', async () => {
      const prisma = createPrisma({ checklistSession: { findFirst: jest.fn(async () => baseSession({ status: 'in_progress' })) } });
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await expect(service.transition(sessionId, organizationId, 'cancel', 1, observerId, {})).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('replays the stored response for a retry with the same idempotencyKey, even against an already-advanced version (no 409)', async () => {
      const cachedResponse = { id: sessionId, status: 'in_progress', overdue: false, replayed: true };
      const prisma = createPrisma({
        // The version the DB now holds (2) no longer matches the client's original expectedVersion
        // (1) -- exactly what a real retry looks like after the first call already succeeded.
        checklistSession: { findFirst: jest.fn(async () => baseSession({ version: 2 })) },
        checklistIdempotencyKey: { findUnique: jest.fn(async () => ({ responseBody: cachedResponse })) },
      });
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      const result = await service.transition(sessionId, organizationId, 'start', 1, observerId, {}, 'retry-key-3');

      expect(result).toEqual(cachedResponse);
      expect(prisma.checklistSession.updateMany).not.toHaveBeenCalled();
      expect(prisma.checklistSessionEvent.create).not.toHaveBeenCalled();
    });

    it('checks current object scope before replaying a cached transition (PR 349)', async () => {
      const prisma = createPrisma({
        checklistSession: { findFirst: jest.fn(async () => null) },
        checklistIdempotencyKey: { findUnique: jest.fn(async () => ({ responseBody: { id: sessionId, status: 'in_progress' } })) },
      });
      await expect(new ChecklistSessionService(prisma, fakeChecklists()).transition(sessionId, organizationId, 'start', 1, observerId, { observerId: observerId }, 'old-key')).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.checklistSession.updateMany).not.toHaveBeenCalled();
    });

    it('rejects a transition key already used for another session (PR 349)', async () => {
      const prisma = createPrisma({ checklistIdempotencyKey: { findUnique: jest.fn(async () => ({ responseBody: { id: 'other-session', status: 'in_progress' } })) } });
      await expect(new ChecklistSessionService(prisma, fakeChecklists()).transition(sessionId, organizationId, 'start', 1, observerId, {}, 'shared-key')).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.checklistSession.updateMany).not.toHaveBeenCalled();
    });

    it('stores the response under the given idempotencyKey on a fresh (first) transition', async () => {
      const prisma = createPrisma();
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await service.transition(sessionId, organizationId, 'start', 1, observerId, {}, 'retry-key-4');

      expect(prisma.checklistIdempotencyKey.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ organizationId, scope: 'session.transition:start', key: 'retry-key-4' }),
        }),
      );
    });
  });

  describe('update', () => {
    it('rejects rescheduling once the session has left "scheduled"', async () => {
      const prisma = createPrisma({ checklistSession: { findFirst: jest.fn(async () => baseSession({ status: 'in_progress' })) } });
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await expect(
        service.update(sessionId, organizationId, { version: 1, scheduledAt: null }, actorId, {}),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('records both "rescheduled" and "observer_reassigned" when the observer changes', async () => {
      const newObserverId = '66666666-6666-6666-6666-666666666666';
      const prisma = createPrisma();
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await service.update(sessionId, organizationId, { version: 1, observerId: newObserverId }, actorId, {});

      const eventTypes = (prisma.checklistSessionEvent.create as jest.Mock).mock.calls.map(
        // @ts-expect-error jest.Mock call args are untyped here
        ([arg]) => arg.data.eventType,
      );
      expect(eventTypes).toEqual(['rescheduled', 'observer_reassigned']);
    });

    it('clears any observer-unavailable flag when the observer changes (PR 302)', async () => {
      const newObserverId = '66666666-6666-6666-6666-666666666666';
      const prisma = createPrisma();
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await service.update(sessionId, organizationId, { version: 1, observerId: newObserverId }, actorId, {});

      expect(prisma.checklistSession.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ observerId: newObserverId, observerUnavailableReason: null, observerUnavailableAt: null }),
        }),
      );
    });

    it('rejects reassigning to the same observer instead of silently no-op-clearing an unavailable flag (review fix)', async () => {
      const prisma = createPrisma();
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await expect(
        service.update(sessionId, organizationId, { version: 1, observerId }, actorId, {}),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.checklistSession.updateMany).not.toHaveBeenCalled();
      expect(prisma.checklistSessionEvent.create).not.toHaveBeenCalled();
    });
  });

  describe('markObserverUnavailable (PR 302)', () => {
    it('records the reason, creates an "observer_marked_unavailable" event, and notifies every org admin', async () => {
      const prisma = createPrisma({ membership: { findMany: jest.fn(async () => [{ userId: 'admin-1' }, { userId: 'admin-2' }]) } });
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      const result = await service.markObserverUnavailable(sessionId, organizationId, 'Out sick', 1, observerId, {});

      expect(result).toMatchObject({ id: sessionId });
      expect(prisma.checklistSession.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: sessionId, organizationId, version: 1, status: 'scheduled' },
          data: expect.objectContaining({ observerUnavailableReason: 'Out sick', observerUnavailableAt: expect.any(Date), version: { increment: 1 } }),
        }),
      );
      expect(prisma.checklistSessionEvent.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ eventType: 'observer_marked_unavailable', actorUserId: observerId, metadata: { reason: 'Out sick' } }) }),
      );
      expect(prisma.notification.createMany).toHaveBeenCalledWith({
        data: [
          { organizationId, userId: 'admin-1', type: 'checklist_session_observer_unavailable', data: { sessionId, reason: 'Out sick' }, link: `/admin/checklists/sessions/${sessionId}` },
          { organizationId, userId: 'admin-2', type: 'checklist_session_observer_unavailable', data: { sessionId, reason: 'Out sick' }, link: `/admin/checklists/sessions/${sessionId}` },
        ],
      });
    });

    it('never notifies (skips the createMany call) when the org has no admins', async () => {
      const prisma = createPrisma({ membership: { findMany: jest.fn(async () => []) } });
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await service.markObserverUnavailable(sessionId, organizationId, 'Out sick', 1, observerId, {});

      expect(prisma.notification.createMany).not.toHaveBeenCalled();
    });

    it('rejects marking unavailable once the session has left "scheduled"', async () => {
      const prisma = createPrisma({ checklistSession: { findFirst: jest.fn(async () => baseSession({ status: 'in_progress' })) } });
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await expect(service.markObserverUnavailable(sessionId, organizationId, 'reason', 1, observerId, {})).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.checklistSession.updateMany).not.toHaveBeenCalled();
    });

    it('rejects a stale version as a conflict before writing', async () => {
      const prisma = createPrisma({ checklistSession: { findFirst: jest.fn(async () => baseSession({ version: 2 })) } });
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await expect(service.markObserverUnavailable(sessionId, organizationId, 'reason', 1, observerId, {})).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.checklistSession.updateMany).not.toHaveBeenCalled();
    });

    it('throws 404 when the session is outside the caller scope', async () => {
      const prisma = createPrisma({ checklistSession: { findFirst: jest.fn(async () => null) } });
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await expect(
        service.markObserverUnavailable(sessionId, organizationId, 'reason', 1, observerId, { observerId: 'someone-else' }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('submitFeedback (PR 297)', () => {
    it('rejects feedback while the session is still scheduled', async () => {
      const prisma = createPrisma();
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await expect(
        service.submitFeedback(sessionId, organizationId, { strengths: 'Great', version: 1 }, observerId, {}),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects feedback once the session is cancelled', async () => {
      const prisma = createPrisma({ checklistSession: { findFirst: jest.fn(async () => baseSession({ status: 'cancelled' })) } });
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await expect(
        service.submitFeedback(sessionId, organizationId, { nextSteps: 'Retry', version: 1 }, observerId, {}),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects a stale version as a conflict before writing', async () => {
      const prisma = createPrisma({ checklistSession: { findFirst: jest.fn(async () => baseSession({ status: 'in_progress', version: 3 })) } });
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await expect(
        service.submitFeedback(sessionId, organizationId, { strengths: 'Stale', version: 1 }, observerId, {}),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.checklistSession.updateMany).not.toHaveBeenCalled();
    });

    it('throws 404 when the session is outside the caller scope', async () => {
      const prisma = createPrisma({ checklistSession: { findFirst: jest.fn(async () => null) } });
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await expect(
        service.submitFeedback(sessionId, organizationId, { strengths: 'x', version: 1 }, observerId, {}),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('writes only the provided fields and records a feedback_updated event', async () => {
      const prisma = createPrisma({ checklistSession: { findFirst: jest.fn(async () => baseSession({ status: 'in_progress' })) } });
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await service.submitFeedback(sessionId, organizationId, { developmentAreas: 'Practice more', version: 1 }, observerId, {});

      const updateCall = (prisma.checklistSession.updateMany as jest.Mock).mock.calls[0]?.[0] as { data: Record<string, unknown> };
      expect(updateCall.data).toEqual(expect.objectContaining({ developmentAreas: 'Practice more' }));
      expect(updateCall.data).not.toHaveProperty('strengths');
      expect(updateCall.data).not.toHaveProperty('nextSteps');

      const eventTypes = (prisma.checklistSessionEvent.create as jest.Mock).mock.calls.map(
        // @ts-expect-error jest.Mock call args are untyped here
        ([arg]) => arg.data.eventType,
      );
      expect(eventTypes).toEqual(['feedback_updated']);
    });
  });

  describe('submitContext (PR 323)', () => {
    const fieldId = '77777777-7777-4777-8777-777777777777';
    const fields = [{ id: fieldId, label: 'Visit date', type: 'date', required: true, order: 0 }];

    it('saves a valid value with optimistic concurrency', async () => {
      const prisma = createPrisma({ checklistSession: { findFirst: jest.fn(async () => baseSession({ status: 'in_progress', contextFieldsSnapshot: fields })) } });
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await service.submitContext(sessionId, organizationId, { values: { [fieldId]: '2026-09-27' }, version: 1 }, {}, observerId);

      expect(prisma.checklistSession.updateMany).toHaveBeenCalledWith(expect.objectContaining({
        where: expect.objectContaining({ version: 1, status: { in: ['in_progress', 'paused'] } }),
        data: expect.objectContaining({ contextValues: { [fieldId]: '2026-09-27' }, version: { increment: 1 } }),
      }));
    });

    it('PR 428: a multi-line value keeps its formatting but loses foreign markup; other types stay as typed', async () => {
      const areaId = '99999999-9999-4999-8999-999999999999';
      const mixed = [{ id: fieldId, label: 'Visit date', type: 'date', required: false, order: 0 }, { id: areaId, label: 'Notes', type: 'textarea', required: false, order: 1 }];
      const prisma = createPrisma({ checklistSession: { findFirst: jest.fn(async () => baseSession({ status: 'in_progress', contextFieldsSnapshot: mixed })) } });
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await service.submitContext(sessionId, organizationId, { values: { [fieldId]: '2026-09-27', [areaId]: '<p><strong>Важно</strong><script>bad()</script> <img src=x onerror=1></p>' }, version: 1 }, {}, observerId);

      const data = (prisma.checklistSession.updateMany as jest.Mock).mock.calls[0]![0] as { data: { contextValues: Record<string, string> } };
      expect(data.data.contextValues[fieldId]).toBe('2026-09-27');
      expect(data.data.contextValues[areaId]).toContain('<strong>Важно</strong>');
      expect(data.data.contextValues[areaId]).not.toMatch(/script|img|onerror/);
    });

    it('rejects unknown fields, invalid dates, and stale versions', async () => {
      const prisma = createPrisma({ checklistSession: { findFirst: jest.fn(async () => baseSession({ status: 'paused', version: 2, contextFieldsSnapshot: fields })) } });
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await expect(service.submitContext(sessionId, organizationId, { values: { [fieldId]: '27/09/2026' }, version: 2 }, {}, observerId)).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.submitContext(sessionId, organizationId, { values: { [fieldId]: '2026-09-27' }, version: 1 }, {}, observerId)).rejects.toBeInstanceOf(ConflictException);
      await expect(service.submitContext(sessionId, organizationId, { values: { '88888888-8888-4888-8888-888888888888': 'x' }, version: 2 }, {}, observerId)).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.checklistSession.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('list', () => {
    it('filters to overdue-only when requested', async () => {
      const prisma = createPrisma();
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await service.list(organizationId, { overdueOnly: 'true', page: 1, pageSize: 25 }, {}, adminViewer);

      const call = (prisma.checklistSession.findMany as jest.Mock).mock.calls[0]?.[0] as { where: { AND: unknown[] } };
      expect(call.where.AND).toEqual(
        expect.arrayContaining([{ status: 'scheduled', scheduledAt: { lt: expect.any(Date) } }]),
      );
    });
  });

  describe('captureLocation', () => {
    it('rejects capture when the session policy is "off"', async () => {
      const prisma = createPrisma({ checklistSession: { findFirst: jest.fn(async () => baseSession({ locationCapturePolicy: 'off' })) } });
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await expect(
        service.captureLocation(sessionId, organizationId, 'start', { status: 'captured', latitude: 1, longitude: 1 }, observerId, {}),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.checklistLocationCapture.create).not.toHaveBeenCalled();
    });

    it('records a capture submitted by the assigned observer without requiring an override reason', async () => {
      const prisma = createPrisma({ checklistSession: { findFirst: jest.fn(async () => baseSession({ locationCapturePolicy: 'required' })) } });
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await service.captureLocation(sessionId, organizationId, 'start', { status: 'captured', latitude: 51.1, longitude: 71.4 }, observerId, {});

      expect(prisma.checklistLocationCapture.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ sessionId, capturePoint: 'start', status: 'captured', capturedBy: observerId }) }),
      );
      expect(prisma.checklistSessionEvent.create).not.toHaveBeenCalled();
    });

    it('rejects non-observer captures without admin standing, even with a reason and a broad scope', async () => {
      const prisma = createPrisma({ checklistSession: { findFirst: jest.fn(async () => baseSession({ locationCapturePolicy: 'required' })) } });
      const service = new ChecklistSessionService(prisma, fakeChecklists());
      await expect(service.captureLocation(sessionId, organizationId, 'end', {
        status: 'unavailable', overrideReason: 'Administrative override',
      }, '66666666-6666-6666-6666-666666666666', {})).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.checklistLocationCapture.create).not.toHaveBeenCalled();
      expect(prisma.checklistSessionEvent.create).not.toHaveBeenCalled();
    });

    it('requires a reason when an admin captures for another observer', async () => {
      const prisma = createPrisma({ checklistSession: { findFirst: jest.fn(async () => baseSession({ locationCapturePolicy: 'required' })) } });
      const service = new ChecklistSessionService(prisma, fakeChecklists());
      await expect(service.captureLocation(sessionId, organizationId, 'end', { status: 'unavailable' },
        '66666666-6666-6666-6666-666666666666', {}, true)).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.checklistLocationCapture.create).not.toHaveBeenCalled();
    });

    it('records an admin override with a session event and an audit entry', async () => {
      const prisma = createPrisma({ checklistSession: { findFirst: jest.fn(async () => baseSession({ locationCapturePolicy: 'required' })) } });
      const auditLog = { record: jest.fn(async () => undefined) };
      const service = new ChecklistSessionService(prisma, undefined as never, auditLog as never);
      const adminId = '66666666-6666-6666-6666-666666666666';
      await service.captureLocation(sessionId, organizationId, 'end', { status: 'unavailable', overrideReason: 'Device offline' }, adminId, {}, true);
      expect(prisma.checklistLocationCapture.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ capturedBy: adminId }) }),
      );
      expect(prisma.checklistSessionEvent.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ eventType: 'location_override', actorUserId: adminId }) }),
      );
      expect(auditLog.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'checklist_location.accessed', targetId: sessionId }));
    });

    it('does not write an audit log entry when the assigned observer submits their own capture', async () => {
      const prisma = createPrisma({ checklistSession: { findFirst: jest.fn(async () => baseSession({ locationCapturePolicy: 'required' })) } });
      const auditLog = { record: jest.fn(async () => undefined) };
      const service = new ChecklistSessionService(prisma, undefined as never, auditLog as never);

      await service.captureLocation(sessionId, organizationId, 'start', { status: 'captured', latitude: 51.1, longitude: 71.4 }, observerId, {});

      expect(auditLog.record).not.toHaveBeenCalled();
    });

    it('replaces an earlier refused or failed capture of the same point by a successful one (stage 27.18)', async () => {
      const prisma = createPrisma({
        checklistSession: { findFirst: jest.fn(async () => baseSession({ locationCapturePolicy: 'required' })) },
        checklistLocationCapture: { findUnique: jest.fn(async () => ({ id: 'old', status: 'denied' })) },
      });
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await service.captureLocation(sessionId, organizationId, 'end', { status: 'captured', latitude: 1, longitude: 1 }, observerId, {});

      expect(prisma.checklistLocationCapture.delete).toHaveBeenCalledWith({ where: { id: 'old' } });
      expect(prisma.checklistLocationCapture.create).toHaveBeenCalled();
    });

    it('maps a duplicate capture-point submission to a 409, not a silent overwrite', async () => {
      const conflict = Object.assign(new Error('duplicate'), { code: 'P2002', meta: { target: ['session_id', 'capture_point'] } });
      const prisma = createPrisma({
        checklistSession: { findFirst: jest.fn(async () => baseSession({ locationCapturePolicy: 'optional' })) },
        checklistLocationCapture: {
          create: jest.fn(async () => {
            throw conflict;
          }),
        },
      });
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await expect(
        service.captureLocation(sessionId, organizationId, 'start', { status: 'captured', latitude: 1, longitude: 1 }, observerId, {}),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('throws 404 when the session is outside the caller scope', async () => {
      const prisma = createPrisma({ checklistSession: { findFirst: jest.fn(async () => null) } });
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await expect(
        service.captureLocation(sessionId, organizationId, 'start', { status: 'captured', latitude: 1, longitude: 1 }, observerId, {}),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('listLocationCaptures', () => {
    const rawCapture = {
      id: 'capture-1',
      organizationId,
      sessionId,
      capturePoint: 'start',
      status: 'captured',
      latitude: 51.1,
      longitude: 71.4,
      accuracyMeters: 5,
      capturedBy: observerId,
      capturedAt: new Date(),
    };

    it('returns full coordinates to the assigned observer', async () => {
      const prisma = createPrisma({ checklistLocationCapture: { findMany: jest.fn(async () => [rawCapture]) } });
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      const result = await service.listLocationCaptures(sessionId, organizationId, {}, observerId, false);

      expect(result[0]).toMatchObject({ latitude: 51.1, longitude: 71.4 });
    });

    it('returns full coordinates to an admin', async () => {
      const prisma = createPrisma({ checklistLocationCapture: { findMany: jest.fn(async () => [rawCapture]) } });
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      const result = await service.listLocationCaptures(sessionId, organizationId, {}, 'someone-else', true);

      expect(result[0]).toMatchObject({ latitude: 51.1, longitude: 71.4 });
    });

    it('records a checklist_location.accessed audit log entry when an admin views another observer\'s coordinates', async () => {
      const prisma = createPrisma({ checklistLocationCapture: { findMany: jest.fn(async () => [rawCapture]) } });
      const auditLog = { record: jest.fn(async () => undefined) };
      const service = new ChecklistSessionService(prisma, undefined as never, auditLog as never);

      await service.listLocationCaptures(sessionId, organizationId, {}, 'someone-else', true);

      expect(auditLog.record).toHaveBeenCalledWith(
        expect.objectContaining({
          organizationId,
          actorId: 'someone-else',
          action: 'checklist_location.accessed',
          targetType: 'checklist_session',
          targetId: sessionId,
        }),
      );
    });

    it('does not write an audit log entry when the observer views their own coordinates', async () => {
      const prisma = createPrisma({ checklistLocationCapture: { findMany: jest.fn(async () => [rawCapture]) } });
      const auditLog = { record: jest.fn(async () => undefined) };
      const service = new ChecklistSessionService(prisma, undefined as never, auditLog as never);

      await service.listLocationCaptures(sessionId, organizationId, {}, observerId, false);

      expect(auditLog.record).not.toHaveBeenCalled();
    });

    it('does not write an audit log entry when coordinates are redacted (no read access to them)', async () => {
      const prisma = createPrisma({ checklistLocationCapture: { findMany: jest.fn(async () => [rawCapture]) } });
      const auditLog = { record: jest.fn(async () => undefined) };
      const service = new ChecklistSessionService(prisma, undefined as never, auditLog as never);

      await service.listLocationCaptures(sessionId, organizationId, {}, 'a-manager', false);

      expect(auditLog.record).not.toHaveBeenCalled();
    });

    it('does not write an audit log entry when no returned capture actually carries coordinates (denied/unavailable only)', async () => {
      const deniedCapture = { ...rawCapture, id: 'capture-2', status: 'denied', latitude: null, longitude: null, accuracyMeters: null };
      const prisma = createPrisma({ checklistLocationCapture: { findMany: jest.fn(async () => [deniedCapture]) } });
      const auditLog = { record: jest.fn(async () => undefined) };
      const service = new ChecklistSessionService(prisma, undefined as never, auditLog as never);

      await service.listLocationCaptures(sessionId, organizationId, {}, 'someone-else', true);

      expect(auditLog.record).not.toHaveBeenCalled();
    });

    it('does not write an audit log entry when there are no captures yet', async () => {
      const prisma = createPrisma({ checklistLocationCapture: { findMany: jest.fn(async () => []) } });
      const auditLog = { record: jest.fn(async () => undefined) };
      const service = new ChecklistSessionService(prisma, undefined as never, auditLog as never);

      await service.listLocationCaptures(sessionId, organizationId, {}, 'someone-else', true);

      expect(auditLog.record).not.toHaveBeenCalled();
    });

    it('redacts coordinates for everyone else (privacy-safe projection)', async () => {
      const prisma = createPrisma({ checklistLocationCapture: { findMany: jest.fn(async () => [rawCapture]) } });
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      const result = await service.listLocationCaptures(sessionId, organizationId, {}, 'a-manager', false);

      expect(result[0]).not.toHaveProperty('latitude');
      expect(result[0]).not.toHaveProperty('longitude');
      expect(result[0]).not.toHaveProperty('accuracyMeters');
      expect(result[0]).toMatchObject({ capturePoint: 'start', status: 'captured' });
    });
  });

  describe('reminders (PR 291)', () => {
    it('creates a pending pre_start reminder 24h before scheduledAt on create', async () => {
      const scheduledAt = new Date('2026-10-01T12:00:00.000Z');
      const created = baseSession({ scheduledAt });
      const prisma = createPrisma({ checklistSession: { create: jest.fn(async () => created) } });
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await service.create(organizationId, { instanceId, observerId, scheduledAt: scheduledAt.toISOString() }, actorId);

      expect(prisma.checklistSessionReminder.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({
            reminderType: 'pre_start',
            status: 'pending',
            scheduledFor: new Date('2026-09-30T12:00:00.000Z'),
          }),
        }),
      );
    });

    it('creates no reminder on create when no scheduledAt is given', async () => {
      const prisma = createPrisma();
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await service.create(organizationId, { instanceId, observerId }, actorId);

      expect(prisma.checklistSessionReminder.upsert).not.toHaveBeenCalled();
      expect(prisma.checklistSessionReminder.updateMany).not.toHaveBeenCalled();
    });

    it('moves the pre_start reminder when the session is rescheduled', async () => {
      const newScheduledAt = new Date('2026-11-01T09:00:00.000Z');
      const prisma = createPrisma();
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await service.update(sessionId, organizationId, { version: 1, scheduledAt: newScheduledAt.toISOString() }, observerId, {});

      // The upsert-shaped helper tries an update-if-pending first, then falls back to upsert.
      expect(prisma.checklistSessionReminder.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ sessionId, reminderType: 'pre_start', status: 'pending' }),
          data: { scheduledFor: new Date('2026-10-31T09:00:00.000Z') },
        }),
      );
    });

    it('suppresses the pre_start reminder when the schedule is cleared on reschedule', async () => {
      const prisma = createPrisma();
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await service.update(sessionId, organizationId, { version: 1, scheduledAt: null }, observerId, {});

      expect(prisma.checklistSessionReminder.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ sessionId, reminderType: 'pre_start', status: 'pending' }),
          data: { status: 'suppressed' },
        }),
      );
    });

    it('creates an incomplete_after_start reminder exactly once, on start', async () => {
      const prisma = createPrisma();
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await service.transition(sessionId, organizationId, 'start', 1, observerId, {});

      expect(prisma.checklistSessionReminder.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({ reminderType: 'incomplete_after_start', status: 'pending' }),
        }),
      );
    });

    it('suppresses pending reminders when a session completes', async () => {
      const prisma = createPrisma({ checklistSession: { findFirst: jest.fn(async () => baseSession({ status: 'in_progress' })) } });
      const service = new ChecklistSessionService(prisma, { finishIncompleteInstance: jest.fn() } as unknown as ChecklistsService);

      await service.transition(sessionId, organizationId, 'complete', 1, observerId, {});

      expect(prisma.checklistSessionReminder.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { organizationId, sessionId, status: 'pending' }, data: { status: 'suppressed' } }),
      );
    });

    it('suppresses pending reminders when a session is cancelled', async () => {
      const prisma = createPrisma();
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await service.transition(sessionId, organizationId, 'cancel', 1, observerId, {});

      expect(prisma.checklistSessionReminder.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { organizationId, sessionId, status: 'pending' }, data: { status: 'suppressed' } }),
      );
    });

    it('does not touch reminders on pause/resume (only start/complete/cancel do)', async () => {
      const prisma = createPrisma({ checklistSession: { findFirst: jest.fn(async () => baseSession({ status: 'in_progress' })) } });
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await service.transition(sessionId, organizationId, 'pause', 1, observerId, {});

      expect(prisma.checklistSessionReminder.upsert).not.toHaveBeenCalled();
      expect(prisma.checklistSessionReminder.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('bulkCreate (PR 292)', () => {
    const learnerA = '66666666-6666-6666-6666-666666666666';
    const learnerB = '77777777-7777-7777-7777-777777777777';
    const checklistId = '88888888-8888-8888-8888-888888888888';

    function createChecklistsServiceMock(overrides: { assignChecklist?: jest.Mock } = {}) {
      return {
        assignChecklist: jest.fn(async (_checklistId: string, _organizationId: string, input: { userId: string }) => ({
          id: `instance-${input.userId}`,
        })),
        ...overrides,
      } as unknown as import('./checklists.service.js').ChecklistsService;
    }

    it('creates an independent session per learner and audits the batch', async () => {
      const prisma = createPrisma();
      const checklistsService = createChecklistsServiceMock();
      const auditLog = { record: jest.fn(async () => undefined) };
      const service = new ChecklistSessionService(prisma, checklistsService, auditLog as never);

      const result = await service.bulkCreate(organizationId, { checklistId, learnerIds: [learnerA, learnerB], observerId }, actorId, {});

      expect(result).toMatchObject({ created: 2, skipped: 0, failed: 0 });
      expect(checklistsService.assignChecklist).toHaveBeenCalledTimes(2);
      expect(prisma.checklistSession.create).toHaveBeenCalledTimes(2);
      expect(auditLog.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'checklist_session.bulk_created', metadata: { created: 2, total: 2 } }),
      );
    });

    it('rejects a learner outside the caller\'s scope without calling assignChecklist for them', async () => {
      const prisma = createPrisma({
        user: { findMany: jest.fn(async () => [{ id: learnerA }]) }, // learnerB is outside scope
      });
      const checklistsService = createChecklistsServiceMock();
      const service = new ChecklistSessionService(prisma, checklistsService, { record: jest.fn() } as never);

      const result = await service.bulkCreate(
        organizationId,
        { checklistId, learnerIds: [learnerA, learnerB], observerId },
        actorId,
        { id: { in: [learnerA] } },
      );

      expect(result).toMatchObject({ created: 1, failed: 1 });
      expect(result.results).toEqual(
        expect.arrayContaining([expect.objectContaining({ learnerId: learnerB, status: 'failed', reason: 'Learner is outside your scope' })]),
      );
      expect(checklistsService.assignChecklist).toHaveBeenCalledTimes(1);
      expect(checklistsService.assignChecklist).not.toHaveBeenCalledWith(checklistId, organizationId, { userId: learnerB }, actorId, expect.anything());
    });

    it('skips a recipient who already has an active assignment without failing the batch', async () => {
      const prisma = createPrisma();
      const checklistsService = createChecklistsServiceMock({
        assignChecklist: jest.fn(async (_checklistId: string, _organizationId: string, input: { userId: string }) => {
          if (input.userId === learnerA) throw new BadRequestException(ACTIVE_ASSIGNMENT_CONFLICT_MESSAGE);
          return { id: `instance-${input.userId}` };
        }),
      });
      const service = new ChecklistSessionService(prisma, checklistsService, { record: jest.fn() } as never);

      const result = await service.bulkCreate(organizationId, { checklistId, learnerIds: [learnerA, learnerB], observerId }, actorId, {});

      expect(result.created).toBe(1);
      expect(result.skipped).toBe(1);
      expect(result.results).toEqual(
        expect.arrayContaining([expect.objectContaining({ learnerId: learnerA, status: 'skipped' })]),
      );
    });

    it('aborts the whole batch (does not swallow as a per-learner skip) on a non-active-assignment BadRequestException', async () => {
      const prisma = createPrisma();
      const checklistsService = createChecklistsServiceMock({
        assignChecklist: jest.fn(async () => {
          throw new BadRequestException('Cannot assign a checklist that is not published');
        }),
      });
      const service = new ChecklistSessionService(prisma, checklistsService, { record: jest.fn() } as never);

      await expect(
        service.bulkCreate(organizationId, { checklistId, learnerIds: [learnerA, learnerB], observerId }, actorId, {}),
      ).rejects.toThrow('Cannot assign a checklist that is not published');
    });

    it('rejects the whole batch up front when the observer is invalid', async () => {
      const prisma = createPrisma({ user: { findFirst: jest.fn(async () => null) } });
      const checklistsService = createChecklistsServiceMock();
      const service = new ChecklistSessionService(prisma, checklistsService, { record: jest.fn() } as never);

      await expect(
        service.bulkCreate(organizationId, { checklistId, learnerIds: [learnerA], observerId }, actorId, {}),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(checklistsService.assignChecklist).not.toHaveBeenCalled();
    });
  });

  describe('repeat (PR 292)', () => {
    const checklistId = '88888888-8888-8888-8888-888888888888';
    const learnerId = '99999999-9999-9999-9999-999999999999';

    function createChecklistsServiceMock() {
      return {
        assignChecklist: jest.fn(async () => ({ id: 'new-instance-1' })),
      } as unknown as import('./checklists.service.js').ChecklistsService;
    }

    it('creates a new instance/session pair from a completed session, copying observer/policy/timezone', async () => {
      const prisma = createPrisma({
        checklistSession: {
          findFirst: jest.fn(async () =>
            baseSession({
              status: 'completed',
              locationCapturePolicy: 'required',
              timezone: 'Europe/Moscow',
              instance: { checklistId, userId: learnerId },
            }),
          ),
        },
      });
      const checklistsService = createChecklistsServiceMock();
      const auditLog = { record: jest.fn(async () => undefined) };
      const service = new ChecklistSessionService(prisma, checklistsService, auditLog as never);

      const result = await service.repeatSession(sessionId, organizationId, actorId, {});

      expect(checklistsService.assignChecklist).toHaveBeenCalledWith(checklistId, organizationId, { userId: learnerId }, actorId, expect.anything());
      expect(prisma.checklistSession.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ instanceId: 'new-instance-1', observerId, locationCapturePolicy: 'required', timezone: 'Europe/Moscow' }),
        }),
      );
      expect(result.status).toBe('scheduled');
      expect(auditLog.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'checklist_session.repeated' }));
    });

    it('rejects repeating an active (non-terminal) session', async () => {
      const prisma = createPrisma({
        checklistSession: {
          findFirst: jest.fn(async () => baseSession({ status: 'in_progress', instance: { checklistId, userId: learnerId } })),
        },
      });
      const checklistsService = createChecklistsServiceMock();
      const service = new ChecklistSessionService(prisma, checklistsService, { record: jest.fn() } as never);

      await expect(service.repeatSession(sessionId, organizationId, actorId, {})).rejects.toBeInstanceOf(BadRequestException);
      expect(checklistsService.assignChecklist).not.toHaveBeenCalled();
    });

    it('throws 404 when the session is outside the caller scope', async () => {
      const prisma = createPrisma({ checklistSession: { findFirst: jest.fn(async () => null) } });
      const checklistsService = createChecklistsServiceMock();
      const service = new ChecklistSessionService(prisma, checklistsService, { record: jest.fn() } as never);

      await expect(service.repeatSession(sessionId, organizationId, actorId, {})).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('listParticipants (PR 292)', () => {
    it('applies default observer roles independently of learner scope', async () => {
      const prisma = createPrisma();
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await service.listParticipants(organizationId, { role: 'observer', page: 1, pageSize: 25 }, { id: { in: ['some-learner'] } });

      expect(prisma.user.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ AND: expect.arrayContaining([expect.objectContaining({ AND: expect.arrayContaining([expect.objectContaining({ AND: [{ memberships: { some: { organizationId, role: { in: ['instructor', 'manager', 'admin'] } } } }] })]) })]) }),
        }),
      );
      const call = (prisma.user.findMany as jest.Mock).mock.calls[0]?.[0] as { where: Record<string, unknown> };
      expect(call.where).not.toHaveProperty('id');
    });

    it('applies the learner scope for a learner lookup', async () => {
      const prisma = createPrisma();
      const service = new ChecklistSessionService(prisma, fakeChecklists());
      const learnerScope = { id: { in: ['team-member-1'] } };

      await service.listParticipants(organizationId, { role: 'learner', page: 1, pageSize: 25 }, learnerScope);

      expect(prisma.user.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ AND: expect.arrayContaining([learnerScope]) }) }),
      );
    });

    it('applies a search filter across name/email', async () => {
      const prisma = createPrisma();
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await service.listParticipants(organizationId, { role: 'learner', search: 'ivan', page: 1, pageSize: 25 }, {});

      expect(prisma.user.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            AND: expect.arrayContaining([expect.objectContaining({ OR: expect.arrayContaining([expect.objectContaining({ firstName: expect.objectContaining({ contains: 'ivan' }) })]) })]),
          }),
        }),
      );
    });
  });

  describe('list/get result projection (PR 292)', () => {
    const projectedSession = {
      ...baseSession(),
      instance: {
        id: instanceId,
        checklistId: 'checklist-1',
        userId: 'learner-1',
        status: 'completed',
        percentage: 90,
        passed: true,
        scored: true,
        checklist: { id: 'checklist-1', title: 'Onboarding' },
        user: { id: 'learner-1', firstName: 'Ivan', lastName: 'Petrov', email: 'ivan@example.test' },
      },
      observer: { id: observerId, firstName: 'Olga', lastName: 'Ivanova', email: 'olga@example.test' },
    };

    it('projects checklist/learner/observer/result onto each list item', async () => {
      const prisma = createPrisma({ checklistSession: { findMany: jest.fn(async () => [projectedSession]) } });
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      const result = await service.list(organizationId, { page: 1, pageSize: 25 }, {}, adminViewer);

      expect(result.items[0]).toMatchObject({
        checklist: { title: 'Onboarding' },
        learner: { firstName: 'Ivan' },
        observer: { firstName: 'Olga' },
        result: { instanceStatus: 'completed', percentage: 90, passed: true, scored: true },
      });
    });

    it('projects the same shape onto a single get()', async () => {
      const prisma = createPrisma({ checklistSession: { findFirst: jest.fn(async () => projectedSession) } });
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      const result = await service.get(sessionId, organizationId, {}, adminViewer);

      expect(result).toMatchObject({ checklist: { title: 'Onboarding' }, result: { percentage: 90 } });
    });
  });

  describe('feedbackVisibility enforcement (PR 298)', () => {
    function sessionWithStatus(status: string) {
      return {
        ...baseSession(),
        strengths: 'Great work',
        developmentAreas: 'Speed',
        nextSteps: 'Practice',
        instance: {
          id: instanceId,
          checklistId: 'checklist-1',
          userId: 'learner-1',
          status,
          percentage: 90,
          passed: true,
          scored: true,
          checklist: { id: 'checklist-1', title: 'Onboarding' },
          user: { id: 'learner-1', firstName: 'Ivan', lastName: 'Petrov', email: 'ivan@example.test' },
        },
        observer: { id: observerId, firstName: 'Olga', lastName: 'Ivanova', email: 'olga@example.test' },
      };
    }

    it('masks the score and structured feedback for the learner while after_completion and not yet completed', async () => {
      const prisma = createPrisma({ checklistSession: { findFirst: jest.fn(async () => sessionWithStatus('in_progress')) } });
      const service = new ChecklistSessionService(prisma, fakeChecklists());
      const learnerViewer = { isLearnerOnly: true, feedbackVisibility: 'after_completion' as const };

      const result = await service.get(sessionId, organizationId, {}, learnerViewer);

      expect(result.result).toEqual({ instanceStatus: 'in_progress', percentage: null, passed: null, scored: null, withoutPoints: false, visible: false });
      expect(result.strengths).toBeNull();
      expect(result.developmentAreas).toBeNull();
      expect(result.nextSteps).toBeNull();
    });

    it('reveals the score and feedback for the learner once the instance is completed', async () => {
      const prisma = createPrisma({ checklistSession: { findFirst: jest.fn(async () => sessionWithStatus('completed')) } });
      const service = new ChecklistSessionService(prisma, fakeChecklists());
      const learnerViewer = { isLearnerOnly: true, feedbackVisibility: 'after_completion' as const };

      const result = await service.get(sessionId, organizationId, {}, learnerViewer);

      expect(result.result).toEqual({ instanceStatus: 'completed', percentage: 90, passed: true, scored: true, withoutPoints: false, visible: true });
      expect(result.strengths).toBe('Great work');
    });

    it('keeps live feedback but hides the result until completion (PR 426)', async () => {
      const prisma = createPrisma({ checklistSession: { findFirst: jest.fn(async () => sessionWithStatus('in_progress')) } });
      const service = new ChecklistSessionService(prisma, fakeChecklists());
      const learnerViewer = { isLearnerOnly: true, feedbackVisibility: 'live' as const };

      const result = await service.get(sessionId, organizationId, {}, learnerViewer);

      expect(result.result.visible).toBe(false);
      expect(result.feedbackVisible).toBe(true);
      expect(result.strengths).toBe('Great work');
      expect(result.result.percentage).toBeNull();
    });


    it('uses the frozen points opt-in and treats older snapshots as off (PR 426)', async () => {
      for (const frozen of [true, undefined]) {
        const data = sessionWithStatus('completed');
        Object.assign(data.instance, { totalScore: 71, maxScore: 79, templateSnapshot: { checklist: { ...(frozen ? { showPointsToLearner: true } : {}) } } });
        Object.assign(data.instance.checklist, { showPointsToLearner: true });
        const prisma = createPrisma({ checklistSession: { findFirst: jest.fn(async () => data) } });
        const service = new ChecklistSessionService(prisma, fakeChecklists());
        const result = await service.get(sessionId, organizationId, {}, { isLearnerOnly: true, feedbackVisibility: 'live' });
        expect(result.checklist.showPointsToLearner).toBe(frozen === true);
        if (frozen) expect(result.result).toMatchObject({ totalScore: 71, maxScore: 79 });
        else expect(result.result).not.toHaveProperty('totalScore');
      }
    });

    it('never masks for a non-learner caller (admin/manager/instructor), regardless of policy', async () => {
      const prisma = createPrisma({ checklistSession: { findMany: jest.fn(async () => [sessionWithStatus('in_progress')]) } });
      const service = new ChecklistSessionService(prisma, fakeChecklists());
      const staffViewer = { isLearnerOnly: false, feedbackVisibility: 'after_completion' as const };

      const result = await service.list(organizationId, { page: 1, pageSize: 25 }, {}, staffViewer);

      expect(result.items[0]?.result.visible).toBe(true);
      expect(result.items[0]?.strengths).toBe('Great work');
    });
  });

  describe('list() combines the caller scope with checklistId/learnerId filters (PR 292 review fix)', () => {
    it('ANDs a manager\'s effective-team `instance` scope with a checklistId/learnerId filter instead of overwriting it', async () => {
      const prisma = createPrisma();
      const service = new ChecklistSessionService(prisma, fakeChecklists());
      const managerScope = { instance: { user: { id: { in: ['team-member-1'] } } } };

      await service.list(organizationId, { checklistId: 'checklist-1', learnerId: 'outside-team-user', page: 1, pageSize: 25 }, managerScope, adminViewer);

      const call = (prisma.checklistSession.findMany as jest.Mock).mock.calls[0]?.[0] as { where: { AND: unknown[] } };
      // Every clause -- including the team-scope `instance` restriction and the checklistId/
      // learnerId `instance` filters -- must survive as separate AND members, not collapse into
      // one `instance` key where the later filter silently discards the scope.
      expect(call.where.AND).toEqual(
        expect.arrayContaining([
          managerScope,
          { instance: { checklistId: 'checklist-1' } },
          { instance: { userId: 'outside-team-user' } },
        ]),
      );
    });
  });

  describe('recalculateScore / listScoreRevisions (PR 300)', () => {
    function createRecalculatePrisma(overrides: {
      session?: Partial<Record<string, unknown>>;
      score?: { totalScore: number; maxScore: number; scored: boolean; percentage: number; passThreshold: number };
    } = {}) {
      const session = {
        id: sessionId,
        instanceId,
        instance: { status: 'completed', percentage: 70, passed: false },
        ...overrides.session,
      };
      const scoreRevisionCreate = jest.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 'revision-1', ...data }));
      const instanceUpdate = jest.fn(async () => ({}));
      const sessionEventCreate = jest.fn(async () => ({}));
      const scoreRevisionFindMany = jest.fn(async () => []);
      const idempotencyKeyFindUnique = jest.fn(async () => null);
      const idempotencyKeyCreate = jest.fn(async () => ({}));

      const revisionFindUnique = jest.fn(async () => ({ newScored: true, formula: 'snapshot' }));

      const base: Record<string, unknown> = {
        checklistSession: { findFirst: jest.fn(async () => session) },
        checklistScoreRevision: { create: scoreRevisionCreate, findMany: scoreRevisionFindMany, findUnique: revisionFindUnique },
        checklistInstance: { update: instanceUpdate },
        checklistSessionEvent: { create: sessionEventCreate },
        checklistIdempotencyKey: { findUnique: idempotencyKeyFindUnique, create: idempotencyKeyCreate },
      };
      base['$transaction'] = jest.fn(async (fn: (tx: unknown) => unknown) => fn(base));

      const checklistsService = {
        computeInstanceScore: jest.fn(async () => overrides.score ?? { totalScore: 8, maxScore: 10, scored: true, percentage: 80, passThreshold: 80 }),
      } as unknown as import('./checklists.service.js').ChecklistsService;

      return {
        prisma: base as unknown as PrismaService,
        checklistsService,
        scoreRevisionCreate,
        instanceUpdate,
        sessionEventCreate,
        scoreRevisionFindMany,
        idempotencyKeyFindUnique,
        idempotencyKeyCreate,
        revisionFindUnique,
      };
    }

    it('creates a ChecklistScoreRevision, updates the instance score, and records a score_recalculated event', async () => {
      const { prisma, checklistsService, scoreRevisionCreate, instanceUpdate, sessionEventCreate } = createRecalculatePrisma();
      const auditLog = { record: jest.fn(async () => undefined) };
      const service = new ChecklistSessionService(prisma, checklistsService, auditLog as never);

      const result = await service.recalculateScore(sessionId, organizationId, 'Fixing a scoring bug', actorId, {});

      expect(result).toMatchObject({ id: 'revision-1' });
      expect(scoreRevisionCreate).toHaveBeenCalledWith({
        data: {
          organizationId,
          instanceId,
          previousPercentage: 70,
          newPercentage: 80,
          previousPassed: false,
          newPassed: true,
          newScored: true,
          formula: 'snapshot',
          reason: 'Fixing a scoring bug',
          actorUserId: actorId,
        },
      });
      expect(instanceUpdate).toHaveBeenCalledWith({
        where: { id: instanceId },
        data: { totalScore: 8, maxScore: 10, percentage: 80, passed: true, scored: true },
      });
      expect(sessionEventCreate).toHaveBeenCalledWith({
        data: expect.objectContaining({ organizationId, sessionId, eventType: 'score_recalculated', actorUserId: actorId }),
      });
      expect(auditLog.record).toHaveBeenCalledWith(
        expect.objectContaining({ organizationId, actorId, action: 'checklist_score_revision.created', targetId: instanceId }),
      );
    });

    it('forwards the chosen formula and stores it in the revision, event and audit (PR 335)', async () => {
      const { prisma, checklistsService, scoreRevisionCreate, sessionEventCreate } = createRecalculatePrisma();
      const auditLog = { record: jest.fn(async () => undefined) };
      const service = new ChecklistSessionService(prisma, checklistsService, auditLog as never);
      await service.recalculateScore(sessionId, organizationId, 'Equal weighting', actorId, {}, 'formula-key', 'criteria');
      expect(checklistsService.computeInstanceScore).toHaveBeenCalledWith(instanceId, organizationId, expect.anything(), 'criteria');
      expect(scoreRevisionCreate).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ formula: 'criteria' }) }));
      expect(sessionEventCreate).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ metadata: expect.objectContaining({ formula: 'criteria' }) }) }));
      expect(auditLog.record).toHaveBeenCalledWith(expect.objectContaining({ metadata: expect.objectContaining({ formula: 'criteria' }) }));
    });

    it('still records a revision when the recalculation produces no change', async () => {
      const { prisma, checklistsService, scoreRevisionCreate } = createRecalculatePrisma({
        session: { instance: { status: 'completed', percentage: 80, passed: true } },
      });
      const service = new ChecklistSessionService(prisma, checklistsService, { record: jest.fn() } as never);

      await service.recalculateScore(sessionId, organizationId, 'Double-checking after a dispute', actorId, {});

      expect(scoreRevisionCreate).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ previousPercentage: 80, newPercentage: 80 }) }));
    });

    it('never marks passed=true for a session whose instance is not completed, even at 100%', async () => {
      const { prisma, checklistsService, scoreRevisionCreate } = createRecalculatePrisma({
        session: { instance: { status: 'in_progress', percentage: 0, passed: false } },
        score: { totalScore: 10, maxScore: 10, scored: true, percentage: 100, passThreshold: 80 },
      });
      const service = new ChecklistSessionService(prisma, checklistsService, { record: jest.fn() } as never);

      await service.recalculateScore(sessionId, organizationId, 'Sanity check mid-session', actorId, {});

      expect(scoreRevisionCreate).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ newPassed: false }) }));
    });

    it('denies recalculating a session outside the caller scope', async () => {
      const { prisma, checklistsService } = createRecalculatePrisma();
      (prisma.checklistSession.findFirst as jest.Mock).mockResolvedValueOnce(null);
      const service = new ChecklistSessionService(prisma, checklistsService, { record: jest.fn() } as never);

      await expect(service.recalculateScore(sessionId, organizationId, 'reason', actorId, { observerId: 'someone-else' })).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('lists score revisions for the session\'s underlying instance, oldest first', async () => {
      const { prisma, checklistsService, scoreRevisionFindMany } = createRecalculatePrisma();
      const service = new ChecklistSessionService(prisma, checklistsService, { record: jest.fn() } as never);

      await service.listScoreRevisions(sessionId, organizationId, {});

      expect(scoreRevisionFindMany).toHaveBeenCalledWith({
        where: { instanceId, organizationId },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
    });

    it('raises NotFoundException listing revisions for a session outside scope', async () => {
      const { prisma, checklistsService } = createRecalculatePrisma();
      (prisma.checklistSession.findFirst as jest.Mock).mockResolvedValueOnce(null);
      const service = new ChecklistSessionService(prisma, checklistsService, { record: jest.fn() } as never);

      await expect(service.listScoreRevisions(sessionId, organizationId, {})).rejects.toBeInstanceOf(NotFoundException);
    });

    it('replays the stored revision for a retry with the same idempotencyKey, without writing a second revision or audit entry (PR 301)', async () => {
      const cachedRevision = { id: 'revision-1', instanceId, previousPercentage: 70, newPercentage: 80, scored: true, newScored: true, formula: 'snapshot' };
      const { prisma, checklistsService, scoreRevisionCreate } = createRecalculatePrisma();
      (prisma.checklistIdempotencyKey.findUnique as jest.Mock).mockResolvedValueOnce({ responseBody: cachedRevision });
      const auditLog = { record: jest.fn(async () => undefined) };
      const service = new ChecklistSessionService(prisma, checklistsService, auditLog as never);

      const result = await service.recalculateScore(sessionId, organizationId, 'Fixing a scoring bug', actorId, {}, 'retry-key-5');

      expect(result).toEqual(cachedRevision);
      expect(scoreRevisionCreate).not.toHaveBeenCalled();
      expect(auditLog.record).not.toHaveBeenCalled();
    });

    it('falls back to the revision\'s own persisted `newScored` flag when replaying a legacy cache row that predates the field, not the instance\'s current (possibly since-changed) scored state', async () => {
      // Cached before the fix that started stashing `scored` alongside the revision -- the
      // response body is raw historical JSON, never migrated. Deliberately not reading
      // ChecklistInstance.scored for this: it's mutable, and a later submitItemResult() call could
      // have changed it since this revision was created, which would silently misreport a stale
      // recalculation as reflecting today's (unrelated) scored state.
      const cachedRevision = { id: 'revision-1', instanceId, previousPercentage: 70, newPercentage: 0 };
      const { prisma, checklistsService, revisionFindUnique } = createRecalculatePrisma();
      (prisma.checklistIdempotencyKey.findUnique as jest.Mock).mockResolvedValueOnce({ responseBody: cachedRevision });
      const service = new ChecklistSessionService(prisma, checklistsService, { record: jest.fn() } as never);

      const result = await service.recalculateScore(sessionId, organizationId, 'Fixing a scoring bug', actorId, {}, 'retry-key-legacy');

      expect(result).toEqual({ ...cachedRevision, scored: true, newScored: true, formula: 'snapshot' });
      expect(revisionFindUnique).toHaveBeenCalledWith({ where: { id: 'revision-1' }, select: { newScored: true, formula: true } });
    });

    it('stores the response under the given idempotencyKey on a fresh (first) recalculate', async () => {
      const { prisma, checklistsService, idempotencyKeyCreate } = createRecalculatePrisma();
      const service = new ChecklistSessionService(prisma, checklistsService, { record: jest.fn() } as never);

      await service.recalculateScore(sessionId, organizationId, 'Fixing a scoring bug', actorId, {}, 'retry-key-6');

      expect(idempotencyKeyCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ organizationId, scope: 'session.recalculate', key: 'retry-key-6' }),
        }),
      );
    });
  });

  describe('exportCsv (PR 336)', () => {
    it('rejects an export above the row cap instead of truncating it silently', async () => {
      const prisma = createPrisma({ checklistSession: { findMany: jest.fn(async () => Array.from({ length: 5001 }, () => ({}))) } });
      const service = new ChecklistSessionService(prisma, fakeChecklists());

      await expect(service.exportCsv(organizationId, { page: 1, pageSize: 25, sort: 'scheduled' }, {}, { id: actorId, locale: 'en' })).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});
