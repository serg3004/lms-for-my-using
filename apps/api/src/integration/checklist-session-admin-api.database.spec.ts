/// <reference types="jest" />

import { randomUUID } from 'node:crypto';

import { BadRequestException } from '@nestjs/common';

import { PrismaService } from '../database/prisma.service.js';
import type { CurrentUser } from '../modules/auth/public.js';
import { ChecklistReviewAccessService } from '../modules/checklists/checklist-review-access.service.js';
import { ChecklistSessionService } from '../modules/checklists/checklist-session.service.js';
import { ChecklistsService } from '../modules/checklists/checklists.service.js';
import { OrganizationAccessScopeService } from '../modules/organization-access-scope/public.js';
import type { UploadService } from '../modules/upload/public.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

// PR 292 acceptance criteria, verified against real Postgres: bulk create's partial-success
// semantics, repeat's fresh-instance/session pair, result projection joining ChecklistInstance
// data onto ChecklistSession, participant lookup's manager-team scoping, and the published-only
// checklist lookup.
describe('checklist session admin API (PR 292) — database', () => {
  let prisma: PrismaService;
  let checklistsService: ChecklistsService;
  let sessionService: ChecklistSessionService;
  let reviewAccess: ChecklistReviewAccessService;
  let organizationId: string;
  let observerId: string;
  let checklistId: string;

  function currentUser(id: string, roles: CurrentUser['roles']): CurrentUser {
    return {
      id,
      organizationId,
      email: `${id}@example.test`,
      firstName: 'Test',
      lastName: 'User',
      middleName: null,
      position: null,
      shift: null,
      phone: null,
      status: 'active',
      locale: 'en',
      timezone: 'UTC',
      roles,
    };
  }

  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, {
      allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true',
    });
    prisma = new PrismaService();
    await prisma.$connect();
    checklistsService = new ChecklistsService(prisma, {} as UploadService);
    sessionService = new ChecklistSessionService(prisma, checklistsService);
    reviewAccess = new ChecklistReviewAccessService(prisma, new OrganizationAccessScopeService(prisma));
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    const runId = randomUUID();
    const organization = await prisma.organization.create({
      data: { name: `Admin API ${runId}`, slug: `admin-api-${runId}` },
    });
    organizationId = organization.id;

    const observer = await prisma.user.create({
      data: {
        organizationId,
        email: `observer-${runId}@example.test`,
        passwordHash: 'not-used-by-this-test',
        firstName: 'Admin',
        lastName: 'Observer',
      },
    });
    observerId = observer.id;
    await prisma.membership.create({ data: { organizationId, userId: observerId, role: 'instructor' } });

    const checklist = await prisma.checklist.create({
      data: { organizationId, title: 'Admin API checklist', status: 'published' },
    });
    checklistId = checklist.id;
  });

  afterEach(async () => {
    await prisma.checklistSessionEvent.deleteMany({ where: { organizationId } });
    await prisma.checklistSession.deleteMany({ where: { organizationId } });
    await prisma.checklistItemResult.deleteMany({ where: { organizationId } });
    await prisma.checklistInstance.deleteMany({ where: { organizationId } });
    await prisma.checklistItem.deleteMany({ where: { organizationId } });
    await prisma.departmentMembership.deleteMany({ where: { organizationId } });
    await prisma.department.deleteMany({ where: { organizationId } });
    await prisma.managerGroup.deleteMany({ where: { organizationId } });
    await prisma.groupMember.deleteMany({ where: { organizationId } });
    await prisma.group.deleteMany({ where: { organizationId } });
    await prisma.checklist.deleteMany({ where: { organizationId } });
    await prisma.membership.deleteMany({ where: { organizationId } });
    await prisma.user.deleteMany({ where: { organizationId } });
    await prisma.organization.deleteMany({ where: { id: organizationId } });
  });

  it('bulk create: independent sessions per learner, one already-active recipient is skipped without failing the batch', async () => {
    const [learnerA, learnerB] = await Promise.all([
      prisma.user.create({ data: { organizationId, email: `a-${randomUUID()}@example.test`, passwordHash: 'x', firstName: 'A', lastName: 'Learner' } }),
      prisma.user.create({ data: { organizationId, email: `b-${randomUUID()}@example.test`, passwordHash: 'x', firstName: 'B', lastName: 'Learner' } }),
    ]);
    // Give learnerA a pre-existing active assignment for this checklist so bulk create must skip them.
    await checklistsService.assignChecklist(checklistId, organizationId, { userId: learnerA.id }, observerId);

    const result = await sessionService.bulkCreate(
      organizationId,
      { checklistId, learnerIds: [learnerA.id, learnerB.id], observerId },
      observerId,
      {},
    );

    expect(result.created).toBe(1);
    expect(result.skipped).toBe(1);
    expect(result.results).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ learnerId: learnerA.id, status: 'skipped' }),
        expect.objectContaining({ learnerId: learnerB.id, status: 'created' }),
      ]),
    );

    const sessions = await prisma.checklistSession.findMany({ where: { organizationId } });
    expect(sessions).toHaveLength(1);
    expect(sessions[0]?.instanceId).not.toBeNull();
    expect(sessions[0]?.durationMinutes).toBeNull();

    const auditEntries = await prisma.auditLog.findMany({ where: { organizationId, action: 'checklist_session.bulk_created' } });
    expect(auditEntries).toHaveLength(1);
  });

  it('individual schedules persist their own instants/durations and move reminders across DST (PR 329)', async () => {
    const [learnerA, learnerB] = await Promise.all(['a', 'b'].map((name) => prisma.user.create({
      data: { organizationId, email: `schedule-${name}-${randomUUID()}@example.test`, passwordHash: 'x', firstName: name, lastName: 'Learner' },
    })));
    const beforeDst = '2026-03-08T06:30:00.000Z';
    const afterDst = '2026-03-08T07:30:00.000Z';
    const result = await sessionService.bulkCreate(organizationId, {
      checklistId, observerId, learnerIds: [learnerA.id, learnerB.id],
      scheduledAt: '2026-01-01T12:00:00.000Z', durationMinutes: 30, timezone: 'America/New_York',
      // Deliberately reversed: schedules are matched by learner, never array position.
      schedules: [
        { learnerId: learnerB.id, scheduledAt: afterDst, durationMinutes: 45, timezone: 'Europe/Berlin' },
        { learnerId: learnerA.id, scheduledAt: beforeDst },
      ],
    }, observerId, {});
    expect(result).toMatchObject({ created: 2, skipped: 0, failed: 0 });
    const sessions = await prisma.checklistSession.findMany({ where: { organizationId }, include: { instance: true } });
    const sessionA = sessions.find((session) => session.instance.userId === learnerA.id)!;
    const sessionB = sessions.find((session) => session.instance.userId === learnerB.id)!;
    expect(sessionA).toMatchObject({ scheduledAt: new Date(beforeDst), durationMinutes: 30, timezone: 'America/New_York' });
    expect(sessionB).toMatchObject({ scheduledAt: new Date(afterDst), durationMinutes: 45, timezone: 'Europe/Berlin' });
    for (const session of sessions) {
      const reminders = await prisma.checklistSessionReminder.findMany({ where: { sessionId: session.id } });
      expect(reminders).toHaveLength(1);
      expect(reminders[0]).toMatchObject({ reminderType: 'pre_start', status: 'pending', scheduledFor: new Date(session.scheduledAt!.getTime() - 86_400_000) });
    }

    // The repeated local hour in New York is represented by an unambiguous UTC instant.
    const rescheduledAt = '2026-11-01T06:30:00.000Z';
    const updated = await sessionService.update(sessionA.id, organizationId, {
      version: sessionA.version, scheduledAt: rescheduledAt, durationMinutes: 60,
    }, observerId, {});
    expect(updated).toMatchObject({ scheduledAt: new Date(rescheduledAt), durationMinutes: 60, version: 2 });
    const reminder = await prisma.checklistSessionReminder.findUniqueOrThrow({ where: { sessionId_reminderType: { sessionId: sessionA.id, reminderType: 'pre_start' } } });
    expect(reminder.scheduledFor.toISOString()).toBe('2026-10-31T06:30:00.000Z');
    const cleared = await sessionService.update(sessionA.id, organizationId, { version: updated.version, durationMinutes: null }, observerId, {});
    expect(cleared.durationMinutes).toBeNull();
    expect(cleared.scheduledAt).toEqual(new Date(rescheduledAt));
    expect(await prisma.checklistSessionReminder.count({ where: { sessionId: sessionA.id } })).toBe(1);
  });

  it('individual schedules retain per-recipient skips and scope failures (PR 329)', async () => {
    const [active, allowed, outside] = await Promise.all(['active', 'allowed', 'outside'].map((name) => prisma.user.create({
      data: { organizationId, email: `partial-${name}-${randomUUID()}@example.test`, passwordHash: 'x', firstName: name, lastName: 'Learner' },
    })));
    await checklistsService.assignChecklist(checklistId, organizationId, { userId: active.id }, observerId);
    const result = await sessionService.bulkCreate(organizationId, {
      checklistId, observerId, learnerIds: [active.id, allowed.id, outside.id], durationMinutes: 30,
      schedules: [outside, allowed, active].map((learner) => ({ learnerId: learner.id, scheduledAt: '2026-11-10T10:00:00.000Z', durationMinutes: null })),
    }, observerId, { id: { in: [active.id, allowed.id] } });
    expect(result).toMatchObject({ created: 1, skipped: 1, failed: 1 });
    expect(result.results).toEqual(expect.arrayContaining([
      expect.objectContaining({ learnerId: active.id, status: 'skipped' }),
      expect.objectContaining({ learnerId: allowed.id, status: 'created' }),
      expect.objectContaining({ learnerId: outside.id, status: 'failed' }),
    ]));
    const sessions = await prisma.checklistSession.findMany({ where: { organizationId }, include: { instance: true } });
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({ durationMinutes: null, instance: { userId: allowed.id } });
    expect(await prisma.checklistInstance.count({ where: { organizationId, userId: outside.id } })).toBe(0);
  });

  it('concurrent individual batches create one assignment/session pair for the same employee (PR 329)', async () => {
    const learner = await prisma.user.create({ data: { organizationId, email: `race-${randomUUID()}@example.test`, passwordHash: 'x', firstName: 'Race', lastName: 'Learner' } });
    const input = {
      checklistId, observerId, learnerIds: [learner.id],
      schedules: [{ learnerId: learner.id, scheduledAt: '2026-11-10T10:00:00.000Z', durationMinutes: 20 }],
    };
    const results = await Promise.all([
      sessionService.bulkCreate(organizationId, input, observerId, {}),
      sessionService.bulkCreate(organizationId, input, observerId, {}),
    ]);
    expect(results.reduce((count, result) => count + result.created, 0)).toBe(1);
    expect(results.reduce((count, result) => count + result.skipped, 0)).toBe(1);
    expect(await prisma.checklistInstance.count({ where: { organizationId } })).toBe(1);
    expect(await prisma.checklistSession.count({ where: { organizationId } })).toBe(1);
    expect(await prisma.checklistSessionReminder.count({ where: { organizationId } })).toBe(1);
  });

  // PR 306 anomaly #4: the admin's create-session wizard loads the published-checklist picker up
  // front, but nothing stops another admin from archiving that same checklist before the wizard's
  // submit actually reaches the server (the classic TOCTOU window a mock-only unit test can't
  // exercise). This proves the real, unmocked assignChecklist() rejection propagates through
  // ChecklistSessionService.bulkCreate() against actual Postgres: the whole batch is aborted (not
  // silently partial-successed), no ChecklistSession/ChecklistInstance rows are created for either
  // recipient, and no bulk_created audit entry is written for a request that never truly happened.
  it('bulk create: aborts the whole batch, with no partial rows, when the checklist was archived before the request landed', async () => {
    const [learnerA, learnerB] = await Promise.all([
      prisma.user.create({ data: { organizationId, email: `arch-a-${randomUUID()}@example.test`, passwordHash: 'x', firstName: 'A', lastName: 'Learner' } }),
      prisma.user.create({ data: { organizationId, email: `arch-b-${randomUUID()}@example.test`, passwordHash: 'x', firstName: 'B', lastName: 'Learner' } }),
    ]);
    // Simulates the wizard having loaded this checklist while it was still published, then the
    // checklist being archived by another admin before the wizard's own submit request arrives.
    await prisma.checklist.update({ where: { id: checklistId }, data: { status: 'archived' } });

    await expect(
      sessionService.bulkCreate(organizationId, { checklistId, learnerIds: [learnerA.id, learnerB.id], observerId }, observerId, {}),
    ).rejects.toThrow('Cannot assign a checklist that is not published');

    const sessions = await prisma.checklistSession.findMany({ where: { organizationId } });
    expect(sessions).toHaveLength(0);
    const instances = await prisma.checklistInstance.findMany({ where: { organizationId } });
    expect(instances).toHaveLength(0);
    const auditEntries = await prisma.auditLog.findMany({ where: { organizationId, action: 'checklist_session.bulk_created' } });
    expect(auditEntries).toHaveLength(0);
  });

  it('repeat: creates a fresh instance/session pair from a completed session, copying observer/policy/timezone; rejects an active session', async () => {
    const learner = await prisma.user.create({ data: { organizationId, email: `learner-${randomUUID()}@example.test`, passwordHash: 'x', firstName: 'C', lastName: 'Learner' } });
    const item = await prisma.checklistItem.create({
      data: { organizationId, checklistId, order: 0, text: 'Item', points: 10, isRequired: true },
    });
    const instance = await checklistsService.assignChecklist(checklistId, organizationId, { userId: learner.id }, observerId);
    const session = await sessionService.create(
      organizationId,
      { instanceId: instance.id, observerId, locationCapturePolicy: 'required', timezone: 'Europe/Moscow' },
      observerId,
    );
    await sessionService.transition(session.id, organizationId, 'start', 1, observerId, {});

    // Can't repeat while the session itself is active.
    await expect(sessionService.repeatSession(session.id, organizationId, observerId, {})).rejects.toBeInstanceOf(BadRequestException);

    // The `required` policy refuses completion until the place of the check exists (stage 27.18).
    await sessionService.captureLocation(session.id, organizationId, 'end', { status: 'captured', latitude: 43.2, longitude: 76.9 }, observerId, {});
    await sessionService.transition(session.id, organizationId, 'complete', 2, observerId, {});
    // Completing the *session* doesn't complete the underlying *instance* (they're decoupled per
    // the ADR) -- the learner must actually submit the checklist before it can be repeated,
    // exactly like a real assignment would need to finish before a fresh one can be created.
    await checklistsService.submitItemResult(instance.id, item.id, organizationId, observerId, true, { checked: true });

    const repeated = await sessionService.repeatSession(session.id, organizationId, observerId, {});

    expect(repeated.instanceId).not.toBe(instance.id);
    expect(repeated.observerId).toBe(observerId);
    expect(repeated.locationCapturePolicy).toBe('required');
    expect(repeated.timezone).toBe('Europe/Moscow');
    expect(repeated.status).toBe('scheduled');

    const newInstance = await prisma.checklistInstance.findUniqueOrThrow({ where: { id: repeated.instanceId } });
    expect(newInstance.userId).toBe(learner.id);
    expect(newInstance.checklistId).toBe(checklistId);
  });

  it('list/get project checklist/learner/observer/result from the underlying ChecklistInstance', async () => {
    const learner = await prisma.user.create({ data: { organizationId, email: `learner-${randomUUID()}@example.test`, passwordHash: 'x', firstName: 'Ivan', lastName: 'Petrov' } });
    const instance = await checklistsService.assignChecklist(checklistId, organizationId, { userId: learner.id }, observerId);
    const created = await sessionService.create(organizationId, { instanceId: instance.id, observerId }, observerId);

    const adminViewer = { isLearnerOnly: false, feedbackVisibility: 'after_completion' as const };
    const fetched = await sessionService.get(created.id, organizationId, {}, adminViewer);
    expect(fetched.checklist).toMatchObject({ id: checklistId, title: 'Admin API checklist' });
    expect(fetched.learner).toMatchObject({ id: learner.id, firstName: 'Ivan', lastName: 'Petrov' });
    expect(fetched.observer).toMatchObject({ id: observerId });
    expect(fetched.result).toMatchObject({ instanceStatus: 'assigned', percentage: 0, passed: false, scored: true });

    const listed = await sessionService.list(organizationId, { page: 1, pageSize: 25 }, {}, adminViewer);
    expect(listed.items).toHaveLength(1);
    expect(listed.items[0]).toMatchObject({ checklist: { title: 'Admin API checklist' } });
  });

  it('list: department, checklist and learner filters combine and a manager scope still narrows them (PR 325)', async () => {
    const [deptA, deptB] = await Promise.all([
      prisma.department.create({ data: { organizationId, name: `Dept A ${randomUUID()}`, code: `A-${randomUUID()}` } }),
      prisma.department.create({ data: { organizationId, name: `Dept B ${randomUUID()}`, code: `B-${randomUUID()}` } }),
    ]);
    const [learnerA, learnerB] = await Promise.all([
      prisma.user.create({ data: { organizationId, email: `dept-a-${randomUUID()}@example.test`, passwordHash: 'x', firstName: 'Dept', lastName: 'A' } }),
      prisma.user.create({ data: { organizationId, email: `dept-b-${randomUUID()}@example.test`, passwordHash: 'x', firstName: 'Dept', lastName: 'B' } }),
    ]);
    await prisma.departmentMembership.createMany({
      data: [
        { organizationId, departmentId: deptA.id, userId: learnerA.id, isPrimary: true },
        { organizationId, departmentId: deptB.id, userId: learnerB.id, isPrimary: true },
      ],
    });
    const otherChecklist = await prisma.checklist.create({ data: { organizationId, title: 'Other checklist', status: 'published' } });
    const instanceA = await checklistsService.assignChecklist(checklistId, organizationId, { userId: learnerA.id }, observerId);
    const instanceB = await checklistsService.assignChecklist(otherChecklist.id, organizationId, { userId: learnerB.id }, observerId);
    const sessionA = await sessionService.create(organizationId, { instanceId: instanceA.id, observerId }, observerId);
    const sessionB = await sessionService.create(organizationId, { instanceId: instanceB.id, observerId }, observerId);
    const viewer = { isLearnerOnly: false, feedbackVisibility: 'after_completion' as const };
    const ids = async (query: Record<string, unknown>, scope: object = {}) =>
      (await sessionService.list(organizationId, { page: 1, pageSize: 25, ...query }, scope, viewer)).items.map((item) => item.id);

    expect(await ids({ departmentId: deptA.id })).toEqual([sessionA.id]);
    expect(await ids({ departmentId: deptB.id })).toEqual([sessionB.id]);
    expect(await ids({ departmentId: deptA.id, checklistId })).toEqual([sessionA.id]);
    expect(await ids({ departmentId: deptA.id, checklistId: otherChecklist.id })).toEqual([]);
    expect(await ids({ departmentId: deptB.id, learnerId: learnerB.id })).toEqual([sessionB.id]);

    // A scope that only exposes learnerA must not be widened by asking for department B.
    const narrowScope = { instance: { userId: learnerA.id } };
    expect(await ids({ departmentId: deptB.id }, narrowScope)).toEqual([]);
    expect(await ids({ departmentId: deptA.id }, narrowScope)).toEqual([sessionA.id]);

    await prisma.departmentMembership.deleteMany({ where: { organizationId } });
    await prisma.department.deleteMany({ where: { organizationId } });
  });

  it('copyChecklist: a published checklist becomes an independent draft with its groups and criteria, without assignments (PR 327)', async () => {
    const group = await prisma.checklistItemGroup.create({ data: { organizationId, checklistId, title: 'Hygiene', order: 0 } });
    await prisma.checklistItem.createMany({
      data: [
        { organizationId, checklistId, groupId: group.id, order: 0, text: 'Wash hands', points: 5, isRequired: true, photoRequired: true, weight: 2, allowSkip: true },
        { organizationId, checklistId, order: 1, text: 'Ungrouped', points: 3, isRequired: false },
        { organizationId, checklistId, order: 2, text: 'Removed', points: 1, deletedAt: new Date() },
      ],
    });
    const learner = await prisma.user.create({ data: { organizationId, email: `copy-${randomUUID()}@example.test`, passwordHash: 'x', firstName: 'C', lastName: 'Opy' } });
    await checklistsService.assignChecklist(checklistId, organizationId, { userId: learner.id }, observerId);

    const copy = await checklistsService.copyChecklist(checklistId, organizationId, observerId);

    expect(copy.id).not.toBe(checklistId);
    expect(copy.title).toBe('Admin API checklist (копия)');
    expect(copy.status).toBe('draft');
    expect(copy.createdBy).toBe(observerId);
    expect(copy.itemGroups).toHaveLength(1);
    expect(copy.itemGroups[0]).toMatchObject({ title: 'Hygiene', checklistId: copy.id });
    expect(copy.itemGroups[0]!.id).not.toBe(group.id);
    expect(copy.items.map((item) => item.text)).toEqual(['Wash hands', 'Ungrouped']);
    expect(copy.items[0]).toMatchObject({ groupId: copy.itemGroups[0]!.id, points: 5, photoRequired: true, weight: 2, allowSkip: true });
    expect(copy.items[1]!.groupId).toBeNull();
    expect(await prisma.checklistInstance.count({ where: { checklistId: copy.id } })).toBe(0);
    // The source is untouched.
    expect(await prisma.checklistItem.count({ where: { checklistId, deletedAt: null } })).toBe(2);
    expect(await prisma.checklistInstance.count({ where: { checklistId } })).toBe(1);
    await expect(checklistsService.copyChecklist(copy.id, randomUUID(), observerId)).rejects.toThrow('Checklist not found');
  });

  it('participant lookup: observer lookup uses the default instructor/manager/admin roles; learner role is scoped to the manager\'s effective team', async () => {
    const manager = await prisma.user.create({ data: { organizationId, email: `manager-${randomUUID()}@example.test`, passwordHash: 'x', firstName: 'Manager', lastName: 'User' } });
    await prisma.membership.create({ data: { organizationId, userId: manager.id, role: 'manager' } });

    const group = await prisma.group.create({ data: { organizationId, name: `Team ${randomUUID()}`, slug: `team-${randomUUID()}` } });
    await prisma.managerGroup.create({ data: { organizationId, groupId: group.id, managerId: manager.id } });

    const inTeam = await prisma.user.create({ data: { organizationId, email: `in-team-${randomUUID()}@example.test`, passwordHash: 'x', firstName: 'InTeam', lastName: 'Learner' } });
    await prisma.groupMember.create({ data: { organizationId, groupId: group.id, userId: inTeam.id } });
    const outsideTeam = await prisma.user.create({ data: { organizationId, email: `outside-${randomUUID()}@example.test`, passwordHash: 'x', firstName: 'Outside', lastName: 'Learner' } });

    // Default observer lookup includes instructor/manager/admin, independent of learner scope.
    const observerResults = await sessionService.listParticipants(organizationId, { role: 'observer', page: 1, pageSize: 25 }, {});
    expect(observerResults.items.map((u) => u.id)).toEqual(expect.arrayContaining([observerId, manager.id]));
    expect(observerResults.items.map((u) => u.id)).not.toContain(inTeam.id);

    // Learner lookup for a manager: only their effective team.
    const managerScope = await reviewAccess.participantLearnerScope(currentUser(manager.id, ['manager']));
    const managerLearners = await sessionService.listParticipants(organizationId, { role: 'learner', page: 1, pageSize: 25 }, managerScope);
    const managerLearnerIds = managerLearners.items.map((u) => u.id);
    expect(managerLearnerIds).toContain(inTeam.id);
    expect(managerLearnerIds).not.toContain(outsideTeam.id);

    // Learner lookup for admin: tenant-wide.
    const adminScope = await reviewAccess.participantLearnerScope(currentUser('admin-actor', ['admin']));
    const adminLearners = await sessionService.listParticipants(organizationId, { role: 'learner', page: 1, pageSize: 25 }, adminScope);
    const adminLearnerIds = adminLearners.items.map((u) => u.id);
    expect(adminLearnerIds).toContain(inTeam.id);
    expect(adminLearnerIds).toContain(outsideTeam.id);

    // Bulk create enforces the same team scope server-side, not just in the picker: a manager
    // posting an outside-team learner id directly (bypassing the picker UI) must not get a
    // session created for that learner.
    const bulkResult = await sessionService.bulkCreate(
      organizationId,
      { checklistId, learnerIds: [inTeam.id, outsideTeam.id], observerId },
      manager.id,
      managerScope,
    );
    expect(bulkResult.created).toBe(1);
    expect(bulkResult.results).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ learnerId: inTeam.id, status: 'created' }),
        expect.objectContaining({ learnerId: outsideTeam.id, status: 'failed', reason: 'Learner is outside your scope' }),
      ]),
    );
    const outsideTeamInstance = await prisma.checklistInstance.findFirst({ where: { organizationId, userId: outsideTeam.id, checklistId } });
    expect(outsideTeamInstance).toBeNull();
  });

  it('repeat is atomic: a session-creation failure rolls back the fresh assignment instead of orphaning it', async () => {
    // The item must exist before assignChecklist() so it's captured in the instance's
    // templateSnapshot -- submitItemResult() resolves items from that snapshot, not live rows.
    const item = await prisma.checklistItem.create({ data: { organizationId, checklistId, order: 1, text: 'Item2', points: 10, isRequired: true } });
    const learner = await prisma.user.create({ data: { organizationId, email: `learner-${randomUUID()}@example.test`, passwordHash: 'x', firstName: 'D', lastName: 'Learner' } });
    const instance = await checklistsService.assignChecklist(checklistId, organizationId, { userId: learner.id }, observerId);
    const session = await sessionService.create(organizationId, { instanceId: instance.id, observerId }, observerId);
    await sessionService.transition(session.id, organizationId, 'start', 1, observerId, {});
    await sessionService.transition(session.id, organizationId, 'complete', 2, observerId, {});
    await checklistsService.submitItemResult(instance.id, item.id, organizationId, observerId, true, { checked: true });

    // The observer loses their instructor membership after the original session completed but
    // before repeat runs, so `createSessionInTransaction`'s observer check fails.
    await prisma.membership.deleteMany({ where: { organizationId, userId: observerId, role: 'instructor' } });

    await expect(sessionService.repeatSession(session.id, organizationId, observerId, {})).rejects.toBeInstanceOf(BadRequestException);

    // The fresh ChecklistInstance created by assignChecklist() inside the same transaction must
    // have rolled back too -- no orphaned active assignment left blocking a future retry.
    const active = await prisma.checklistInstance.findFirst({
      where: { checklistId, userId: learner.id, status: { in: ['assigned', 'in_progress', 'submitted'] }, deletedAt: null },
    });
    expect(active).toBeNull();

    // assignChecklist() no longer records its own "checklist_instance.assigned" audit entry when
    // it runs inside a caller-managed transaction (it writes through the root connection, not the
    // transaction) -- otherwise this failed attempt would leave a false "assigned" audit trail
    // entry for an instance that was actually rolled back. Only the one standalone
    // assignChecklist() call above (for the original instance) should have recorded one so far.
    const assignedAuditEntries = await prisma.auditLog.findMany({
      where: { organizationId, action: 'checklist_instance.assigned' },
    });
    expect(assignedAuditEntries).toHaveLength(1);
    expect(assignedAuditEntries[0]?.targetId).toBe(instance.id);

    // Restore the role and confirm a retry now succeeds (proves the rollback, not just the 400).
    await prisma.membership.create({ data: { organizationId, userId: observerId, role: 'instructor' } });
    const repeated = await sessionService.repeatSession(session.id, organizationId, observerId, {});
    expect(repeated.status).toBe('scheduled');
  });

  it('published checklist lookup: GET-equivalent filter excludes drafts', async () => {
    await prisma.checklist.create({ data: { organizationId, title: 'Draft checklist', status: 'draft' } });

    const published = await checklistsService.listChecklists(organizationId, 'published');
    expect(published.map((c) => c.title)).toEqual(['Admin API checklist']);

    const all = await checklistsService.listChecklists(organizationId);
    expect(all).toHaveLength(2);
  });
});
