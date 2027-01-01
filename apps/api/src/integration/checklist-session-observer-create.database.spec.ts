import ExcelJS from 'exceljs';
/// <reference types="jest" />
import { randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException, UnprocessableEntityException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { PrismaService } from '../database/prisma.service.js';
import { RolesGuard } from '../modules/auth/roles.guard.js';
import type { AuthenticatedRequest, CurrentUser } from '../modules/auth/public.js';
import { ChecklistReviewAccessService } from '../modules/checklists/checklist-review-access.service.js';
import { ChecklistWorkplaceSettingsService } from '../modules/checklists/checklist-workplace-settings.service.js';
import { ChecklistSessionService } from '../modules/checklists/checklist-session.service.js';
import { ChecklistsService } from '../modules/checklists/checklists.service.js';
import { OrganizationAccessScopeService } from '../modules/organization-access-scope/public.js';
import type { UploadService } from '../modules/upload/public.js';
import { assertSafeTestDatabase } from './database-test-safety.js';
import { checklistHttp, checklistControllerOf, type ChecklistHttp } from '../testing/checklist-http.js';

// PR 331/349 IDOR matrix: real membership guard + controller + scoped Prisma queries.
describe('observer session creation and conduct access (PR 331/349) — database', () => {
  let prisma: PrismaService;
  let controller: ChecklistHttp;
  let sessions: ChecklistSessionService;
  let workplaceSettings: ChecklistWorkplaceSettingsService;
  let access: ChecklistReviewAccessService;
  let organizationId: string;
  let foreignOrganizationId: string;
  let observer: CurrentUser;
  let otherObserver: CurrentUser;
  let learner: CurrentUser;
  let outsider: CurrentUser;
  let checklistId: string;
  let foreignInstanceId: string;

  async function user(org: string, roles: CurrentUser['roles']): Promise<CurrentUser> {
    const created = await prisma.user.create({ data: { organizationId: org, email: `${randomUUID()}@example.test`, passwordHash: 'unused', firstName: 'Test', lastName: 'User' } });
    await prisma.membership.createMany({ data: roles.map((role) => ({ organizationId: org, userId: created.id, role })) });
    return { ...created, roles };
  }
  async function request(actor: CurrentUser, handler: keyof ChecklistHttp): Promise<AuthenticatedRequest> {
    const req = { currentUser: actor } as AuthenticatedRequest;
    const context = {
      getHandler: () => controller[handler], getClass: () => checklistControllerOf(handler),
      switchToHttp: () => ({ getRequest: () => req }),
    } as unknown as ExecutionContext;
    await new RolesGuard(prisma, new Reflector()).canActivate(context);
    return req;
  }
  async function instance(userId: string) {
    return prisma.checklistInstance.create({ data: { organizationId, checklistId, userId } });
  }

  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, { allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true' });
    prisma = new PrismaService(); await prisma.$connect();
    const checklists = new ChecklistsService(prisma, {} as UploadService);
    access = new ChecklistReviewAccessService(prisma, new OrganizationAccessScopeService(prisma));
    sessions = new ChecklistSessionService(prisma, checklists);
    workplaceSettings = new ChecklistWorkplaceSettingsService(prisma);
    controller = checklistHttp(checklists, {} as UploadService, access, workplaceSettings, sessions, undefined!);
  });
  afterAll(async () => { await prisma.$disconnect(); });
  beforeEach(async () => {
    const org = await prisma.organization.create({ data: { name: 'Observer create', slug: `observer-create-${randomUUID()}` } });
    const foreign = await prisma.organization.create({ data: { name: 'Foreign', slug: `foreign-${randomUUID()}` } });
    organizationId = org.id; foreignOrganizationId = foreign.id;
    observer = await user(organizationId, ['instructor']);
    otherObserver = await user(organizationId, ['instructor']);
    learner = await user(organizationId, ['learner']);
    outsider = await user(foreignOrganizationId, ['learner']);
    checklistId = (await prisma.checklist.create({ data: { organizationId, title: 'Published', status: 'published' } })).id;
    const foreignChecklist = await prisma.checklist.create({ data: { organizationId: foreignOrganizationId, title: 'Foreign', status: 'published' } });
    foreignInstanceId = (await prisma.checklistInstance.create({ data: { organizationId: foreignOrganizationId, checklistId: foreignChecklist.id, userId: outsider.id } })).id;
  });
  afterEach(async () => {
    const where = { organizationId: { in: [organizationId, foreignOrganizationId] } };
    await prisma.checklistIdempotencyKey.deleteMany({ where });
    await prisma.checklistSessionReminder.deleteMany({ where });
    await prisma.checklistSessionEvent.deleteMany({ where });
    await prisma.checklistSession.deleteMany({ where });
    await prisma.checklistInstance.deleteMany({ where });
    await prisma.checklist.deleteMany({ where });
    await prisma.managerGroup.deleteMany({ where });
    await prisma.groupMember.deleteMany({ where });
    await prisma.group.deleteMany({ where });
    await prisma.auditLog.deleteMany({ where });
    await prisma.membership.deleteMany({ where });
    await prisma.user.deleteMany({ where });
    await prisma.organization.deleteMany({ where: { id: { in: [organizationId, foreignOrganizationId] } } });
  });

  it('creates own bulk sessions, audits the actor, reads and starts the new session', async () => {
    const result = await controller.bulkCreateSessions({ checklistId, learnerIds: [learner.id], observerId: observer.id }, await request(observer, 'bulkCreateSessions'));
    expect(result.created).toBe(1);
    const sessionId = result.results[0].sessionId!;
    expect(await sessions.get(sessionId, organizationId, await access.sessionScope(observer), { isLearnerOnly: false, feedbackVisibility: 'live' })).toMatchObject({ observerId: observer.id });
    const started = await sessions.transition(sessionId, organizationId, 'start', 1, observer.id, await access.sessionScope(observer));
    expect(started.status).toBe('in_progress');
    expect(await prisma.checklistSessionEvent.findFirst({ where: { sessionId, eventType: 'created' } })).toMatchObject({ actorUserId: observer.id });
    expect(await prisma.auditLog.findFirst({ where: { organizationId, action: 'checklist_session.bulk_created' } })).toMatchObject({ actorId: observer.id });
    // PR 360: another instructor reads the whole organization, an unrelated employee does not.
    expect(await sessions.get(sessionId, organizationId, await access.sessionScope(otherObserver), { isLearnerOnly: false, feedbackVisibility: 'live' })).toMatchObject({ observerId: observer.id });
    const stranger = await user(organizationId, ['learner']);
    await expect(sessions.get(sessionId, organizationId, await access.sessionScope(stranger), { isLearnerOnly: true, feedbackVisibility: 'live' })).rejects.toBeInstanceOf(NotFoundException);
  });

  it.each(['createSession', 'bulkCreateSessions'] as const)('rejects a forged observer in %s with 404 and no side effects', async (handler) => {
    const assignment = await instance(learner.id);
    for (const forgedObserverId of [otherObserver.id, outsider.id, randomUUID()]) {
      const body = handler === 'createSession' ? { instanceId: assignment.id, observerId: forgedObserverId } : { checklistId, learnerIds: [learner.id], observerId: forgedObserverId };
      await expect(controller[handler](body, await request(observer, handler))).rejects.toBeInstanceOf(NotFoundException);
    }
    expect(await prisma.checklistSession.count({ where: { organizationId } })).toBe(0);
  });

  it('rejects foreign and nonexistent assignment IDs identically; audits single creation once on replay', async () => {
    const req = await request(observer, 'createSession');
    for (const instanceId of [foreignInstanceId, randomUUID()]) {
      await expect(controller.createSession({ instanceId, observerId: observer.id }, req)).rejects.toBeInstanceOf(NotFoundException);
    }
    const assignment = await instance(learner.id);
    const body = { instanceId: assignment.id, observerId: observer.id, idempotencyKey: randomUUID() };
    const created = await controller.createSession(body, req);
    expect((await controller.createSession(body, req)).id).toBe(created.id);
    expect(await prisma.auditLog.count({ where: { organizationId, action: 'checklist_session.created', targetId: created.id, actorId: observer.id } })).toBe(1);
  });

  it('rejects mixed own/foreign learner batches with 404 before creating any assignment', async () => {
    await expect(controller.bulkCreateSessions({ checklistId, learnerIds: [learner.id, outsider.id], observerId: observer.id }, await request(observer, 'bulkCreateSessions'))).rejects.toBeInstanceOf(NotFoundException);
    expect(await prisma.checklistInstance.count({ where: { organizationId } })).toBe(0);
    expect(await prisma.checklistSession.count({ where: { organizationId } })).toBe(0);
  });

  it('rejects foreign and nonexistent checklist IDs with 404 before any assignment', async () => {
    const foreignChecklistId = (await prisma.checklistInstance.findUniqueOrThrow({ where: { id: foreignInstanceId } })).checklistId;
    for (const id of [foreignChecklistId, randomUUID()]) {
      await expect(controller.bulkCreateSessions({ checklistId: id, learnerIds: [learner.id], observerId: observer.id }, await request(observer, 'bulkCreateSessions'))).rejects.toBeInstanceOf(NotFoundException);
    }
    expect(await prisma.checklistInstance.count({ where: { organizationId } })).toBe(0);
  });

  it('limits observer lookup to self, learner search to tenant, and excludes inactive/deleted users', async () => {
    await prisma.user.update({ where: { id: otherObserver.id }, data: { status: 'suspended' } });
    const req = await request(observer, 'listSessionParticipants');
    const observers = await controller.listSessionParticipants({ role: 'observer' }, req);
    expect(observers.items.map((row) => row.id)).toEqual([observer.id]);
    const learnerIds = (await controller.listSessionParticipants({ role: 'learner' }, req)).items.map((row) => row.id);
    expect(learnerIds).toContain(learner.id);
    expect(learnerIds).not.toContain(outsider.id);
    expect(learnerIds).not.toContain(otherObserver.id);
    await prisma.user.update({ where: { id: learner.id }, data: { deletedAt: new Date() } });
    await expect(controller.bulkCreateSessions({ checklistId, learnerIds: [learner.id], observerId: observer.id }, await request(observer, 'bulkCreateSessions'))).rejects.toBeInstanceOf(NotFoundException);
  });

  it('keeps manager+instructor team restrictions in both pickers and direct single creation', async () => {
    const manager = await user(organizationId, ['manager', 'instructor']);
    const group = await prisma.group.create({ data: { organizationId, name: 'Managed team', slug: `team-${randomUUID()}` } });
    await prisma.managerGroup.create({ data: { organizationId, groupId: group.id, managerId: manager.id } });
    await prisma.groupMember.create({ data: { organizationId, groupId: group.id, userId: learner.id } });
    const picked = await controller.listSessionParticipants({ role: 'learner' }, await request(manager, 'listSessionParticipants'));
    expect(picked.items.map((row) => row.id)).toEqual([learner.id]);
    const excluded = await instance(otherObserver.id);
    await expect(controller.createSession({ instanceId: excluded.id, observerId: manager.id }, await request(manager, 'createSession'))).rejects.toBeInstanceOf(NotFoundException);
    const included = await instance(learner.id);
    expect(await controller.createSession({ instanceId: included.id, observerId: manager.id }, await request(manager, 'createSession'))).toMatchObject({ observerId: manager.id });
  });

  it('PR 360: lets an instructor manage sessions of the organization but not pick another observer', async () => {
    for (const handler of ['updateSession', 'repeatSession', 'transitionCancel', 'deleteSession', 'exportSessions'] as const) {
      await expect(request(observer, handler)).resolves.toBeDefined();
    }
    const other = await instance(learner.id);
    await expect(controller.createSession({ instanceId: other.id, observerId: otherObserver.id }, await request(observer, 'createSession'))).rejects.toBeInstanceOf(NotFoundException);
  });

  it('PR 360: lets a mentor create sessions with any observer', async () => {
    const mentor = await user(organizationId, ['mentor']);
    for (const handler of ['createSession', 'bulkCreateSessions', 'listSessionParticipants'] as const) {
      await expect(request(mentor, handler)).resolves.toBeDefined();
    }
    const created = await instance(learner.id);
    expect(await controller.createSession({ instanceId: created.id, observerId: otherObserver.id }, await request(mentor, 'createSession'))).toMatchObject({ observerId: otherObserver.id });
  });

  it('does not grant creation or participant enumeration to learner', async () => {
    const denied = await user(organizationId, ['learner']);
    for (const handler of ['createSession', 'bulkCreateSessions', 'listSessionParticipants'] as const) {
      await expect(request(denied, handler)).rejects.toBeInstanceOf(ForbiddenException);
    }
  });

  it('PR 351: default observer lookup includes active instructors, managers and admins only', async () => {
    const admin = await user(organizationId, ['admin']);
    const manager = await user(organizationId, ['manager']);
    const mentor = await user(organizationId, ['mentor']);
    await prisma.user.update({ where: { id: otherObserver.id }, data: { status: 'suspended' } });
    const result = await controller.listSessionParticipants({ role: 'observer' }, await request(admin, 'listSessionParticipants'));
    expect(result.items.map((item) => item.id).sort()).toEqual([admin.id, manager.id, observer.id].sort());
    expect(result.items.map((item) => item.id)).not.toContain(mentor.id);
    for (const eligible of [manager, admin]) {
      const assigned = await instance(learner.id);
      expect(await controller.createSession({ instanceId: assigned.id, observerId: eligible.id }, await request(admin, 'createSession'))).toMatchObject({ observerId: eligible.id });
    }
    expect(await prisma.checklistWorkplaceSettings.count({ where: { organizationId } })).toBe(0);
  });

  it.each(['any_user', 'selected_roles', 'selected_users'] as const)('PR 351: %s filters lookup and authorizes creation from the same selection', async (mode) => {
    const admin = await user(organizationId, ['admin']);
    const manager = await user(organizationId, ['manager']);
    const mentor = await user(organizationId, ['mentor']);
    const employee = await user(organizationId, ['learner']);
    const noRole = await user(organizationId, []);
    const blocked = await user(organizationId, ['instructor']);
    const deleted = await user(organizationId, ['instructor']);
    await prisma.user.update({ where: { id: blocked.id }, data: { status: 'suspended' } });
    await prisma.user.update({ where: { id: deleted.id }, data: { deletedAt: new Date() } });
    await controller.updateWorkplaceSettings({ observerEligibility: mode, observerRoles: ['mentor'], observerUserIds: [employee.id] }, await request(admin, 'updateWorkplaceSettings'));
    const all = [admin, manager, mentor, employee, noRole, observer, otherObserver, learner];
    const eligible = mode === 'any_user' ? all : mode === 'selected_roles' ? [mentor] : [employee];
    const lookup = await controller.listSessionParticipants({ role: 'observer', pageSize: 100 }, await request(admin, 'listSessionParticipants'));
    expect(lookup.items.map((item) => item.id).sort()).toEqual(eligible.map((item) => item.id).sort());
    for (const candidate of [...all, blocked, deleted, outsider]) {
      const assigned = await instance(learner.id);
      const action = controller.createSession({ instanceId: assigned.id, observerId: candidate.id }, await request(admin, 'createSession'));
      if (candidate.id !== learner.id && eligible.some((item) => item.id === candidate.id)) await expect(action).resolves.toMatchObject({ observerId: candidate.id });
      else {
        await expect(action).rejects.toBeInstanceOf(BadRequestException);
        expect(await prisma.checklistSession.count({ where: { instanceId: assigned.id } })).toBe(0);
      }
    }
    const searched = await controller.listSessionParticipants({ role: 'observer', search: employee.email, pageSize: 1 }, await request(admin, 'listSessionParticipants'));
    expect(searched.total).toBe(mode === 'selected_roles' ? 0 : 1);
    const page = await controller.listSessionParticipants({ role: 'observer', page: 2, pageSize: 1 }, await request(admin, 'listSessionParticipants'));
    expect(page.items).toHaveLength(eligible.length > 1 ? 1 : 0);
    await expect(request(employee, 'updateWorkplaceSettings')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it.each(['admin', 'manager', 'instructor', 'mentor'] as const)('PR 362: %s builds checklists, changes the settings and recalculates; the audit names the actor', async (role) => {
    const actor = await user(organizationId, [role]);
    const employee = await user(organizationId, ['learner']);
    const created = await controller.createChecklist({ organizationId, title: `By ${role}`, scoringMode: 'sum_points', passThreshold: 80, requiresReview: false }, await request(actor, 'createChecklist'));
    expect(await prisma.auditLog.findFirst({ where: { organizationId, action: 'checklist.created', targetId: created.id } })).toMatchObject({ actorId: actor.id });
    expect((await controller.listChecklists({}, await request(actor, 'listChecklists'))).some((row: { id: string }) => row.id === created.id)).toBe(true);

    await controller.updateWorkplaceSettings({ highPerformanceThreshold: 85 }, await request(actor, 'updateWorkplaceSettings'));
    const audit = await prisma.auditLog.findFirst({ where: { organizationId, action: 'checklist_workplace_settings.updated', actorId: actor.id } });
    expect(audit?.metadata).toMatchObject({ previous: { highPerformanceThreshold: 90 }, updated: { highPerformanceThreshold: 85 } });
    // The roster names are an access setting: only the admin gets them (PR 365).
    const view = await controller.getWorkplaceSettings(await request(actor, 'getWorkplaceSettings'));
    if (role === 'admin') expect(view).toHaveProperty('selectedObserverUsers');
    else expect(view).not.toHaveProperty('selectedObserverUsers');

    // A manager recalculates inside the team only; the other three roles see the whole organization.
    const target = await sessions.create(organizationId, { instanceId: (await instance(employee.id)).id, observerId: observer.id }, observer.id);
    const recalculation = controller.recalculateScore(target.id, { reason: 'Scale corrected', idempotencyKey: randomUUID() }, await request(actor, 'recalculateScore'));
    if (role === 'manager') await expect(recalculation).rejects.toBeInstanceOf(NotFoundException);
    else {
      await expect(recalculation).resolves.toMatchObject({ reason: 'Scale corrected', actorUserId: actor.id });
      expect(await prisma.auditLog.findFirst({ where: { organizationId, action: 'checklist_score_revision.created', actorId: actor.id } })).toMatchObject({ targetType: 'checklist_instance' });
    }
    const foreign = await prisma.checklistSession.create({ data: { organizationId: foreignOrganizationId, instanceId: foreignInstanceId, observerId: outsider.id } });
    await expect(controller.recalculateScore(foreign.id, { reason: 'Other tenant', idempotencyKey: randomUUID() }, await request(actor, 'recalculateScore'))).rejects.toBeInstanceOf(NotFoundException);
  });

  it('PR 362в: a sheet without "edit by all" is editable only by its creator and admins; the flag can be changed by them alone', async () => {
    const creator = await user(organizationId, ['instructor']);
    const colleague = await user(organizationId, ['mentor']);
    const admin = await user(organizationId, ['admin']);
    const body = { organizationId, title: 'Mine', scoringMode: 'sum_points', passThreshold: 80, requiresReview: false } as const;
    const created = await controller.createChecklist(body, await request(creator, 'createChecklist'));
    expect(created.allowEditByAll).toBe(false);
    const item = await controller.createItem(created.id, { text: 'Step' }, await request(creator, 'createItem'));
    const group = await controller.createItemGroup(created.id, { title: 'Group' }, await request(creator, 'createItemGroup'));

    const asColleague = async (handler: 'updateChecklist' | 'deleteChecklist' | 'createItem' | 'updateItem' | 'deleteItem' | 'createItemGroup' | 'updateItemGroup' | 'copyItemGroup' | 'removeCover') => request(colleague, handler);
    await expect(controller.updateChecklist(created.id, { title: 'Hijacked' }, await asColleague('updateChecklist'))).rejects.toBeInstanceOf(ForbiddenException);
    await expect(controller.deleteChecklist(created.id, await asColleague('deleteChecklist'))).rejects.toBeInstanceOf(ForbiddenException);
    await expect(controller.removeCover(created.id, await asColleague('removeCover'))).rejects.toBeInstanceOf(ForbiddenException);
    await expect(controller.createItem(created.id, { text: 'Extra' }, await asColleague('createItem'))).rejects.toBeInstanceOf(ForbiddenException);
    await expect(controller.updateItem(item.id, { text: 'Changed' }, await asColleague('updateItem'))).rejects.toBeInstanceOf(ForbiddenException);
    await expect(controller.deleteItem(item.id, await asColleague('deleteItem'))).rejects.toBeInstanceOf(ForbiddenException);
    await expect(controller.createItemGroup(created.id, { title: 'Other' }, await asColleague('createItemGroup'))).rejects.toBeInstanceOf(ForbiddenException);
    await expect(controller.updateItemGroup(group.id, { title: 'Renamed' }, await asColleague('updateItemGroup'))).rejects.toBeInstanceOf(ForbiddenException);
    await expect(controller.copyItemGroup(group.id, await asColleague('copyItemGroup'))).rejects.toBeInstanceOf(ForbiddenException);
    expect(await prisma.checklist.findUniqueOrThrow({ where: { id: created.id } })).toMatchObject({ title: 'Mine', deletedAt: null });
    expect(await prisma.checklistItem.count({ where: { checklistId: created.id, deletedAt: null } })).toBe(1);

    // The colleague may still read and copy the sheet; the admin edits it.
    expect((await controller.copyChecklist(created.id, await request(colleague, 'copyChecklist'))).createdBy).toBe(colleague.id);
    await controller.updateChecklist(created.id, { title: 'Admin edit' }, await request(admin, 'updateChecklist'));

    // Only the creator or an admin switches the flag; afterwards the colleague edits.
    await expect(controller.updateChecklist(created.id, { allowEditByAll: true }, await asColleague('updateChecklist'))).rejects.toBeInstanceOf(ForbiddenException);
    await controller.updateChecklist(created.id, { allowEditByAll: true }, await request(creator, 'updateChecklist'));
    await controller.updateChecklist(created.id, { title: 'Colleague edit' }, await asColleague('updateChecklist'));
    expect(await prisma.checklist.findUniqueOrThrow({ where: { id: created.id } })).toMatchObject({ title: 'Colleague edit', allowEditByAll: true });
    // Another colleague still cannot hand the flag back to "creator only".
    await expect(controller.updateChecklist(created.id, { allowEditByAll: false }, await asColleague('updateChecklist'))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it.each(['admin', 'manager', 'instructor', 'mentor'] as const)('PR 363: %s reads the employee analytics and exports them within the own scope; an employee gets 403', async (role) => {
    const actor = await user(organizationId, [role]);
    const query = { from: '2026-01-01T00:00:00.000Z', to: '2027-01-01T00:00:00.000Z' };
    const analytics = await controller.getManagerAnalytics(query, await request(actor, 'getManagerAnalytics'));
    // A manager without a team sees nobody; the other three see the whole organization and never another tenant.
    const orgUsers = await prisma.user.count({ where: { organizationId, deletedAt: null } });
    expect(analytics.summary.totalEmployees).toBe(role === 'manager' ? 0 : orgUsers);
    const exported = await controller.exportManagerAnalytics({ ...query, format: 'csv' }, await request(actor, 'exportManagerAnalytics'));
    expect(exported.rowCount).toBe(role === 'manager' ? 0 : orgUsers);
    expect(await prisma.auditLog.findFirst({ where: { organizationId, action: 'checklist_report.exported', actorId: actor.id } })).toMatchObject({ actorId: actor.id });
    for (const handler of ['getManagerAnalytics', 'exportManagerAnalytics'] as const) {
      await expect(request(learner, handler)).rejects.toBeInstanceOf(ForbiddenException);
    }
  });

  it.each(['manager', 'instructor', 'mentor'] as const)('PR 365: %s changes other settings but not who may be an observer; the admin does', async (role) => {
    const actor = await user(organizationId, [role]);
    const admin = await user(organizationId, ['admin']);
    const peer = await user(organizationId, ['instructor']);
    const asActor = async () => request(actor, 'updateWorkplaceSettings');
    await controller.updateWorkplaceSettings({ highPerformanceThreshold: 70 }, await asActor());
    const stored = await prisma.checklistWorkplaceSettings.findUniqueOrThrow({ where: { organizationId } });
    for (const change of [
      { observerEligibility: 'any_user' as const },
      { observerRoles: ['mentor' as const] },
      { observerUserIds: [peer.id] },
    ]) {
      await expect(controller.updateWorkplaceSettings(change, await asActor())).rejects.toBeInstanceOf(ForbiddenException);
    }
    expect(await prisma.checklistWorkplaceSettings.findUniqueOrThrow({ where: { organizationId } })).toMatchObject({ observerEligibility: stored.observerEligibility, observerRoles: stored.observerRoles, highPerformanceThreshold: 70 });
    // A whole-form save that repeats the stored access values is not a change.
    await controller.updateWorkplaceSettings({ highPerformanceThreshold: 75, observerEligibility: stored.observerEligibility, observerRoles: stored.observerRoles, observerUserIds: stored.observerUserIds }, await asActor());
    expect(await prisma.checklistWorkplaceSettings.findUniqueOrThrow({ where: { organizationId } })).toMatchObject({ highPerformanceThreshold: 75 });
    // The roster names are an admin-only part of the settings view.
    expect(await controller.getWorkplaceSettings(await request(actor, 'getWorkplaceSettings'))).not.toHaveProperty('selectedObserverUsers');
    expect(await controller.getWorkplaceSettings(await request(admin, 'getWorkplaceSettings'))).toHaveProperty('selectedObserverUsers');

    await controller.updateWorkplaceSettings({ observerEligibility: 'selected_users', observerUserIds: [peer.id] }, await request(admin, 'updateWorkplaceSettings'));
    expect(await prisma.checklistWorkplaceSettings.findUniqueOrThrow({ where: { organizationId } })).toMatchObject({ observerEligibility: 'selected_users', observerUserIds: [peer.id] });
    expect(await prisma.auditLog.count({ where: { organizationId, action: 'checklist_workplace_settings.updated', actorId: admin.id } })).toBe(1);
  });

  it.each(['manager', 'instructor', 'mentor'] as const)('PR 366: %s builds only "assigned" checklists; the free-access mode is the admin\'s', async (role) => {
    const actor = await user(organizationId, [role]);
    const admin = await user(organizationId, ['admin']);
    const body = { organizationId, title: 'Sheet', scoringMode: 'sum_points', passThreshold: 80, requiresReview: false } as const;
    await expect(controller.createChecklist({ ...body, accessMode: 'free' }, await request(actor, 'createChecklist'))).rejects.toBeInstanceOf(ForbiddenException);
    expect(await prisma.checklist.count({ where: { organizationId, title: 'Sheet' } })).toBe(0);
    const own = await controller.createChecklist({ ...body, accessMode: 'assigned' }, await request(actor, 'createChecklist'));
    expect(own.accessMode).toBe('assigned');
    await controller.updateChecklist(own.id, { allowEditByAll: true }, await request(actor, 'updateChecklist'));

    // Other fields and resending the stored mode are fine; switching the mode either way is not.
    await controller.updateChecklist(own.id, { title: 'Renamed', accessMode: 'assigned' }, await request(actor, 'updateChecklist'));
    await expect(controller.updateChecklist(own.id, { accessMode: 'free' }, await request(actor, 'updateChecklist'))).rejects.toBeInstanceOf(ForbiddenException);
    expect((await prisma.checklist.findUniqueOrThrow({ where: { id: own.id } })).accessMode).toBe('assigned');

    const free = await controller.createChecklist({ ...body, accessMode: 'free' }, await request(admin, 'createChecklist'));
    expect(free.accessMode).toBe('free');
    await controller.updateChecklist(free.id, { allowEditByAll: true }, await request(admin, 'updateChecklist'));
    await expect(controller.updateChecklist(free.id, { accessMode: 'assigned' }, await request(actor, 'updateChecklist'))).rejects.toBeInstanceOf(ForbiddenException);
    await controller.updateChecklist(free.id, { title: 'Still free', accessMode: 'free' }, await request(actor, 'updateChecklist'));
    // A copy made by this role is never free; the admin's copy keeps the mode.
    expect((await controller.copyChecklist(free.id, await request(actor, 'copyChecklist'))).accessMode).toBe('assigned');
    expect((await controller.copyChecklist(free.id, await request(admin, 'copyChecklist'))).accessMode).toBe('free');
    await controller.updateChecklist(own.id, { accessMode: 'free' }, await request(admin, 'updateChecklist'));
    expect((await prisma.checklist.findUniqueOrThrow({ where: { id: own.id } })).accessMode).toBe('free');
  });

  it('PR 366: an employee starts and sees the own free result; analytics of free checklists stay inside the role scope', async () => {
    const admin = await user(organizationId, ['admin']);
    const free = await prisma.checklist.create({ data: { organizationId, title: 'Free', status: 'published', accessMode: 'free' } });
    const other = await user(organizationId, ['learner']);
    const own = await controller.startFreeChecklist(free.id, await request(learner, 'startFreeChecklist'));
    await prisma.checklistInstance.update({ where: { id: own.id }, data: { status: 'completed', passed: true, percentage: 90, completedAt: new Date() } });
    await controller.startFreeChecklist(free.id, await request(other, 'startFreeChecklist'));
    const foreignFree = await prisma.checklist.create({ data: { organizationId: foreignOrganizationId, title: 'Foreign free', status: 'published', accessMode: 'free' } });
    await prisma.checklistInstance.create({ data: { organizationId: foreignOrganizationId, checklistId: foreignFree.id, userId: outsider.id } });

    // Row 20: a result is the employee's own; another employee gets 403, the reviewers read it in their scope.
    expect(await controller.getInstance(own.id, await request(learner, 'getInstance'))).toMatchObject({ id: own.id, status: 'completed' });
    await expect(controller.getInstance(own.id, await request(other, 'getInstance'))).rejects.toBeInstanceOf(ForbiddenException);
    expect(await controller.getInstance(own.id, await request(admin, 'getInstance'))).toMatchObject({ id: own.id });

    // Row 19: the whole organization for admin, instructor and mentor; never another tenant; none for an employee.
    for (const role of ['admin', 'instructor', 'mentor'] as const) {
      const actor = await user(organizationId, [role]);
      expect(await controller.getAnalytics({ checklistId: free.id }, await request(actor, 'getAnalytics'))).toMatchObject({ assignmentsTotal: 2, counts: { completed: 1, assigned: 1 } });
      expect(await controller.getAnalytics({ checklistId: foreignFree.id }, await request(actor, 'getAnalytics'))).toMatchObject({ assignmentsTotal: 0 });
    }
    const manager = await user(organizationId, ['manager']);
    expect(await controller.getAnalytics({ checklistId: free.id }, await request(manager, 'getAnalytics'))).toMatchObject({ assignmentsTotal: 0 });
    await expect(request(learner, 'getAnalytics')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('PR 367: only an admin deletes a finished result; it leaves every report and an admin restores it', async () => {
    const admin = await user(organizationId, ['admin']);
    const peers = await Promise.all((['manager', 'instructor', 'mentor'] as const).map((role) => user(organizationId, [role])));
    const finished = await prisma.checklistInstance.create({ data: { organizationId, checklistId, userId: learner.id, status: 'completed', passed: true, percentage: 90, completedAt: new Date() } });
    const session = await prisma.checklistSession.create({ data: { organizationId, instanceId: finished.id, observerId: observer.id, status: 'completed', scheduledAt: new Date() } });
    const query = { from: '2026-01-01T00:00:00.000Z', to: '2030-12-31T00:00:00.000Z' };
    const analytics = async () => (await controller.getAnalytics({ checklistId }, await request(admin, 'getAnalytics'))).assignmentsTotal;
    const managerView = async () => (await controller.getManagerAnalytics(query, await request(admin, 'getManagerAnalytics'))).summary.totalSessions;
    const open = await instance(learner.id);
    expect([await analytics(), await managerView()]).toEqual([2, 1]);

    for (const actor of [...peers, learner]) {
      await expect(request(actor, 'deleteResult')).rejects.toBeInstanceOf(ForbiddenException);
      await expect(request(actor, 'restoreResult')).rejects.toBeInstanceOf(ForbiddenException);
      await expect(request(actor, 'listDeletedResults')).rejects.toBeInstanceOf(ForbiddenException);
    }
    await expect(controller.deleteResult(finished.id, { reason: '  ' }, await request(admin, 'deleteResult'))).rejects.toThrow();
    // Another tenant's admin and an unfinished result are refused; nothing changes.
    const foreignAdmin = await user(foreignOrganizationId, ['admin']);
    await expect(controller.deleteResult(finished.id, { reason: 'Other tenant' }, await request(foreignAdmin, 'deleteResult'))).rejects.toBeInstanceOf(NotFoundException);
    await expect(controller.deleteResult(open.id, { reason: 'Not finished' }, await request(admin, 'deleteResult'))).rejects.toBeInstanceOf(ConflictException);
    expect(await prisma.checklistInstance.count({ where: { organizationId, deletedAt: { not: null } } })).toBe(0);

    const deleted = await controller.deleteResult(finished.id, { reason: 'Entered by mistake' }, await request(admin, 'deleteResult'));
    expect(deleted.restorableUntil).toBeTruthy();
    expect([await analytics(), await managerView()]).toEqual([1, 0]);
    await expect(controller.getInstance(finished.id, await request(admin, 'getInstance'))).rejects.toBeInstanceOf(NotFoundException);
    await expect(controller.getSession(session.id, await request(admin, 'getSession'))).rejects.toBeInstanceOf(NotFoundException);
    expect((await controller.listMyInstances(await request(learner, 'listMyInstances'))).map((row) => row.id)).not.toContain(finished.id);
    await expect(controller.deleteResult(finished.id, { reason: 'Twice' }, await request(admin, 'deleteResult'))).rejects.toBeInstanceOf(NotFoundException);
    expect(await prisma.auditLog.findFirst({ where: { organizationId, action: 'checklist_result.deleted', actorId: admin.id } })).toMatchObject({ targetId: finished.id, metadata: { reason: 'Entered by mistake' } });
    // The foreign admin does not see it in the deleted list either.
    expect((await controller.listDeletedResults(await request(admin, 'listDeletedResults'))).items.map((row) => row.id)).toEqual([finished.id]);
    expect((await controller.listDeletedResults(await request(foreignAdmin, 'listDeletedResults'))).items).toEqual([]);
    await expect(controller.restoreResult(finished.id, await request(foreignAdmin, 'restoreResult'))).rejects.toBeInstanceOf(NotFoundException);

    await controller.restoreResult(finished.id, await request(admin, 'restoreResult'));
    expect([await analytics(), await managerView()]).toEqual([2, 1]);
    expect(await controller.getSession(session.id, await request(admin, 'getSession'))).toMatchObject({ id: session.id });
    expect(await prisma.checklistInstance.findUniqueOrThrow({ where: { id: finished.id } })).toMatchObject({ deletedAt: null, resultDeleteReason: null, resultDeletedBy: null });
    expect(await prisma.auditLog.count({ where: { organizationId, action: 'checklist_result.restored', actorId: admin.id } })).toBe(1);

    // A session cancelled the ordinary way is not an administrator's deletion and can never be restored; the window is enforced.
    const cancelled = await prisma.checklistInstance.create({ data: { organizationId, checklistId, userId: learner.id, deletedAt: new Date() } });
    await expect(controller.restoreResult(cancelled.id, await request(admin, 'restoreResult'))).rejects.toBeInstanceOf(NotFoundException);
    await controller.deleteResult(finished.id, { reason: 'Again' }, await request(admin, 'deleteResult'));
    await prisma.checklistInstance.update({ where: { id: finished.id }, data: { deletedAt: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000) } });
    await expect(controller.restoreResult(finished.id, await request(admin, 'restoreResult'))).rejects.toBeInstanceOf(ConflictException);
  });

  it('PR 367: only an admin manages organization templates; builders start a draft from one', async () => {
    const admin = await user(organizationId, ['admin']);
    const builders = await Promise.all((['manager', 'instructor', 'mentor'] as const).map((role) => user(organizationId, [role])));
    const source = await controller.createChecklist({ organizationId, title: 'Source', scoringMode: 'sum_points', passThreshold: 70, requiresReview: true }, await request(admin, 'createChecklist'));
    const group = await controller.createItemGroup(source.id, { title: 'Opening' }, await request(admin, 'createItemGroup'));
    await controller.createItem(source.id, { text: 'Greets', points: 10, groupId: group.id }, await request(admin, 'createItem'));
    await controller.createItem(source.id, { text: 'Thanks', points: 5 }, await request(admin, 'createItem'));

    for (const actor of [...builders, learner]) {
      await expect(request(actor, 'createOrgTemplate')).rejects.toBeInstanceOf(ForbiddenException);
      await expect(request(actor, 'updateOrgTemplate')).rejects.toBeInstanceOf(ForbiddenException);
      await expect(request(actor, 'deleteOrgTemplate')).rejects.toBeInstanceOf(ForbiddenException);
    }
    await expect(request(learner, 'listOrgTemplates')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(request(learner, 'createChecklistFromOrgTemplate')).rejects.toBeInstanceOf(ForbiddenException);
    const foreignAdmin = await user(foreignOrganizationId, ['admin']);
    await expect(controller.createOrgTemplate({ sourceChecklistId: source.id }, await request(foreignAdmin, 'createOrgTemplate'))).rejects.toBeInstanceOf(NotFoundException);

    const template = await controller.createOrgTemplate({ sourceChecklistId: source.id, title: 'Standard opening' }, await request(admin, 'createOrgTemplate'));
    expect(template).toMatchObject({ title: 'Standard opening', groupCount: 1, itemCount: 2 });
    // The template is a frozen copy: editing or deleting the source changes nothing.
    await controller.createItem(source.id, { text: 'Later criterion', points: 1 }, await request(admin, 'createItem'));
    await controller.deleteChecklist(source.id, await request(admin, 'deleteChecklist'));

    for (const actor of builders) {
      expect((await controller.listOrgTemplates(await request(actor, 'listOrgTemplates'))).items.map((row) => row.id)).toEqual([template.id]);
      const draft = await controller.createChecklistFromOrgTemplate({ templateId: template.id }, await request(actor, 'createChecklistFromOrgTemplate'));
      expect(draft).toMatchObject({ title: 'Standard opening', status: 'draft', scoringMode: 'sum_points', passThreshold: 70, requiresReview: true, createdBy: actor.id });
      expect(draft.items.map((item) => item.text)).toEqual(['Greets', 'Thanks']);
      expect(draft.itemGroups.map((row) => row.title)).toEqual(['Opening']);
      expect(draft.items[0]!.groupId).toBe(draft.itemGroups[0]!.id);
    }
    expect((await controller.listOrgTemplates(await request(foreignAdmin, 'listOrgTemplates'))).items).toEqual([]);
    await expect(controller.createChecklistFromOrgTemplate({ templateId: template.id }, await request(foreignAdmin, 'createChecklistFromOrgTemplate'))).rejects.toBeInstanceOf(NotFoundException);

    expect(await controller.updateOrgTemplate(template.id, { title: 'Renamed' }, await request(admin, 'updateOrgTemplate'))).toMatchObject({ title: 'Renamed' });
    await expect(controller.updateOrgTemplate(template.id, { title: 'Hijack' }, await request(foreignAdmin, 'updateOrgTemplate'))).rejects.toBeInstanceOf(NotFoundException);
    await controller.deleteOrgTemplate(template.id, await request(admin, 'deleteOrgTemplate'));
    expect((await controller.listOrgTemplates(await request(builders[0]!, 'listOrgTemplates'))).items).toEqual([]);
    await expect(controller.createChecklistFromOrgTemplate({ templateId: template.id }, await request(builders[0]!, 'createChecklistFromOrgTemplate'))).rejects.toBeInstanceOf(NotFoundException);
    expect(await prisma.auditLog.count({ where: { organizationId, action: { in: ['checklist_template.created', 'checklist_template.updated', 'checklist_template.deleted'] }, actorId: admin.id } })).toBe(3);
  });

  it('PR 362: an employee cannot build, change the settings or recalculate', async () => {
    for (const handler of ['createChecklist', 'updateWorkplaceSettings', 'recalculateScore'] as const) {
      await expect(request(learner, handler)).rejects.toBeInstanceOf(ForbiddenException);
    }
  });

  it('PR 351: invalid explicit users never change settings or write an audit', async () => {
    const admin = await user(organizationId, ['admin']);
    const blocked = await user(organizationId, ['instructor']);
    await prisma.user.update({ where: { id: blocked.id }, data: { status: 'suspended' } });
    for (const id of [outsider.id, blocked.id, randomUUID()]) {
      await expect(controller.updateWorkplaceSettings({ observerEligibility: 'selected_users', observerUserIds: [id] }, await request(admin, 'updateWorkplaceSettings'))).rejects.toBeInstanceOf(BadRequestException);
    }
    expect(await prisma.checklistWorkplaceSettings.count({ where: { organizationId } })).toBe(0);
    expect(await prisma.auditLog.count({ where: { organizationId, action: 'checklist_workplace_settings.updated' } })).toBe(0);
  });

  it('PR 351: changing eligibility preserves existing conduct and time-only edits, but guards future assignment', async () => {
    const admin = await user(organizationId, ['admin']);
    const manager = await user(organizationId, ['manager']);
    const first = await sessions.create(organizationId, { instanceId: (await instance(learner.id)).id, observerId: observer.id }, admin.id);
    const second = await sessions.create(organizationId, { instanceId: (await instance(learner.id)).id, observerId: observer.id }, admin.id);
    await controller.updateWorkplaceSettings({ observerEligibility: 'selected_roles', observerRoles: ['manager'] }, await request(admin, 'updateWorkplaceSettings'));
    expect(await controller.getSession(first.id, await request(observer, 'getSession'))).toMatchObject({ observerId: observer.id });
    expect(await controller.transitionStart(first.id, { version: 1 }, await request(observer, 'transitionStart'))).toMatchObject({ status: 'in_progress' });
    expect(await controller.updateSession(second.id, { version: 1, scheduledAt: '2027-01-01T10:00:00Z' }, await request(admin, 'updateSession'))).toMatchObject({ observerId: observer.id, version: 2 });
    await expect(controller.updateSession(second.id, { version: 2, observerId: otherObserver.id }, await request(admin, 'updateSession'))).rejects.toBeInstanceOf(BadRequestException);
    expect(await controller.updateSession(second.id, { version: 2, observerId: manager.id }, await request(admin, 'updateSession'))).toMatchObject({ observerId: manager.id, version: 3 });
    expect(await controller.transitionStart(second.id, { version: 3 }, await request(manager, 'transitionStart'))).toMatchObject({ status: 'in_progress' });
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { organizationId, action: 'checklist_workplace_settings.updated' } });
    expect(audit.metadata).toMatchObject({ previous: { observerEligibility: 'selected_roles', observerRoles: ['instructor', 'manager', 'admin'] }, updated: { observerRoles: ['manager'] } });
  });

  it('PR 351: explicit-list names are admin-only and empty selections deny all new observers', async () => {
    const admin = await user(organizationId, ['admin']);
    await controller.updateWorkplaceSettings({ observerEligibility: 'selected_users', observerUserIds: [observer.id] }, await request(admin, 'updateWorkplaceSettings'));
    expect(await controller.getWorkplaceSettings(await request(admin, 'getWorkplaceSettings'))).toMatchObject({ selectedObserverUsers: [{ id: observer.id, email: observer.email }] });
    expect(await controller.getWorkplaceSettings(await request(learner, 'getWorkplaceSettings'))).not.toHaveProperty('selectedObserverUsers');
    await controller.updateWorkplaceSettings({ observerUserIds: [] }, await request(admin, 'updateWorkplaceSettings'));
    expect((await controller.listSessionParticipants({ role: 'observer' }, await request(admin, 'listSessionParticipants'))).total).toBe(0);
    await controller.updateWorkplaceSettings({ observerEligibility: 'selected_roles', observerRoles: [] }, await request(admin, 'updateWorkplaceSettings'));
    expect((await controller.listSessionParticipants({ role: 'observer' }, await request(admin, 'listSessionParticipants'))).total).toBe(0);
  });

  async function managedSession(status: 'scheduled' | 'in_progress' | 'paused' = 'scheduled', own = false) {
    const actor = await user(organizationId, ['manager', 'instructor']);
    const group = await prisma.group.create({ data: { organizationId, name: 'Conduct audit team', slug: `audit-${randomUUID()}` } });
    await prisma.managerGroup.create({ data: { organizationId, groupId: group.id, managerId: actor.id } });
    await prisma.groupMember.create({ data: { organizationId, groupId: group.id, userId: learner.id } });
    const assigned = await instance(learner.id);
    const session = await sessions.create(organizationId, { instanceId: assigned.id, observerId: own ? actor.id : observer.id, locationCapturePolicy: 'required' }, observer.id);
    await prisma.checklistSession.update({ where: { id: session.id }, data: { status, contextFieldsSnapshot: [], contextValues: {} } });
    return { actor, session };
  }

  const conductActions = [
    ['start', 'transitionStart', 'scheduled'], ['pause', 'transitionPause', 'in_progress'],
    ['resume', 'transitionResume', 'paused'], ['complete', 'transitionComplete', 'in_progress'],
    ['feedback', 'submitFeedback', 'in_progress'], ['context', 'submitContext', 'in_progress'],
    ['location', 'captureLocation', 'in_progress'],
  ] as const;

  it.each(conductActions)('PR 349: team read access never grants another observer’s %s action', async (action, handler, status) => {
    const { actor, session } = await managedSession(status);
    expect(await sessions.get(session.id, organizationId, await access.sessionScope(actor), { isLearnerOnly: false, feedbackVisibility: 'live' })).toMatchObject({ id: session.id });
    const req = await request(actor, handler);
    const eventsBefore = await prisma.checklistSessionEvent.count({ where: { organizationId, sessionId: session.id } });
    const operation = action === 'location'
      ? controller.captureLocation(session.id, 'start', { status: 'denied', overrideReason: 'This caller is not an admin' }, req)
      : action === 'feedback' ? controller.submitFeedback(session.id, { version: 1, strengths: 'Not my evaluation' }, req)
      : action === 'context' ? controller.submitContext(session.id, { version: 1, values: {} }, req)
      : controller[handler as 'transitionStart' | 'transitionPause' | 'transitionResume' | 'transitionComplete'](session.id, { version: 1 }, req);
    await expect(operation).rejects.toBeInstanceOf(NotFoundException);
    expect(await prisma.checklistSession.findUniqueOrThrow({ where: { id: session.id } })).toMatchObject({ status, version: 1, strengths: null });
    expect(await prisma.checklistSessionEvent.count({ where: { organizationId, sessionId: session.id } })).toBe(eventsBefore);
    expect(await prisma.checklistLocationCapture.count({ where: { organizationId, sessionId: session.id } })).toBe(0);
  });

  it('PR 349: own conduct and manager cancellation remain allowed; admin cannot conduct for another observer', async () => {
    const own = await managedSession('scheduled', true);
    expect(await controller.transitionStart(own.session.id, { version: 1 }, await request(own.actor, 'transitionStart'))).toMatchObject({ status: 'in_progress' });
    const team = await managedSession();
    expect(await controller.transitionCancel(team.session.id, { version: 1 }, await request(team.actor, 'transitionCancel'))).toMatchObject({ status: 'cancelled' });
    const other = await managedSession();
    const admin = await user(organizationId, ['admin']);
    await expect(controller.transitionStart(other.session.id, { version: 1 }, await request(admin, 'transitionStart'))).rejects.toBeInstanceOf(NotFoundException);
  });

  it('PR 349: a cached transition cannot bypass current observer scope', async () => {
    const { actor, session } = await managedSession();
    const key = randomUUID();
    await controller.transitionStart(session.id, { version: 1, idempotencyKey: key }, await request(observer, 'transitionStart'));
    await expect(controller.transitionStart(session.id, { version: 1, idempotencyKey: key }, await request(actor, 'transitionStart'))).rejects.toBeInstanceOf(NotFoundException);
    expect(await controller.transitionStart(session.id, { version: 1, idempotencyKey: key }, await request(observer, 'transitionStart'))).toMatchObject({ id: session.id, version: 2 });
    expect(await prisma.checklistSessionEvent.count({ where: { organizationId, sessionId: session.id, eventType: 'started' } })).toBe(1);
  });
  it('stage 27.18: a required place and a required site photo stop the completion until they exist', async () => {
    const { actor, session } = await managedSession('in_progress', true);
    const complete = async () => controller.transitionComplete(session.id, { version: 1 }, await request(actor, 'transitionComplete'));
    await expect(complete()).rejects.toBeInstanceOf(UnprocessableEntityException);
    // a refused attempt does not block a later one
    await controller.captureLocation(session.id, 'end', { status: 'denied' }, await request(actor, 'captureLocation'));
    await expect(complete()).rejects.toBeInstanceOf(UnprocessableEntityException);
    await controller.captureLocation(session.id, 'end', { status: 'captured', latitude: 43.2, longitude: 76.9, accuracyMeters: 10 }, await request(actor, 'captureLocation'));
    expect(await prisma.checklistLocationCapture.count({ where: { sessionId: session.id, capturePoint: 'end' } })).toBe(1);
    expect(await complete()).toMatchObject({ status: 'completed' });

    await prisma.checklistWorkplaceSettings.upsert({ where: { organizationId }, create: { organizationId, requireSitePhoto: true }, update: { requireSitePhoto: true } });
    try {
      const second = await managedSession('in_progress', true);
      await prisma.checklistLocationCapture.create({ data: { organizationId, sessionId: second.session.id, capturePoint: 'end', status: 'captured', latitude: 1, longitude: 1 } });
      const completeSecond = async () => controller.transitionComplete(second.session.id, { version: 1 }, await request(second.actor, 'transitionComplete'));
      await expect(completeSecond()).rejects.toBeInstanceOf(UnprocessableEntityException);
      const row = await prisma.checklistSession.findUniqueOrThrow({ where: { id: second.session.id }, select: { instanceId: true } });
      const item = await prisma.checklistItem.create({ data: { organizationId, checklistId, order: 90, text: 'Site photo criterion', points: 1, allowSkip: true, isRequired: false } });
      await prisma.checklistItemResult.upsert({
        where: { instanceId_itemId: { instanceId: row.instanceId, itemId: item.id } },
        create: { organizationId, instanceId: row.instanceId, itemId: item.id, photoObjectKey: 'k', photoFileName: 'p.jpg', photoMimeType: 'image/jpeg' },
        update: { photoObjectKey: 'k', photoFileName: 'p.jpg', photoMimeType: 'image/jpeg' },
      });
      expect(await completeSecond()).toMatchObject({ status: 'completed' });
    } finally {
      await prisma.checklistItem.deleteMany({ where: { checklistId, text: 'Site photo criterion' } });
      await prisma.checklistWorkplaceSettings.update({ where: { organizationId }, data: { requireSitePhoto: false } });
    }
  });

  it.each(['admin', 'manager', 'instructor', 'mentor', 'learner'] as const)(
    'PR 352: %s conducts only assigned sessions; tenant and object boundaries hold', async (role) => {
      const actor = await user(organizationId, [role]);
      await workplaceSettings.updateSettings(organizationId, { observerEligibility: 'any_user' }, actor.id);
      const own = await sessions.create(organizationId, { instanceId: (await instance(learner.id)).id, observerId: actor.id }, observer.id);
      const other = await sessions.create(organizationId, { instanceId: (await instance(learner.id)).id, observerId: otherObserver.id }, observer.id);
      const foreign = await prisma.checklistSession.create({ data: { organizationId: foreignOrganizationId, instanceId: foreignInstanceId, observerId: outsider.id } });
      const queue = await controller.listOwnSessions({ observerId: otherObserver.id }, await request(actor, 'listOwnSessions'));
      expect(queue.items).toEqual([]); // forged query cannot replace mandatory own scope
      expect((await controller.listOwnSessions({}, await request(actor, 'listOwnSessions'))).items.map((row) => row.id)).toEqual([own.id]);
      expect(await controller.getConductSession(own.id, await request(actor, 'getConductSession'))).toMatchObject({ observerId: actor.id });
      for (const deniedId of [other.id, foreign.id, randomUUID()]) {
        await expect(controller.getConductSession(deniedId, await request(actor, 'getConductSession'))).rejects.toBeInstanceOf(NotFoundException);
        for (const handler of ['transitionStart', 'transitionPause', 'transitionResume', 'transitionComplete'] as const) {
          await expect(controller[handler](deniedId, { version: 1 }, await request(actor, handler))).rejects.toBeInstanceOf(NotFoundException);
        }
        await expect(controller.submitFeedback(deniedId, { version: 1, strengths: 'Forged' }, await request(actor, 'submitFeedback'))).rejects.toBeInstanceOf(NotFoundException);
        await expect(controller.submitContext(deniedId, { version: 1, values: {} }, await request(actor, 'submitContext'))).rejects.toBeInstanceOf(NotFoundException);
        // PR 361: an admin reaches another observer's session but needs a reason; nobody else does.
        await expect(controller.captureLocation(deniedId, 'start', { status: 'denied' }, await request(actor, 'captureLocation')))
          .rejects.toBeInstanceOf(role === 'admin' && deniedId === other.id ? BadRequestException : NotFoundException);
      }
      // Service rejects an unsafe broad scope too, including cached transitions.
      await expect(sessions.transition(other.id, organizationId, 'start', 1, actor.id, {})).rejects.toBeInstanceOf(NotFoundException);
      if (role === 'manager') {
        await expect(controller.updateSession(own.id, { version: 1, scheduledAt: '2027-01-01T09:00:00Z' }, await request(actor, 'updateSession'))).rejects.toBeInstanceOf(NotFoundException);
        expect((await controller.exportSessions({ observerId: actor.id }, await request(actor, 'exportSessions'))).rowCount).toBe(0);
      }
      const key = randomUUID();
      let current = await controller.transitionStart(own.id, { version: 1, idempotencyKey: key }, await request(actor, 'transitionStart'));
      expect((await controller.transitionStart(own.id, { version: 1, idempotencyKey: key }, await request(actor, 'transitionStart'))).version).toBe(current.version);
      current = await controller.submitContext(own.id, { version: current.version, values: {} }, await request(actor, 'submitContext'));
      current = await controller.submitFeedback(own.id, { version: current.version, strengths: 'Observed result' }, await request(actor, 'submitFeedback'));
      current = await controller.transitionPause(own.id, { version: current.version }, await request(actor, 'transitionPause'));
      current = await controller.transitionResume(own.id, { version: current.version }, await request(actor, 'transitionResume'));
      current = await controller.transitionComplete(own.id, { version: current.version }, await request(actor, 'transitionComplete'));
      expect(current.status).toBe('completed');
      expect(await prisma.checklistSessionEvent.count({ where: { sessionId: own.id, eventType: 'started', actorUserId: actor.id } })).toBe(1);
      expect(await prisma.checklistSessionEvent.count({ where: { sessionId: own.id, eventType: 'completed', actorUserId: actor.id } })).toBe(1);
      if (role === 'learner') {
        // These grants are independent of an observer assignment (PR 362: recalculation is for the four organization roles).
        for (const handler of ['createSession', 'updateSession', 'exportSessions', 'recalculateScore'] as const) {
          await expect(request(actor, handler)).rejects.toBeInstanceOf(ForbiddenException);
        }
      }
    },
  );

  it('PR 352: blocks self-observation in single/bulk creation and reassignment without side effects', async () => {
    const admin = await user(organizationId, ['admin']);
    await workplaceSettings.updateSettings(organizationId, { observerEligibility: 'any_user' }, admin.id);
    const assigned = await instance(learner.id);
    for (const observerId of [learner.id, learner.id.toUpperCase()]) {
      await expect(controller.createSession({ instanceId: assigned.id, observerId }, await request(admin, 'createSession'))).rejects.toBeInstanceOf(BadRequestException);
      await expect(controller.bulkCreateSessions({ checklistId, learnerIds: [learner.id], observerId }, await request(admin, 'bulkCreateSessions'))).rejects.toBeInstanceOf(BadRequestException);
      // The service must enforce identity without relying on HTTP normalization.
      await expect(sessions.create(organizationId, { instanceId: assigned.id, observerId }, admin.id)).rejects.toBeInstanceOf(BadRequestException);
    }
    expect(await prisma.checklistSession.count({ where: { organizationId } })).toBe(0);
    const valid = await sessions.create(organizationId, { instanceId: assigned.id, observerId: observer.id }, admin.id);
    for (const observerId of [learner.id, learner.id.toUpperCase(), observer.id.toUpperCase()]) {
      await expect(controller.updateSession(valid.id, { version: 1, observerId }, await request(admin, 'updateSession'))).rejects.toBeInstanceOf(BadRequestException);
    }
    expect(await prisma.checklistSession.findUniqueOrThrow({ where: { id: valid.id } })).toMatchObject({ observerId: observer.id, version: 1 });
  });

  it.each(['admin', 'manager', 'instructor', 'mentor', 'learner'] as const)(
    'PR 352: %s can read and answer the observed instance, with no unrelated item access', async (role) => {
      const actor = await user(organizationId, [role]);
      await workplaceSettings.updateSettings(organizationId, { observerEligibility: 'any_user' }, actor.id);
      const item = await prisma.checklistItem.create({ data: { organizationId, checklistId, order: 0, text: 'Observed criterion', points: 1, isRequired: true } });
      const optionalItem = await prisma.checklistItem.create({ data: { organizationId, checklistId, order: 1, text: 'Can skip', points: 1, allowSkip: true, isRequired: false } });
      const checklists = new ChecklistsService(prisma, {} as UploadService);
      const ownInstance = await checklists.assignChecklist(checklistId, organizationId, { userId: learner.id }, observer.id);
      const otherInstance = await instance(learner.id);
      const ownSession = await sessions.create(organizationId, { instanceId: ownInstance.id, observerId: actor.id }, observer.id);
      await controller.transitionStart(ownSession.id, { version: 1 }, await request(actor, 'transitionStart'));
      await sessions.create(organizationId, { instanceId: otherInstance.id, observerId: otherObserver.id }, observer.id);
      expect(await controller.getInstance(ownInstance.id, await request(actor, 'getInstance'))).toMatchObject({ userId: learner.id });
      expect(await controller.skipItem(ownInstance.id, optionalItem.id, {}, await request(actor, 'skipItem'))).toMatchObject({ id: ownInstance.id });
      expect(await controller.submitItemResult(ownInstance.id, item.id, { checked: true }, await request(actor, 'submitItemResult'))).toMatchObject({ id: ownInstance.id });
      for (const target of [otherInstance.id, foreignInstanceId, randomUUID()]) {
        // Even a caller with broad reviewer/admin permission cannot fill another observer's session.
        await expect(checklists.submitItemResult(target, item.id, organizationId, actor.id, true, { checked: true })).rejects.toBeInstanceOf(NotFoundException);
        await expect(checklists.skipItem(target, item.id, organizationId, actor.id, true, { comment: 'forged' })).rejects.toBeInstanceOf(NotFoundException);
        await expect(checklists.assertInstanceWritable(target, organizationId, actor.id, true)).rejects.toBeInstanceOf(NotFoundException);
      }
      await expect(checklists.submitItemResult(ownInstance.id, item.id, organizationId, learner.id, false, { checked: true })).rejects.toBeInstanceOf(NotFoundException);
    },
  );

  const importFile = (emails: string[]) => ({ originalname: 'employees.csv', buffer: Buffer.from('email\n' + emails.join('\n')) });
  const settings = (observerId: string, operationId = randomUUID()) => ({ settings: JSON.stringify({ checklistId, observerId, operationId, scheduledAt: '2026-11-10T10:00:00.000Z', timezone: 'UTC' }) });

  it.each(['admin', 'instructor', 'mentor'] as const)('PR 364: %s imports only tenant employees, skips duplicates/formulas/foreign rows and audits counts', async (role) => {
    const actor = role === 'instructor' ? observer : await user(organizationId, [role]);
    const selectedObserver = role === 'mentor' ? observer : actor;
    let file = importFile([learner.email, learner.email.toUpperCase(), outsider.email, '=2+2', selectedObserver.email]);
    if (role === 'admin') {
      const book = new ExcelJS.Workbook(); const sheet = book.addWorksheet('Employees');
      ['email', learner.email, learner.email.toUpperCase(), outsider.email, '=2+2', selectedObserver.email].forEach((email, index) => { sheet.getCell(index + 1, 1).value = email; });
      file = { originalname: 'employees.xlsx', buffer: Buffer.from(await book.xlsx.writeBuffer()) };
    }
    const preview = await controller.previewSessionImport(file, await request(actor, 'previewSessionImport'));
    expect(preview.ready).toBe(2);
    expect(preview.rows[2]).toMatchObject({ reason: 'outside_scope', status: 'skipped' });
    expect(preview.rows[2].employee).toBeUndefined();
    const result = await controller.importSessions(file, settings(selectedObserver.id), await request(actor, 'importSessions'));
    expect(result).toMatchObject({ created: 1, skipped: 4, failed: 0 });
    expect(result.rows.map((row) => row.reason)).toEqual([undefined, 'duplicate', 'outside_scope', 'invalid_email', 'self_observer']);
    expect(await prisma.checklistSession.count({ where: { organizationId } })).toBe(1);
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { organizationId, action: 'checklist_session.imported' } });
    expect(audit).toMatchObject({ actorId: actor.id, metadata: { created: 1, skipped: 4, total: 5 } });
    expect(JSON.stringify(audit.metadata)).not.toContain(learner.email);
  });

  it('PR 364: manager import rechecks the team at commit, and both endpoints deny learners', async () => {
    const manager = await user(organizationId, ['manager']);
    const outOfTeam = await user(organizationId, ['learner']);
    const group = await prisma.group.create({ data: { organizationId, name: 'Import team', slug: `import-team-${randomUUID()}` } });
    await prisma.managerGroup.create({ data: { organizationId, managerId: manager.id, groupId: group.id } });
    await prisma.groupMember.create({ data: { organizationId, userId: learner.id, groupId: group.id } });
    const file = importFile([learner.email, outOfTeam.email, outsider.email, 'missing@example.test']);
    const preview = await controller.previewSessionImport(file, await request(manager, 'previewSessionImport'));
    expect(preview.ready).toBe(1);
    for (const row of preview.rows.slice(1)) { expect(row.reason).toBe('outside_scope'); expect(row.employee).toBeUndefined(); }
    await prisma.groupMember.deleteMany({ where: { groupId: group.id } });
    const result = await controller.importSessions(file, settings(observer.id), await request(manager, 'importSessions'));
    expect(result).toMatchObject({ created: 0, skipped: 4 });
    expect(await prisma.checklistInstance.count({ where: { organizationId } })).toBe(0);
    for (const handler of ['previewSessionImport', 'importSessions'] as const) await expect(request(learner, handler)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(controller.importSessions(file, settings(otherObserver.id), await request(observer, 'importSessions'))).rejects.toBeInstanceOf(NotFoundException);
  });

  it('PR 364: concurrent retries replay original session IDs, even after completion, and cannot change the operation payload', async () => {
    const file = importFile([learner.email]); const config = settings(observer.id);
    const req = await request(observer, 'importSessions');
    const results = await Promise.all([controller.importSessions(file, config, req), controller.importSessions(file, config, req)]);
    expect(results[0].created).toBe(1); expect(results[1].created).toBe(1);
    expect(results[0].results[0].sessionId).toBe(results[1].results[0].sessionId);
    const sessionId = results[0].results[0].sessionId!;
    const session = await prisma.checklistSession.update({ where: { id: sessionId }, data: { status: 'completed' } });
    await prisma.checklistInstance.update({ where: { id: session.instanceId }, data: { status: 'completed' } });
    const replay = await controller.importSessions(file, config, req);
    expect(replay.results[0].sessionId).toBe(sessionId);
    expect(await prisma.checklistSession.count({ where: { organizationId } })).toBe(1);
    await expect(controller.importSessions(importFile([learner.email, observer.email]), config, req)).rejects.toThrow('operation_conflict');
  });

  it('PR 364: an existing active assignment skips the row without an orphan session', async () => {
    await instance(learner.id);
    const result = await controller.importSessions(importFile([learner.email]), settings(observer.id), await request(observer, 'importSessions'));
    expect(result).toMatchObject({ created: 0, skipped: 1 });
    expect(result.rows[0].reason).toBe('active_assignment');
    expect(await prisma.checklistSession.count({ where: { organizationId } })).toBe(0);
    expect(await prisma.checklistInstance.count({ where: { organizationId } })).toBe(1);
  });

});
