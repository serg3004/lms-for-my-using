/// <reference types="jest" />

import { randomUUID } from 'node:crypto';

import type { INestApplication } from '@nestjs/common';

import type { PrismaService } from '../database/prisma.service.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

// Stage 27.8: dynamic groups, structure snapshots and competencies, through the real HTTP stack and Postgres.
const PASSWORD = 'OrgInsights12345!';

describe('organization structure extras — database', () => {
  let app: INestApplication;
  let baseUrl: string;
  let prisma: PrismaService;
  let organizationId: string;
  let adminHeaders: Record<string, string>;
  const emails = new Map<string, string>();

  async function createUser(label: string, role: 'admin' | 'learner') {
    const { hashPassword } = await import('../modules/auth/passwords.js');
    const email = `${label}-${randomUUID()}@example.test`;
    const user = await prisma.user.create({ data: { organizationId, email, passwordHash: await hashPassword(PASSWORD), firstName: label, lastName: 'Person' } });
    await prisma.membership.create({ data: { organizationId, userId: user.id, role } });
    emails.set(user.id, email);
    return user.id;
  }

  async function login(userId: string) {
    const response = await fetch(`${baseUrl}/api/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ organizationId, email: emails.get(userId), password: PASSWORD }) });
    const body = (await response.json()) as { accessToken?: string; data?: { accessToken: string } };
    return { authorization: `Bearer ${body.accessToken ?? body.data?.accessToken}`, 'content-type': 'application/json' };
  }

  const call = async (method: string, path: string, body?: unknown) => {
    const response = await fetch(`${baseUrl}/api/v1${path}`, { method, headers: adminHeaders, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const text = await response.text();
    const parsed = text ? (JSON.parse(text) as { data?: unknown }) : {};
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return { status: response.status, body: ((parsed as { data?: unknown }).data ?? parsed) as any };
  };

  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, { allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true' });
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'database-smoke-jwt-secret-32-characters';
    const { Test } = await import('@nestjs/testing');
    const { AppModule } = await import('../app.module.js');
    const { PrismaService: Prisma } = await import('../database/prisma.service.js');
    const testingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = testingModule.createNestApplication();
    app.setGlobalPrefix('api/v1');
    await app.listen(0, '127.0.0.1');
    baseUrl = await app.getUrl();
    prisma = app.get(Prisma);
    const runId = randomUUID();
    organizationId = (await prisma.organization.create({ data: { name: `Org insights ${runId}`, slug: `org-insights-${runId}` } })).id;
    adminHeaders = await login(await createUser('admin', 'admin'));
  });

  afterAll(async () => {
    try {
      if (organizationId) {
        await prisma.assignmentRuleRun.deleteMany({ where: { organizationId } });
        await prisma.assignmentRule.deleteMany({ where: { organizationId } });
        await prisma.positionCourse.deleteMany({ where: { organizationId } });
        await prisma.assignment.deleteMany({ where: { organizationId } });
        await prisma.auditLog.deleteMany({ where: { organizationId } });
        await prisma.orgStructureEvent.deleteMany({ where: { organizationId } });
        await prisma.session.deleteMany({ where: { organizationId } });
        await prisma.user.deleteMany({ where: { organizationId } });
        await prisma.organization.deleteMany({ where: { id: organizationId } });
      }
    } finally {
      await app?.close();
    }
  });

  async function place(userId: string, departmentId: string, positionId?: string) {
    await prisma.departmentMembership.updateMany({ where: { userId, organizationId, effectiveTo: null }, data: { effectiveTo: new Date() } });
    await prisma.departmentMembership.create({ data: { organizationId, userId, departmentId, positionId: positionId ?? null, isPrimary: true } });
  }

  it('collects a dynamic group by its rule, keeps it in step, and refuses manual members', async () => {
    const root = await prisma.department.create({ data: { organizationId, name: 'Retail' } });
    const child = await prisma.department.create({ data: { organizationId, name: 'Retail Almaty', parentId: root.id } });
    const other = await prisma.department.create({ data: { organizationId, name: 'Warehouse' } });
    const a = await createUser('a', 'learner');
    const b = await createUser('b', 'learner');
    const c = await createUser('c', 'learner');
    await place(a, root.id);
    await place(b, child.id);
    await place(c, other.id);

    const preview = await call('POST', '/groups/rule-preview', { rule: { departmentId: root.id, role: 'learner' } });
    expect(preview.body.count).toBe(2);

    const created = await call('POST', '/groups', { organizationId, name: 'Retail people', slug: `retail-${randomUUID().slice(0, 8)}`, isDynamic: true, rule: { departmentId: root.id, role: 'learner' } });
    expect(created.status).toBe(201);
    expect(created.body.isDynamic).toBe(true);
    const groupId = created.body.id as string;
    const members = async () => ((await call('GET', `/groups/${groupId}/members`)).body as Array<{ id?: string; userId?: string }>).length;
    expect(await members()).toBe(2);

    expect((await call('POST', `/groups/${groupId}/members`, { userId: c })).status).toBe(409);
    expect((await call('POST', '/groups', { organizationId, name: 'No rule', slug: `norule-${randomUUID().slice(0, 8)}`, isDynamic: true })).status).toBe(400);

    await place(b, other.id);
    const synced = await call('POST', `/groups/${groupId}/sync`);
    expect(synced.body).toMatchObject({ groups: 1, joined: 0, left: 1 });
    expect(await members()).toBe(1);

    const changed = await call('PATCH', `/groups/${groupId}`, { rule: { departmentId: other.id } });
    expect(changed.status).toBe(200);
    expect(await members()).toBe(2);

    // A transfer through the API moves the person in or out of the group by itself, no button needed.
    const moved = await call('POST', `/users/${a}/department-transfer`, { departmentId: other.id });
    expect(moved.status).toBe(201);
    expect(await members()).toBe(3);
    await call('POST', `/users/${a}/department-transfer`, { departmentId: root.id });
    expect(await members()).toBe(2);

    const manual = await call('POST', '/groups', { organizationId, name: 'Manual', slug: `manual-${randomUUID().slice(0, 8)}` });
    expect(manual.body.isDynamic).toBe(false);
    expect((await call('POST', `/groups/${manual.body.id}/members`, { userId: c })).status).toBe(201);
  });

  // S-33: a course bound to a position reaches the person who takes that position, with a due date counted from the move.
  it('S-33: a course of a position appears in the learning targets of the person who takes the position', async () => {
    const { LearningTargetResolverService } = await import('../modules/learning-targets/public.js');
    const resolver = app.get(LearningTargetResolverService);
    const office = await prisma.department.create({ data: { organizationId, name: 'Cash office' } });
    const position = await prisma.position.create({ data: { organizationId, code: `CASH-${randomUUID().slice(0, 6)}`, title: 'Cashier' } });
    const course = await prisma.course.create({ data: { organizationId, title: 'Cash desk basics', slug: `cash-${randomUUID().slice(0, 8)}`, status: 'published' } });
    const user = await createUser('cashier', 'learner');

    const bound = await call('POST', '/position-courses', { organizationId, positionId: position.id, courseId: course.id, requirement: 'REQUIRED', dueDays: 14 });
    expect(bound.status).toBe(201);
    expect((await resolver.resolveForUser(organizationId, user, course.id)).sources).toEqual([]);

    expect((await call('POST', `/users/${user}/department-transfer`, { departmentId: office.id, positionId: position.id })).status).toBe(201);
    const after = await resolver.resolveForUser(organizationId, user, course.id);
    // Stage 28.8: the required course of the position is also assigned to the person at once.
    const position33 = after.sources.filter((source) => source.type === 'POSITION');
    expect(after.sources.map((source) => source.type).sort()).toEqual(['DIRECT_ASSIGNMENT', 'POSITION']);
    expect(position33[0]).toMatchObject({ type: 'POSITION', requirement: 'REQUIRED' });
    const membership = await prisma.departmentMembership.findFirstOrThrow({ where: { userId: user, organizationId, effectiveTo: null } });
    expect(Math.round((position33[0]!.dueAt!.getTime() - membership.effectiveFrom.getTime()) / 86_400_000)).toBe(14);

    // The requirement is archived: the course leaves the targets again.
    expect((await call('POST', `/position-courses/${bound.body.id}/archive`)).status).toBe(201);
    // What was assigned stays with the person; only the requirement of the position goes away.
    expect((await resolver.resolveForUser(organizationId, user, course.id)).sources.map((source) => source.type)).toEqual(['DIRECT_ASSIGNMENT']);
  });

  // S-35: a bulk transfer puts people into the new department and keeps the old rows as history.
  it('S-35: a bulk transfer moves people to the new department and the history keeps the old rows', async () => {
    const from = await prisma.department.create({ data: { organizationId, name: 'Old shop' } });
    const to = await prisma.department.create({ data: { organizationId, name: 'New shop' } });
    const first = await createUser('mover1', 'learner');
    const second = await createUser('mover2', 'learner');
    await place(first, from.id);
    await place(second, from.id);

    const moved = await call('POST', `/departments/${to.id}/users/bulk-transfer`, { userIds: [first, second] });
    expect(moved.status).toBe(201);

    const inNew = (await call('GET', `/departments/${to.id}/users`)).body as { items?: Array<{ userId?: string; user?: { id: string } }> } | Array<{ userId?: string; user?: { id: string } }>;
    const rows = Array.isArray(inNew) ? inNew : (inNew.items ?? []);
    const ids = rows.map((row) => row.userId ?? row.user?.id);
    expect(ids).toEqual(expect.arrayContaining([first, second]));
    expect(((await call('GET', `/departments/${from.id}/users`)).body as { items?: unknown[] }).items ?? []).toHaveLength(0);

    const history = (await call('GET', `/users/${first}/department-memberships`)).body as Array<{ departmentId: string; effectiveTo: string | null }>;
    expect(history).toHaveLength(2);
    expect(history.find((row) => row.departmentId === from.id)?.effectiveTo).not.toBeNull();
    expect(history.find((row) => row.departmentId === to.id)?.effectiveTo).toBeNull();
  });

  // S-34: a rule assigns its courses on a move, once, with a due date; «unassign» takes unfinished ones back.
  it('S-34: a rule assigns courses on a transfer without duplicates and takes them back when the person no longer fits', async () => {
    const shop = await prisma.department.create({ data: { organizationId, name: 'Rule shop' } });
    const other = await prisma.department.create({ data: { organizationId, name: 'Rule other' } });
    const cashier = await prisma.position.create({ data: { organizationId, code: `RC-${randomUUID().slice(0, 6)}`, title: 'Rule cashier' } });
    const course = await prisma.course.create({ data: { organizationId, title: 'Cash on transfer', slug: `rule-${randomUUID().slice(0, 8)}`, status: 'published' } });
    const draft = await prisma.course.create({ data: { organizationId, title: 'Draft course', slug: `rule-d-${randomUUID().slice(0, 8)}`, status: 'draft' } });
    const user = await createUser('ruled', 'learner');
    await place(user, other.id);

    const created = await call('POST', '/assignment-rules', { name: 'Cashier on transfer', trigger: 'move', positionId: cashier.id, departmentId: shop.id, dueDays: 10, unassign: true, courseIds: [course.id, draft.id] });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ name: 'Cashier on transfer', dueDays: 10, unassign: true, enabled: true });
    expect(created.body.courses).toHaveLength(2);
    expect((await call('POST', '/assignment-rules', { name: 'No courses', courseIds: [] })).status).toBeGreaterThanOrEqual(400);

    const preview = await call('POST', '/assignment-rules/preview', { departmentId: shop.id, positionId: cashier.id });
    expect(preview.body.count).toBe(0);

    const held = async () => prisma.assignment.findMany({ where: { organizationId, userId: user, courseId: course.id, deletedAt: null }, orderBy: { createdAt: 'asc' } });

    expect((await call('POST', `/users/${user}/department-transfer`, { departmentId: shop.id, positionId: cashier.id })).status).toBe(201);
    const first = await held();
    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({ source: 'rule', status: 'assigned' });
    const days = Math.round((first[0]!.dueAt!.getTime() - first[0]!.createdAt.getTime()) / 86_400_000);
    expect(days).toBe(10);
    // The draft course is never assigned.
    expect(await prisma.assignment.count({ where: { organizationId, userId: user, courseId: draft.id } })).toBe(0);

    // A repeat run and a second move into the same place do not duplicate.
    const rerun = await call('POST', '/assignment-rules/run');
    expect(rerun.status).toBe(201);
    expect(rerun.body.assigned).toBe(0);
    expect(await held()).toHaveLength(1);

    // Moving away: the unfinished course of the rule is cancelled.
    expect((await call('POST', `/users/${user}/department-transfer`, { departmentId: other.id })).status).toBe(201);
    expect((await held())[0]!.status).toBe('cancelled');

    const log = (await call('GET', '/assignment-rules')).body as { runs: Array<{ trigger: string; assigned: number; removed: number }>; rules: Array<{ reached: number }> };
    expect(log.runs.some((run) => run.trigger === 'move' && run.assigned === 1)).toBe(true);
    expect(log.runs.some((run) => run.trigger === 'move' && run.removed === 1)).toBe(true);
    expect(log.runs.some((run) => run.trigger === 'manual')).toBe(true);
    expect(log.rules[0]!.reached).toBeGreaterThanOrEqual(1);

    // Switched off and deleted rules stop working; deleting keeps what was already assigned.
    const ruleId = created.body.id as string;
    expect((await call('PATCH', `/assignment-rules/${ruleId}`, { enabled: false })).body.enabled).toBe(false);
    expect((await call('DELETE', `/assignment-rules/${ruleId}`)).status).toBe(200);
    expect((await held())).toHaveLength(1);
  });

  it('S-34: a rule for new employees gives its course when the account is created', async () => {
    const course = await prisma.course.create({ data: { organizationId, title: 'Welcome', slug: `welcome-${randomUUID().slice(0, 8)}`, status: 'published' } });
    const created = await call('POST', '/assignment-rules', { name: 'Welcome for learners', trigger: 'join', role: 'learner', dueDays: 7, courseIds: [course.id] });
    expect(created.status).toBe(201);
    const made = await call('POST', '/users', { organizationId, email: `joiner-${randomUUID().slice(0, 8)}@example.test`, password: 'Sturdy-Pass-12345!', firstName: 'New', lastName: 'Joiner', role: 'learner' });
    if (made.status !== 201) throw new Error(JSON.stringify(made.body));
    const got = await prisma.assignment.findMany({ where: { organizationId, userId: made.body.id as string, courseId: course.id } });
    expect(got).toHaveLength(1);
    expect(got[0]!.source).toBe('rule');
    await call('DELETE', `/assignment-rules/${created.body.id}`);
  });

  it('S-41: moving a due date tells the learner once, a closed assignment refuses it, a reminder reaches the learner', async () => {
    const course = await prisma.course.create({ data: { organizationId, title: 'Due date course', slug: `due-${randomUUID().slice(0, 8)}`, status: 'published' } });
    const learner = await createUser('due-learner', 'learner');
    const created = await call('POST', '/assignments', { organizationId, courseId: course.id, userId: learner, dueAt: '2027-02-01T00:00:00.000Z' });
    expect(created.status).toBe(201);
    expect(created.body.source).toBe('manual');
    const id = created.body.id as string;

    const moved = await call('PATCH', `/assignments/${id}/due`, { dueAt: '2027-02-15T00:00:00.000Z' });
    expect(moved.status).toBe(200);
    expect(moved.body.dueAt).toBe('2027-02-15T00:00:00.000Z');
    const notices = await prisma.notification.findMany({ where: { organizationId, userId: learner, type: 'assignment_due_changed' } });
    expect(notices).toHaveLength(1);
    expect(notices[0]!.data).toMatchObject({ courseTitle: 'Due date course', dueDate: '2027-02-15' });
    // The same date again tells nobody; removing the date is allowed and says so.
    expect((await call('PATCH', `/assignments/${id}/due`, { dueAt: '2027-02-15T00:00:00.000Z' })).status).toBe(200);
    expect(await prisma.notification.count({ where: { organizationId, userId: learner, type: 'assignment_due_changed' } })).toBe(1);
    expect((await call('PATCH', `/assignments/${id}/due`, { dueAt: null })).body.dueAt).toBeNull();
    expect((await call('PATCH', `/assignments/${id}/due`, { dueAt: 'not a date' })).status).toBeGreaterThanOrEqual(400);

    const reminder = await call('POST', '/assignments/reminders', { assignmentIds: [id, randomUUID()] });
    expect(reminder.status).toBe(201);
    expect(reminder.body).toMatchObject({ sent: 1, failed: 1 });
    expect(await prisma.notification.count({ where: { organizationId, userId: learner, type: 'assignment_reminder' } })).toBe(1);

    expect((await call('PATCH', `/assignments/${id}/status`, { status: 'completed' })).status).toBe(200);
    expect((await call('PATCH', `/assignments/${id}/due`, { dueAt: '2027-03-01T00:00:00.000Z' })).status).toBe(409);
    expect((await call('POST', '/assignments/reminders', { assignmentIds: [id] })).body).toMatchObject({ sent: 0, failed: 1 });
    expect(await prisma.auditLog.count({ where: { organizationId, action: 'assignment.due_changed', targetId: id } })).toBe(3);
  });

  it('S-40: a group assignment reaches every member with a reminder and a due-date notice', async () => {
    const course = await prisma.course.create({ data: { organizationId, title: 'Group course', slug: `grp-${randomUUID().slice(0, 8)}`, status: 'published' } });
    const first = await createUser('grp-one', 'learner');
    const second = await createUser('grp-two', 'learner');
    const group = await prisma.group.create({ data: { organizationId, name: 'Stage 27.10 group', slug: `g-${randomUUID().slice(0, 8)}` } });
    await prisma.groupMember.createMany({ data: [first, second].map((userId) => ({ groupId: group.id, userId, organizationId })) });
    const created = await call('POST', '/assignments', { organizationId, courseId: course.id, groupId: group.id, dueAt: '2027-02-01T00:00:00.000Z' });
    expect(created.status).toBe(201);
    const id = created.body.id as string;

    expect((await call('POST', '/assignments/reminders', { assignmentIds: [id] })).body).toMatchObject({ sent: 1, failed: 0, results: [{ recipients: 2 }] });
    expect((await call('PATCH', `/assignments/${id}/due`, { dueAt: '2027-02-20T00:00:00.000Z' })).status).toBe(200);
    for (const userId of [first, second]) {
      expect(await prisma.notification.count({ where: { organizationId, userId, type: { in: ['assignment_reminder', 'assignment_due_changed'] } } })).toBe(2);
    }
  });

  it('deleting an assignment removes it from the list and the audit remembers it; a learner cannot do any of it', async () => {
    const course = await prisma.course.create({ data: { organizationId, title: 'Delete course', slug: `del-${randomUUID().slice(0, 8)}`, status: 'published' } });
    const learner = await createUser('del-learner', 'learner');
    const created = await call('POST', '/assignments', { organizationId, courseId: course.id, userId: learner });
    const id = created.body.id as string;
    const learnerHeaders = await login(learner);
    const asLearner = (method: string, path: string, body?: unknown) => fetch(`${baseUrl}/api/v1${path}`, { method, headers: learnerHeaders, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    expect((await asLearner('DELETE', `/assignments/${id}`)).status).toBe(403);
    expect((await asLearner('PATCH', `/assignments/${id}/due`, { dueAt: null })).status).toBe(403);
    expect((await asLearner('POST', '/assignments/reminders', { assignmentIds: [id] })).status).toBe(403);

    expect((await call('DELETE', `/assignments/${id}`)).body).toMatchObject({ id, deleted: true });
    const listed = (await call('GET', '/assignments?pageSize=200')).body as { items: Array<{ id: string }> };
    expect(listed.items.some((item) => item.id === id)).toBe(false);
    expect((await call('DELETE', `/assignments/${id}`)).status).toBe(404);
    expect(await prisma.auditLog.count({ where: { organizationId, action: 'assignment.deleted', targetId: id } })).toBe(1);
  });

  it('keeps address, time zone and language of a department', async () => {
    const created = await call('POST', '/departments', { organizationId, name: 'Almaty office', address: 'Abay 1, Almaty', timezone: 'Asia/Almaty', language: 'kk' });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ address: 'Abay 1, Almaty', timezone: 'Asia/Almaty', language: 'kk' });
    const cleared = await call('PATCH', `/departments/${created.body.id}`, { address: null, language: 'en' });
    expect(cleared.body).toMatchObject({ address: null, timezone: 'Asia/Almaty', language: 'en' });
    // The test app has no global error filter, so a bad value shows as 400 or 500, never 2xx.
    expect((await call('PATCH', `/departments/${created.body.id}`, { timezone: 'Mars/Base' })).status).toBeGreaterThanOrEqual(400);
  });

  it('saves the department tree and shows what changed since', async () => {
    const dept = await prisma.department.create({ data: { organizationId, name: 'Before' } });
    const gone = await prisma.department.create({ data: { organizationId, name: 'Will go' } });
    const snapshot = await call('POST', '/org-structure/snapshots', { name: 'Before reorganisation' });
    expect(snapshot.status).toBe(201);

    await prisma.department.update({ where: { id: dept.id }, data: { name: 'After' } });
    await prisma.department.update({ where: { id: gone.id }, data: { archivedAt: new Date(), status: 'archived' } });
    const fresh = await prisma.department.create({ data: { organizationId, name: 'New one' } });

    const detail = await call('GET', `/org-structure/snapshots/${snapshot.body.id}`);
    const kinds = (detail.body.changes as Array<{ kind: string; name: string }>).map((change) => `${change.kind}:${change.name}`);
    expect(kinds).toEqual(expect.arrayContaining(['renamed:After', 'removed:Will go', 'added:New one']));
    expect(fresh.id).toBeTruthy();

    expect(((await call('GET', '/org-structure/snapshots')).body as unknown[]).length).toBeGreaterThanOrEqual(1);
    expect((await call('DELETE', `/org-structure/snapshots/${snapshot.body.id}`)).status).toBe(200);
    expect((await call('GET', `/org-structure/snapshots/${snapshot.body.id}`)).status).toBe(404);
  });

  it('finds competency gaps by position and assigns the missing courses', async () => {
    const dept = await prisma.department.create({ data: { organizationId, name: 'Shop' } });
    const position = await prisma.position.create({ data: { organizationId, code: `CASH-${randomUUID().slice(0, 6)}`, title: 'Cashier' } });
    const courseA = await prisma.course.create({ data: { organizationId, title: 'Cash A', slug: `cash-a-${randomUUID().slice(0, 8)}`, status: 'published' } });
    const courseB = await prisma.course.create({ data: { organizationId, title: 'Cash B', slug: `cash-b-${randomUUID().slice(0, 8)}`, status: 'published' } });
    const learner = await createUser('cashier', 'learner');
    await place(learner, dept.id, position.id);

    const created = await call('POST', '/competencies', { name: `Cash work ${randomUUID().slice(0, 6)}`, courseIds: [courseA.id, courseB.id] });
    expect(created.status).toBe(201);
    const competencyId = created.body.id as string;
    expect((await call('POST', '/competencies', { name: 'x', courseIds: [randomUUID()] })).status).toBe(404);

    expect((await call('PUT', `/competencies/${competencyId}/positions/${position.id}`, { level: 3 })).status).toBe(200);
    // A level above 3 is refused (the test app has no global filter, so a bad body shows as 500 here and 400 in the real app).
    expect((await call('PUT', `/competencies/${competencyId}/positions/${position.id}`, { level: 4 })).status).toBeGreaterThanOrEqual(400);

    const overview = await call('GET', '/competencies');
    expect(overview.body.requirements).toEqual(expect.arrayContaining([{ positionId: position.id, competencyId, level: 3 }]));

    let gaps = (await call('GET', '/competencies/gaps')).body as Array<{ userId: string; missing: Array<{ required: number; current: number }> }>;
    const mine = gaps.find((gap) => gap.userId === learner);
    expect(mine?.missing[0]).toMatchObject({ required: 3, current: 0 });

    expect((await call('POST', `/competencies/gaps/${learner}/assign`)).body).toEqual({ assigned: 2 });
    expect((await call('POST', `/competencies/gaps/${learner}/assign`)).body).toEqual({ assigned: 0 });

    await prisma.assignment.updateMany({ where: { organizationId, userId: learner, courseId: courseA.id }, data: { status: 'completed' } });
    gaps = (await call('GET', '/competencies/gaps')).body;
    expect(gaps.find((gap) => gap.userId === learner)?.missing[0]).toMatchObject({ current: 2 });

    await prisma.assignment.updateMany({ where: { organizationId, userId: learner, courseId: courseB.id }, data: { status: 'completed' } });
    gaps = (await call('GET', '/competencies/gaps')).body;
    expect(gaps.find((gap) => gap.userId === learner)).toBeUndefined();

    expect((await call('PUT', `/competencies/${competencyId}/positions/${position.id}`, { level: 0 })).status).toBe(200);
    expect((await call('DELETE', `/competencies/${competencyId}`)).status).toBe(200);
  });
});
