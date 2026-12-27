/// <reference types="jest" />

import { randomUUID } from 'node:crypto';

import type { INestApplication } from '@nestjs/common';

import type { PrismaService } from '../database/prisma.service.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

// Stage 28.8: the screen «Организационная структура» (head, team, transfers, removal, list import, check) and courses of positions.
const PASSWORD = 'OrgWorkspace12345!';

describe('organization workspace — database', () => {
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
    return { status: response.status, undoId: response.headers.get('x-undo-id'), body: ((parsed as { data?: unknown }).data ?? parsed) as any };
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
    organizationId = (await prisma.organization.create({ data: { name: `Org workspace ${runId}`, slug: `org-workspace-${runId}` } })).id;
    adminHeaders = await login(await createUser('admin', 'admin'));
  });

  afterAll(async () => {
    try {
      if (organizationId) {
        await prisma.assignmentRuleRun.deleteMany({ where: { organizationId } });
        await prisma.assignmentRule.deleteMany({ where: { organizationId } });
        await prisma.positionCourse.deleteMany({ where: { organizationId } });
        await prisma.assignment.deleteMany({ where: { organizationId } });
        await prisma.group.deleteMany({ where: { organizationId } });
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
    await prisma.departmentMembership.create({ data: { organizationId, userId, departmentId, positionId: positionId ?? null, isPrimary: true } });
  }
  const department = (name: string, parentId?: string) => prisma.department.create({ data: { organizationId, name, parentId: parentId ?? null } });
  const current = (userId: string) => prisma.departmentMembership.findFirst({ where: { organizationId, userId, effectiveTo: null, isPrimary: true } });

  it('shows heads, people and helpers; a deputy sees the people of the department', async () => {
    const root = await department('Network');
    const child = await department('Network Almaty', root.id);
    const head = await createUser('head', 'learner');
    const worker = await createUser('worker', 'learner');
    await place(head, root.id);
    await place(worker, child.id);

    expect((await call('PUT', `/org-structure/departments/${root.id}/head`, { userId: head })).status).toBe(200);
    const team = await call('POST', `/org-structure/departments/${root.id}/team`, { userId: worker, role: 'deputy' });
    expect(team.status).toBe(201);
    expect((await call('POST', `/org-structure/departments/${root.id}/team`, { userId: worker, role: 'deputy' })).status).toBe(409);

    const overview = (await call('GET', '/org-structure/overview')).body;
    const shown = overview.departments.find((row: { id: string }) => row.id === root.id);
    expect(shown).toMatchObject({ headId: head, seeBelow: true, workplaces: 0 });
    expect(shown.teamMembers).toHaveLength(1);
    expect(overview.people.find((row: { id: string }) => row.id === worker)).toMatchObject({ departmentId: child.id, position: null });

    const { OrganizationAccessScopeService } = await import('../modules/organization-access-scope/public.js');
    const scope = app.get(OrganizationAccessScopeService, { strict: false });
    const actor = { id: worker, organizationId, roles: ['manager' as const] };
    expect((await scope.managedDepartmentIds(actor)).sort()).toEqual([root.id, child.id].sort());
    expect((await call('PATCH', `/org-structure/departments/${root.id}/see-below`, { seeBelow: false })).status).toBe(200);
    expect(await scope.managedDepartmentIds(actor)).toEqual([root.id]);

    const removed = await call('DELETE', `/org-structure/team-members/${team.body.id}`);
    expect(removed.status).toBe(200);
    expect((await call('POST', `/undo/${removed.undoId}`)).status).toBeLessThan(300);
    expect(await prisma.departmentTeamMember.count({ where: { organizationId, departmentId: root.id } })).toBe(1);
  });

  it('moves people with a note, keeps the history and gives the courses of their position', async () => {
    const from = await department('From');
    const to = await department('To');
    const position = await prisma.position.create({ data: { organizationId, code: `P-${randomUUID().slice(0, 6)}`, title: 'Cashier' } });
    const course = await prisma.course.create({ data: { organizationId, title: 'Till', slug: `till-${randomUUID().slice(0, 8)}`, status: 'published' } });
    const user = await createUser('mover', 'learner');
    await place(user, from.id, position.id);

    expect((await call('PUT', `/org-structure/positions/${position.id}/courses`, { courseIds: [course.id] })).status).toBe(200);
    expect((await call('POST', `/org-structure/positions/${position.id}/apply`)).body).toEqual({ assigned: 1 });
    expect((await call('POST', `/org-structure/positions/${position.id}/apply`)).body).toEqual({ assigned: 0 });
    const listed = (await call('GET', '/org-structure/positions')).body.find((row: { id: string }) => row.id === position.id);
    expect(listed).toMatchObject({ people: 1, courses: [{ courseId: course.id, title: 'Till', requirement: 'REQUIRED' }] });

    const moved = await call('POST', '/org-structure/transfers', { userIds: [user], departmentId: to.id, note: 'Promotion' });
    expect(moved.body).toEqual({ moved: 1, skipped: 0 });
    expect((await current(user))!).toMatchObject({ departmentId: to.id, positionId: position.id, note: 'Promotion' });
    const history = (await call('GET', '/org-structure/transfers')).body;
    expect(history[0]).toMatchObject({ userId: user, fromId: from.id, toId: to.id, note: 'Promotion' });
    expect((await call('POST', '/org-structure/transfers', { userIds: [user], departmentId: to.id })).body).toEqual({ moved: 0, skipped: 1 });
  });

  it('removes a department by moving what is inside one level up, and takes it back', async () => {
    const top = await department('Top');
    const middle = await department('Middle', top.id);
    const low = await department('Low', middle.id);
    const user = await createUser('inside', 'learner');
    await place(user, middle.id);

    const removed = await call('POST', `/org-structure/departments/${middle.id}/dissolve`);
    expect(removed.body).toMatchObject({ movedTo: top.id, children: 1, people: 1 });
    expect((await current(user))!.departmentId).toBe(top.id);
    expect((await prisma.department.findUniqueOrThrow({ where: { id: low.id } })).parentId).toBe(top.id);

    expect((await call('POST', `/undo/${removed.undoId}`)).status).toBeLessThan(300);
    expect((await current(user))!.departmentId).toBe(middle.id);
    expect((await prisma.department.findUniqueOrThrow({ where: { id: low.id } })).parentId).toBe(middle.id);
    expect((await prisma.department.findUniqueOrThrow({ where: { id: middle.id } })).status).toBe('active');
  });

  it('creates departments from a list and checks the structure', async () => {
    const text = 'Shops / Astana\nShops / Astana / Till';
    const preview = await call('POST', '/org-structure/lines', { text });
    expect(preview.body.created).toBe(0);
    expect(preview.body.lines.map((line: { exists: boolean }) => line.exists)).toEqual([false, false, false]);
    expect((await call('POST', '/org-structure/lines', { text, apply: true })).body.created).toBe(3);
    expect((await call('POST', '/org-structure/lines', { text, apply: true })).body.created).toBe(0);

    expect((await call('GET', '/org-structure/sync')).body).toMatchObject({ source: 'hr', enabled: false, report: null });
    expect((await call('PUT', '/org-structure/sync', { source: 'ad', schedule: 'weekly', enabled: true })).body).toMatchObject({ source: 'ad', enabled: true });
    const checked = (await call('POST', '/org-structure/sync/check')).body;
    expect(checked.report.departmentsWithoutHead).toBeGreaterThan(0);
    expect(checked.lastCheckedAt).toBeTruthy();
    const { OrgSyncService } = await import('../modules/org-structure-admin/org-sync.service.js');
    expect(await app.get(OrgSyncService, { strict: false }).runDue()).toBe(0);
  });

  it('removes a group, frees its name and takes the removal back', async () => {
    const input = { organizationId, name: 'Night shift', slug: 'night-shift' };
    const group = await call('POST', '/groups', input);
    expect(group.status).toBe(201);
    const removed = await call('DELETE', `/groups/${group.body.id}`);
    expect(removed.status).toBe(200);
    expect((await call('GET', '/groups')).body.map((row: { id: string }) => row.id)).not.toContain(group.body.id);
    expect((await call('DELETE', `/groups/${group.body.id}`)).status).toBe(404);

    expect((await call('POST', `/undo/${removed.undoId}`)).status).toBeLessThan(300);
    expect(await prisma.group.findUniqueOrThrow({ where: { id: group.body.id } })).toMatchObject({ slug: 'night-shift', deletedAt: null });
    await call('DELETE', `/groups/${group.body.id}`);
    expect((await call('POST', '/groups', input)).status).toBe(201);
  });
});
