/// <reference types="jest" />

import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';

import { jest } from '@jest/globals';
import type { INestApplication } from '@nestjs/common';
import { ModulesContainer } from '@nestjs/core';

import { ApiExceptionFilter } from '../common/filters/api-exception.filter.js';
import type { PrismaService } from '../database/prisma.service.js';
import { UNDO_WINDOW_MS, UndoService } from '../modules/undo/undo.service.js';
import { UploadService } from '../modules/upload/public.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

const TEST_JWT_SECRET = 'database-smoke-jwt-secret-32-characters';
const TEST_PASSWORD = 'DatabaseSmoke1!';
const REFRESH_TOKEN_COOKIE_NAME = 'lms_refresh_token';
const CONCURRENCY_ATTEMPTS = 20;

type LoginResponse = {
  accessToken: string;
  user: {
    email: string;
    roles: string[];
  };
};

type ApiEnvelope<T extends object> = T | { data: T };

function unwrapResponse<T extends object>(body: ApiEnvelope<T>): T {
  return 'data' in body ? body.data : body;
}

async function readJson<T extends object>(response: Response): Promise<ApiEnvelope<T>> {
  return (await response.json()) as ApiEnvelope<T>;
}

function getSetCookies(headers: Headers): string[] {
  const headersWithGetSetCookie = headers as Headers & { getSetCookie?: () => string[] };
  const setCookies = headersWithGetSetCookie.getSetCookie?.();

  if (setCookies?.length) {
    return setCookies;
  }

  const combinedHeader = headers.get('set-cookie');
  return combinedHeader?.split(/,(?=\s*[^;,=\s]+=[^;,]*)/) ?? [];
}

function getCookie(response: Response, name: string): string | undefined {
  for (const setCookie of getSetCookies(response.headers)) {
    const cookiePair = setCookie.split(';', 1)[0]?.trim();
    const separatorIndex = cookiePair?.indexOf('=') ?? -1;

    if (separatorIndex > 0 && cookiePair?.slice(0, separatorIndex) === name) {
      return cookiePair.slice(separatorIndex + 1);
    }
  }

  return undefined;
}

function refreshRequest(baseUrl: string, refreshToken: string) {
  return fetch(`${baseUrl}/api/v1/auth/refresh`, {
    method: 'POST',
    headers: { cookie: `${REFRESH_TOKEN_COOKIE_NAME}=${refreshToken}` },
  });
}

describe('API database smoke', () => {
  let app: INestApplication;
  let baseUrl: string;
  let prisma: PrismaService;
  let organizationId: string | undefined;
  const additionalOrganizationIds: string[] = [];
  let userId: string | undefined;
  let userEmail: string;

  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, {
      allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true',
    });

    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = process.env.JWT_SECRET ?? TEST_JWT_SECRET;

    const [{ Test }, { AppModule }, { PrismaService }, { hashPassword }] = await Promise.all([
      import('@nestjs/testing'),
      import('../app.module.js'),
      import('../database/prisma.service.js'),
      import('../modules/auth/passwords.js'),
    ]);

    const testingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = testingModule.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalFilters(new ApiExceptionFilter());

    await app.listen(0, '127.0.0.1');
    baseUrl = await app.getUrl();
    prisma = app.get(PrismaService);

    const runId = randomUUID();
    const organization = await prisma.organization.create({
      data: {
        name: `Database Smoke ${runId}`,
        slug: `database-smoke-${runId}`,
      },
    });
    organizationId = organization.id;

    const user = await prisma.user.create({
      data: {
        organizationId: organization.id,
        email: `database-smoke-${runId}@example.test`,
        passwordHash: await hashPassword(TEST_PASSWORD),
        firstName: 'Database',
        lastName: 'Smoke',
      },
    });
    userId = user.id;
    userEmail = user.email;

    await prisma.membership.create({
      data: {
        organizationId: organization.id,
        userId: user.id,
        role: 'admin',
      },
    });
  });

  afterAll(async () => {
    try {
      for (const tenantId of [organizationId, ...additionalOrganizationIds].filter((id): id is string => Boolean(id))) {
        await prisma.checklistSession.deleteMany({ where: { organizationId: tenantId } });
        await prisma.checklistInstance.deleteMany({ where: { organizationId: tenantId } });
        await prisma.courseMaterial.deleteMany({ where: { organizationId: tenantId } });
        await prisma.progress.deleteMany({ where: { organizationId: tenantId } });
        await prisma.assignment.deleteMany({ where: { organizationId: tenantId } });
        // Tests may create additional users (for example, an instructor). Remove
        // every tenant user rather than only the bootstrap admin so the
        // Organization -> User RESTRICT relation cannot leave teardown data.
        await prisma.user.deleteMany({ where: { organizationId: tenantId } });
      }
    } finally {
      try {
        await prisma.organization.deleteMany({
          where: { id: { in: [organizationId, ...additionalOrganizationIds].filter((id): id is string => Boolean(id)) } },
        });
      } finally {
        await app?.close();
      }
    }
  });

  it('serves health, authenticates a real user, and returns the current user', async () => {
    const healthResponse = await fetch(`${baseUrl}/api/v1/health`);
    expect(healthResponse.status).toBe(200);
    expect(unwrapResponse(await readJson<{
      status: string;
      db: string;
      redis: string;
      storage: string;
      queues: {
        status: string;
        waiting: number;
        active: number;
        delayed: number;
        failed: number;
        deadLetter: number;
      };
    }>(healthResponse))).toEqual({
      status: 'ok',
      db: 'ok',
      redis: 'disabled',
      storage: 'disabled',
      queues: {
        status: 'disabled',
        waiting: 0,
        active: 0,
        delayed: 0,
        failed: 0,
        deadLetter: 0,
      },
    });

    const loginResponse = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        organizationId,
        email: userEmail,
        password: TEST_PASSWORD,
      }),
    });

    expect([200, 201]).toContain(loginResponse.status);
    const login = unwrapResponse(await readJson<LoginResponse>(loginResponse));
    expect(login.accessToken).toEqual(expect.any(String));
    expect(login.user.roles).toContain('admin');

    const currentUserResponse = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { authorization: `Bearer ${login.accessToken}` },
    });

    expect(currentUserResponse.status).toBe(200);
    const currentUser = unwrapResponse(await readJson<LoginResponse['user']>(currentUserResponse));
    expect(currentUser.email).toBe(login.user.email);
    expect(currentUser.roles).toContain('admin');
  });

  it('rejects a protected request without an access token', async () => {
    const response = await fetch(`${baseUrl}/api/v1/auth/me`);

    expect(response.status).toBe(401);
    const body = JSON.stringify(await response.json());
    expect(body).not.toMatch(/stack|SELECT|node_modules/i);
  });

  it('enforces instructor ownership with real course assignments', async () => {
    const passwordOwner = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const instructor = await prisma.user.create({
      data: {
        organizationId: organizationId!,
        email: `instructor-${randomUUID()}@example.test`,
        passwordHash: passwordOwner.passwordHash,
        firstName: 'Course',
        lastName: 'Instructor',
        memberships: { create: { organizationId: organizationId!, role: 'instructor' } },
      },
    });
    const [ownedCourse, foreignCourse] = await Promise.all([
      prisma.course.create({
        data: { organizationId: organizationId!, title: 'Owned course', slug: `owned-${randomUUID()}` },
      }),
      prisma.course.create({
        data: { organizationId: organizationId!, title: 'Foreign course', slug: `foreign-${randomUUID()}` },
      }),
    ]);
    await prisma.courseInstructor.create({
      data: { organizationId: organizationId!, instructorId: instructor.id, courseId: ownedCourse.id },
    });

    const loginResponse = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ organizationId, email: instructor.email, password: TEST_PASSWORD }),
    });
    const login = unwrapResponse(await readJson<LoginResponse>(loginResponse));
    const headers = { authorization: `Bearer ${login.accessToken}` };

    const listResponse = await fetch(`${baseUrl}/api/v1/courses`, { headers });
    const list = unwrapResponse(await readJson<{ items: Array<{ id: string }> }>(listResponse));
    expect(list.items.map((course) => course.id)).toContain(ownedCourse.id);
    expect(list.items.map((course) => course.id)).not.toContain(foreignCourse.id);

    expect((await fetch(`${baseUrl}/api/v1/courses/${ownedCourse.id}`, { headers })).status).toBe(200);
    expect((await fetch(`${baseUrl}/api/v1/courses/${foreignCourse.id}`, { headers })).status).toBe(404);

    const createResponse = await fetch(`${baseUrl}/api/v1/courses`, {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify({ organizationId, title: 'Instructor-created', slug: `created-${randomUUID()}` }),
    });
    expect(createResponse.status).toBe(201);
    const created = unwrapResponse(await readJson<{ id: string }>(createResponse));
    await expect(prisma.courseInstructor.findUnique({
      where: { courseId_instructorId: { courseId: created.id, instructorId: instructor.id } },
    })).resolves.not.toBeNull();
  });

  it('enforces manager scope across multiple teams and tenants while leaving admins unrestricted', async () => {
    const passwordOwner = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const createUser = (label: string, tenantId = organizationId!) => prisma.user.create({
      data: {
        organizationId: tenantId,
        email: `${label}-${randomUUID()}@example.test`,
        passwordHash: passwordOwner.passwordHash,
        firstName: label,
        lastName: 'Manager scope',
      },
    });
    const [manager, firstTeamUser, secondTeamUser, sameTenantOutsider] = await Promise.all([
      createUser('manager'),
      createUser('first-team'),
      createUser('second-team'),
      createUser('outsider'),
    ]);
    await prisma.membership.create({
      data: { organizationId: organizationId!, userId: manager.id, role: 'manager' },
    });

    const [firstGroup, secondGroup, outsiderGroup, course] = await Promise.all([
      prisma.group.create({ data: { organizationId: organizationId!, name: 'First team', slug: `first-${randomUUID()}` } }),
      prisma.group.create({ data: { organizationId: organizationId!, name: 'Second team', slug: `second-${randomUUID()}` } }),
      prisma.group.create({ data: { organizationId: organizationId!, name: 'Other team', slug: `other-${randomUUID()}` } }),
      prisma.course.create({ data: { organizationId: organizationId!, title: 'Manager scope', slug: `scope-${randomUUID()}` } }),
    ]);
    await Promise.all([
      prisma.managerGroup.create({ data: { organizationId: organizationId!, managerId: manager.id, groupId: firstGroup.id } }),
      prisma.managerGroup.create({ data: { organizationId: organizationId!, managerId: manager.id, groupId: secondGroup.id } }),
      prisma.groupMember.create({ data: { organizationId: organizationId!, groupId: firstGroup.id, userId: firstTeamUser.id } }),
      prisma.groupMember.create({ data: { organizationId: organizationId!, groupId: secondGroup.id, userId: secondTeamUser.id } }),
      prisma.groupMember.create({ data: { organizationId: organizationId!, groupId: outsiderGroup.id, userId: sameTenantOutsider.id } }),
    ]);
    const [teamAssignment, groupAssignment, outsiderAssignment, teamProgress, outsiderProgress] = await Promise.all([
      prisma.assignment.create({ data: { organizationId: organizationId!, courseId: course.id, userId: firstTeamUser.id } }),
      prisma.assignment.create({ data: { organizationId: organizationId!, courseId: course.id, groupId: secondGroup.id } }),
      prisma.assignment.create({ data: { organizationId: organizationId!, courseId: course.id, userId: sameTenantOutsider.id } }),
      prisma.progress.create({ data: { organizationId: organizationId!, courseId: course.id, userId: secondTeamUser.id } }),
      prisma.progress.create({ data: { organizationId: organizationId!, courseId: course.id, userId: sameTenantOutsider.id } }),
    ]);

    const foreignOrganization = await prisma.organization.create({
      data: { name: 'Foreign manager scope', slug: `foreign-scope-${randomUUID()}` },
    });
    additionalOrganizationIds.push(foreignOrganization.id);
    const foreignUser = await createUser('foreign', foreignOrganization.id);

    const loginResponse = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ organizationId, email: manager.email, password: TEST_PASSWORD }),
    });
    expect(loginResponse.ok).toBe(true);
    const login = unwrapResponse(await readJson<LoginResponse>(loginResponse));
    const managerHeaders = { authorization: `Bearer ${login.accessToken}` };

    const usersResponse = await fetch(`${baseUrl}/api/v1/users?pageSize=100`, { headers: managerHeaders });
    const users = unwrapResponse(await readJson<{ items: Array<{ id: string }> }>(usersResponse));
    expect(users.items.map(({ id }) => id)).toEqual(expect.arrayContaining([firstTeamUser.id, secondTeamUser.id]));
    expect(users.items.map(({ id }) => id)).not.toEqual(expect.arrayContaining([sameTenantOutsider.id, foreignUser.id]));
    expect((await fetch(`${baseUrl}/api/v1/users/${sameTenantOutsider.id}`, { headers: managerHeaders })).status).toBe(404);
    expect((await fetch(`${baseUrl}/api/v1/users/${foreignUser.id}`, { headers: managerHeaders })).status).toBe(404);

    const assignmentsResponse = await fetch(`${baseUrl}/api/v1/assignments?pageSize=100`, { headers: managerHeaders });
    const assignments = unwrapResponse(await readJson<{ items: Array<{ id: string }> }>(assignmentsResponse));
    expect(assignments.items.map(({ id }) => id)).toEqual(expect.arrayContaining([teamAssignment.id, groupAssignment.id]));
    expect(assignments.items.map(({ id }) => id)).not.toContain(outsiderAssignment.id);

    const progressResponse = await fetch(`${baseUrl}/api/v1/progress?pageSize=100`, { headers: managerHeaders });
    const progress = unwrapResponse(await readJson<{ items: Array<{ id: string }> }>(progressResponse));
    expect(progress.items.map(({ id }) => id)).toContain(teamProgress.id);
    expect(progress.items.map(({ id }) => id)).not.toContain(outsiderProgress.id);

    const adminLoginResponse = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ organizationId, email: userEmail, password: TEST_PASSWORD }),
    });
    const adminLogin = unwrapResponse(await readJson<LoginResponse>(adminLoginResponse));
    const adminUsersResponse = await fetch(`${baseUrl}/api/v1/users?pageSize=100`, {
      headers: { authorization: `Bearer ${adminLogin.accessToken}` },
    });
    const adminUsers = unwrapResponse(await readJson<{ items: Array<{ id: string }> }>(adminUsersResponse));
    expect(adminUsers.items.map(({ id }) => id)).toEqual(expect.arrayContaining([
      firstTeamUser.id,
      secondTeamUser.id,
      sameTenantOutsider.id,
    ]));
    expect(adminUsers.items.map(({ id }) => id)).not.toContain(foreignUser.id);
  });

  it('atomically rotates a refresh token under concurrent requests', async () => {
    for (let attempt = 0; attempt < CONCURRENCY_ATTEMPTS; attempt += 1) {
      const loginResponse = await fetch(`${baseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          organizationId,
          email: userEmail,
          password: TEST_PASSWORD,
        }),
      });

      expect(loginResponse.ok).toBe(true);
      const originalRefreshToken = getCookie(loginResponse, REFRESH_TOKEN_COOKIE_NAME);
      expect(originalRefreshToken).toEqual(expect.any(String));

      const sessionCountBeforeRefresh = await prisma.session.count({ where: { userId } });
      const responses = await Promise.all([
        refreshRequest(baseUrl, originalRefreshToken!),
        refreshRequest(baseUrl, originalRefreshToken!),
      ]);

      const successfulResponses = responses.filter((response) => response.ok);
      const unauthorizedResponses = responses.filter((response) => response.status === 401);
      expect(successfulResponses).toHaveLength(1);
      expect(unauthorizedResponses).toHaveLength(1);
      expect(await prisma.session.count({ where: { userId } })).toBe(sessionCountBeforeRefresh);

      const rotatedRefreshToken = getCookie(successfulResponses[0]!, REFRESH_TOKEN_COOKIE_NAME);
      expect(rotatedRefreshToken).toEqual(expect.any(String));
      expect(rotatedRefreshToken).not.toBe(originalRefreshToken);

      const reusedTokenResponse = await refreshRequest(baseUrl, originalRefreshToken!);
      expect(reusedTokenResponse.status).toBe(401);
    }
  });
  describe('organization isolation matrix (PR 609)', () => {
    let own: Awaited<ReturnType<typeof createRecords>>;
    let foreign: Awaited<ReturnType<typeof createRecords>>;
    let ownToken: string;
    let foreignToken: string;

    async function createRecords(tenantId: string, adminId: string, token: string, marker: string) {
      const passwordOwner = await prisma.user.findUniqueOrThrow({ where: { id: adminId } });
      const member = await prisma.user.create({
        data: {
          organizationId: tenantId,
          email: `${marker}-member@example.test`,
          firstName: 'Member',
          lastName: marker,
          passwordHash: passwordOwner.passwordHash,
          memberships: { create: { organizationId: tenantId, role: 'learner' } },
        },
      });
      const course = await prisma.course.create({
        data: { organizationId: tenantId, title: marker, slug: marker, status: 'published' },
      });
      const created = await request('/longreads', token, 'POST', { title: marker });
      expect(created.status).toBe(201);
      const longread = await prisma.longread.findUniqueOrThrow({ where: { id: created.body.id } });
      const [assessment, checklist, folder, notification, material] = await Promise.all([
        prisma.assessment.create({ data: { organizationId: tenantId, title: marker, slug: marker, createdBy: adminId } }),
        prisma.checklist.create({ data: { organizationId: tenantId, title: marker, createdBy: adminId } }),
        prisma.libraryFolder.create({ data: { organizationId: tenantId, name: marker, scope: 'course' } }),
        prisma.notification.create({ data: { organizationId: tenantId, userId: adminId, type: 'matrix', data: {} } }),
        prisma.courseMaterial.create({
          data: {
            organizationId: tenantId,
            courseId: course.id,
            title: marker,
            slug: marker,
            fileName: 'matrix.pdf',
            objectKey: `organizations/${tenantId}/${marker}.pdf`,
            scanStatus: 'available',
          },
        }),
      ]);
      await Promise.all([
        prisma.progress.create({
          data: { organizationId: tenantId, courseId: course.id, userId: member.id, status: 'in_progress' },
        }),
        prisma.assignment.create({
          data: { organizationId: tenantId, courseId: course.id, userId: member.id },
        }),
      ]);
      return { marker, course, longread, assessment, checklist, folder, member, notification, material };
    }

    async function login(tenantId: string, email: string) {
      const response = await fetch(`${baseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ organizationId: tenantId, email, password: TEST_PASSWORD }),
      });
      expect(response.ok).toBe(true);
      return unwrapResponse(await readJson<LoginResponse>(response)).accessToken;
    }

    function send(path: string, token: string, method = 'GET', body?: object) {
      return fetch(`${baseUrl}/api/v1${path}`, {
        method,
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    }

    async function request(path: string, token: string, method = 'GET', body?: object) {
      const response = await send(path, token, method, body);
      const text = await response.text();
      return { status: response.status, body: text ? JSON.parse(text) : null };
    }

    async function expectHidden(path: string, method = 'GET', body?: object) {
      const denied = await request(path, foreignToken, method, body);
      expect(denied).toMatchObject({ status: 404, body: { statusCode: 404, error: { code: 'NOT_FOUND' } } });
    }

    beforeAll(async () => {
      const marker = randomUUID();
      const tenant = await prisma.organization.create({
        data: { name: `Matrix ${marker}`, slug: `matrix-${marker}`, longreadEnabled: true },
      });
      additionalOrganizationIds.push(tenant.id);
      await prisma.organization.update({ where: { id: organizationId! }, data: { longreadEnabled: true } });
      const passwordOwner = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
      const admin = await prisma.user.create({
        data: {
          organizationId: tenant.id,
          email: `matrix-admin-${marker}@example.test`,
          firstName: 'Matrix',
          lastName: 'Admin',
          passwordHash: passwordOwner.passwordHash,
          memberships: { create: { organizationId: tenant.id, role: 'admin' } },
        },
      });
      [ownToken, foreignToken] = await Promise.all([login(organizationId!, userEmail), login(tenant.id, admin.email)]);
      [own, foreign] = await Promise.all([
        createRecords(organizationId!, userId!, ownToken, `own-${marker}`),
        createRecords(tenant.id, admin.id, foreignToken, `foreign-${marker}`),
      ]);
    });

    it.each([
      ['longread', '/longreads', 'items'],
      ['course', '/courses', 'items'],
      ['assessment', '/assessments', null],
      ['checklist', '/checklists', null],
      ['member', '/users', 'items'],
      ['folder', '/library-folders?scope=course', 'folders'],
      ['notification', '/notifications', null],
      ['material', '/material-library', null],
    ] as const)('lists only the caller organization: %s', async (key, path, collection) => {
      for (const [token, visible, hidden] of [[ownToken, own[key].id, foreign[key].id], [foreignToken, foreign[key].id, own[key].id]]) {
        const { status, body } = await request(path, token);
        expect(status).toBe(200);
        const rows = collection ? body[collection] : body;
        expect(rows.map(({ id }: { id: string }) => id)).toContain(visible);
        expect(rows.map(({ id }: { id: string }) => id)).not.toContain(hidden);
      }
    });

    it.each([
      ['longread', '/longreads', ''],
      ['course', '/courses', ''],
      ['assessment', '/assessments', ''],
      ['checklist', '/checklists', ''],
      ['member', '/users', ''],
      ['folder', '/library-folders', '/delete-impact'],
      ['material', '/materials', ''],
      ['course', '/reports/course-analytics/courses', ''],
      ['member', '/reports/course-analytics/users', ''],
    ] as const)('reads only an in-organization record: %s %s', async (key, route, suffix) => {
      const path = `${route}/${own[key].id}${suffix}`;
      expect((await request(path, ownToken)).status).toBe(200);
      await expectHidden(path);
    });

    it.each([
      ['/courses', 'course'],
      ['/assessments', 'assessment'],
      ['/checklists', 'checklist'],
      ['/users', 'member'],
    ] as const)('rejects a foreign organization in the creation body: %s', async (path, key) => {
      const name = `create-${randomUUID()}`;
      const payload = key === 'member'
        ? { email: `${name}@example.test`, firstName: 'New', lastName: name, password: TEST_PASSWORD, role: 'learner' }
        : { title: name, slug: name };
      const find = {
        course: () => prisma.course.findMany({ where: { slug: name }, select: { organizationId: true } }),
        assessment: () => prisma.assessment.findMany({ where: { slug: name }, select: { organizationId: true } }),
        checklist: () => prisma.checklist.findMany({ where: { title: name }, select: { organizationId: true } }),
        member: () => prisma.user.findMany({ where: { email: `${name}@example.test` }, select: { organizationId: true } }),
      }[key];
      const refused = await request(path, ownToken, 'POST', { ...payload, organizationId: foreign.course.organizationId });
      expect(refused).toMatchObject({ status: 403, body: { statusCode: 403, error: { code: 'FORBIDDEN' } } });
      expect(await find()).toEqual([]);
      expect((await request(path, ownToken, 'POST', { ...payload, organizationId })).status).toBe(201);
      expect(await find()).toEqual([{ organizationId }]);
    });

    function readRecords() {
      return {
        longread: () => prisma.longread.findUniqueOrThrow({ where: { id: own.longread.id } }),
        course: () => prisma.course.findUniqueOrThrow({ where: { id: own.course.id } }),
        assessment: () => prisma.assessment.findUniqueOrThrow({ where: { id: own.assessment.id } }),
        checklist: () => prisma.checklist.findUniqueOrThrow({ where: { id: own.checklist.id } }),
        member: () => prisma.user.findUniqueOrThrow({ where: { id: own.member.id } }),
        folder: () => prisma.libraryFolder.findUniqueOrThrow({ where: { id: own.folder.id } }),
        material: () => prisma.courseMaterial.findUniqueOrThrow({ where: { id: own.material.id } }),
      };
    }

    it.each([
      ['longread', '/longreads', 'title'],
      ['course', '/courses', 'title'],
      ['assessment', '/assessments', 'title'],
      ['checklist', '/checklists', 'title'],
      ['member', '/users', 'firstName'],
      ['folder', '/library-folders', 'name'],
      ['material', '/materials', 'title'],
    ] as const)('refuses foreign updates without changing PostgreSQL: %s', async (key, route, field) => {
      const read = readRecords()[key];
      const before = await read();
      const path = `${route}/${own[key].id}`;
      const requiredFields = key === 'member' ? { email: own.member.email, lastName: own.member.lastName } : {};
      await expectHidden(path, 'PATCH', { ...requiredFields, [field]: 'Foreign change' });
      expect(await read()).toEqual(before);
      expect((await request(path, ownToken, 'PATCH', { ...requiredFields, [field]: `${own.marker}-updated` })).status).toBe(200);
      expect(await read()).toMatchObject({ [field]: `${own.marker}-updated` });
    });

    it('counts and marks only the caller notifications', async () => {
      const path = `/notifications/${own.notification.id}/read`;
      const readAt = (id: string) => prisma.notification.findUniqueOrThrow({ where: { id }, select: { readAt: true } });
      await expectHidden(path, 'PATCH');
      expect(await readAt(own.notification.id)).toEqual({ readAt: null });
      expect(await request('/notifications/unread-count', ownToken)).toMatchObject({ status: 200, body: { count: 1 } });
      expect((await request(path, ownToken, 'PATCH')).status).toBe(200);
      expect(await readAt(own.notification.id)).toEqual({ readAt: expect.any(Date) });
      expect((await request('/notifications/read-all', ownToken, 'PATCH')).status).toBe(200);
      expect(await readAt(foreign.notification.id)).toEqual({ readAt: null });
    });

    it('lists and exports only the caller courses and hides a foreign report identifier', async () => {
      const summary = await request('/reports/summary', ownToken);
      expect(summary.status).toBe(200);
      const reportedUsers = summary.body.progress.map(({ user }: { user: { id: string } }) => user.id);
      expect(reportedUsers).toContain(own.member.id);
      expect(reportedUsers).not.toContain(foreign.member.id);
      for (const [token, visible, hidden] of [[ownToken, own, foreign], [foreignToken, foreign, own]]) {
        const list = await request('/reports/course-analytics', token);
        expect(list.status).toBe(200);
        expect(list.body.courses).toEqual(expect.arrayContaining([expect.objectContaining({ courseId: visible.course.id })]));
        expect(list.body.courses).not.toEqual(expect.arrayContaining([expect.objectContaining({ courseId: hidden.course.id })]));
        const exported = await request('/reports/course-analytics/export?view=courses&format=csv', token);
        expect(exported.status).toBe(200);
        expect(exported.body.csv).toContain(visible.marker);
        expect(exported.body.csv).not.toContain(hidden.marker);
      }
      const path = `/reports/course-analytics/export?view=course&courseId=${own.course.id}&format=csv`;
      expect((await request(path, ownToken)).status).toBe(200);
      await expectHidden(path);
    });

    it('exports checklist sessions without rows from the other organization', async () => {
      for (const records of [own, foreign]) {
        const { checklist, member } = records;
        const instance = await prisma.checklistInstance.create({
          data: { organizationId: checklist.organizationId, checklistId: checklist.id, userId: member.id, status: 'completed' },
        });
        await prisma.checklistSession.create({
          data: {
            organizationId: checklist.organizationId,
            instanceId: instance.id,
            observerId: checklist.createdBy!,
            status: 'completed',
            timezone: 'UTC',
            scheduledAt: new Date(),
          },
        });
      }
      const path = '/checklist-sessions/export';
      for (const [token, visible, hidden] of [[ownToken, own, foreign], [foreignToken, foreign, own]]) {
        const exported = await request(path, token);
        expect(exported).toMatchObject({ status: 200, body: { rowCount: 1 } });
        expect(exported.body.csv).toContain(visible.marker);
        expect(exported.body.csv).not.toContain(hidden.marker);
      }
    });

    it('signs an available course file only inside its organization', async () => {
      const signedUrl = 'https://storage.example.test/matrix.pdf';
      const sign = jest.spyOn(app.get(UploadService), 'getPresignedUrl').mockResolvedValue(signedUrl);
      try {
        const path = `/materials/${own.material.id}/download`;
        expect(await request(path, ownToken)).toMatchObject({ status: 200, body: { url: signedUrl } });
        expect(sign).toHaveBeenCalledWith(own.material.objectKey, own.material.fileName, expect.any(Number));
        await expectHidden(path);
        expect(sign).toHaveBeenCalledTimes(1);
      } finally {
        sign.mockRestore();
      }
    });

    it('exports a longread only to its owner inside the organization', async () => {
      const path = `/longreads/${own.longread.id}/exchange/export`;
      const exported = await send(path, ownToken);
      expect(exported.status).toBe(200);
      expect(exported.headers.get('content-disposition')).toMatch(/attachment.*\.longread/);
      expect((await exported.arrayBuffer()).byteLength).toBeGreaterThan(0);
      await expectHidden(path);
    });

    it('checks the organization before signing a standalone longread attachment', async () => {
      const document = await prisma.longreadDocument.findUniqueOrThrow({ where: { longreadId: own.longread.id } });
      const file = await prisma.courseMaterial.create({
        data: {
          organizationId: own.longread.organizationId,
          longreadDocumentId: document.id,
          title: 'Attachment',
          slug: randomUUID(),
          fileName: 'matrix.pdf',
          mimeType: 'application/pdf',
          objectKey: `organizations/${own.longread.organizationId}/${randomUUID()}.pdf`,
          scanStatus: 'available',
        },
      });
      const sign = jest.spyOn(app.get(UploadService), 'getPresignedUrl').mockResolvedValue('https://storage.example.test/longread.pdf');
      try {
        const path = `/longreads/${own.longread.id}/files/${file.id}/preview`;
        expect(await request(path, ownToken)).toMatchObject({ status: 200, body: { url: expect.any(String) } });
        await expectHidden(path);
        await expectHidden(`/longreads/${foreign.longread.id}/files/${file.id}/preview`);
        expect(sign).toHaveBeenCalledTimes(1);
        expect(sign).toHaveBeenCalledWith(file.objectKey, file.fileName, expect.any(Number));
      } finally {
        sign.mockRestore();
      }
    });

    it('serves a profile photo only inside the user organization', async () => {
      const key = `organizations/${own.member.organizationId}/profile-photos/${own.member.id}.webp`;
      await prisma.user.update({ where: { id: own.member.id }, data: { photoObjectKey: key, photoMimeType: 'image/webp' } });
      const bytes = Buffer.from('profile photo');
      const read = jest.spyOn(app.get(UploadService), 'getObjectBytes').mockResolvedValue(bytes);
      try {
        const path = `/users/${own.member.id}/photo`;
        const response = await send(path, ownToken);
        expect(response.status).toBe(200);
        expect(response.headers.get('content-type')).toBe('image/webp');
        expect(Buffer.from(await response.arrayBuffer())).toEqual(bytes);
        await expectHidden(path);
        expect(read).toHaveBeenCalledTimes(1);
        expect(read).toHaveBeenCalledWith(key, expect.any(Number));
      } finally {
        read.mockRestore();
      }
    });

    it('reads assessment image bytes and signs links only in the caller storage namespace', async () => {
      const imageId = `${randomUUID()}.png`;
      const keyFor = (tenantId: string) => `organizations/${tenantId}/assessment-images/${imageId}`;
      const ownKey = keyFor(own.assessment.organizationId);
      const foreignKey = keyFor(foreign.assessment.organizationId);
      const bytes = Buffer.from('assessment image');
      const storage = app.get(UploadService);
      const read = jest.spyOn(storage, 'getObjectBytes').mockImplementation(async (key) => key === ownKey ? bytes : null);
      const sign = jest.spyOn(storage, 'getInlinePresignedUrl').mockImplementation(async (key) => `https://storage.example.test/${key}`);
      try {
        const path = `/assessment-images/${imageId}`;
        const response = await send(`${path}/content`, ownToken);
        expect(response.status).toBe(200);
        expect(Buffer.from(await response.arrayBuffer())).toEqual(bytes);
        await expectHidden(`${path}/content`);
        expect(read.mock.calls.map(([key]) => key)).toEqual([ownKey, foreignKey]);
        expect(await request(path, ownToken)).toMatchObject({ status: 200, body: { url: `https://storage.example.test/${ownKey}` } });
        expect(await request(path, foreignToken)).toMatchObject({ status: 200, body: { url: `https://storage.example.test/${foreignKey}` } });
      } finally {
        sign.mockRestore();
        read.mockRestore();
      }
    });

    it('deletes a course file only inside its organization', async () => {
      const read = readRecords().material;
      const before = await read();
      const removeObject = jest.spyOn(app.get(UploadService), 'deleteObject').mockResolvedValue(undefined);
      try {
        const path = `/materials/${own.material.id}`;
        await expectHidden(path, 'DELETE');
        expect(await read()).toEqual(before);
        expect(removeObject).not.toHaveBeenCalled();
        expect((await request(path, ownToken, 'DELETE')).status).toBe(200);
        expect((await read()).deletedAt).toBeInstanceOf(Date);
        // The file stays while «Отменить» can bring the material back, and goes once that time is over.
        expect(removeObject).not.toHaveBeenCalled();
        await app.get(UndoService).purgeExpired(new Date(Date.now() + UNDO_WINDOW_MS + 1_000));
        expect(removeObject).toHaveBeenCalledWith(before.objectKey);
      } finally {
        removeObject.mockRestore();
      }
    });

    it.each([
      ['longread', '/longreads'],
      ['assessment', '/assessments'],
      ['checklist', '/checklists'],
      ['folder', '/library-folders'],
      ['course', '/courses'],
    ] as const)('refuses foreign deletion without changing PostgreSQL: %s', async (key, route) => {
      const read = readRecords()[key];
      const before = await read();
      const path = `${route}/${own[key].id}`;
      await expectHidden(path, 'DELETE');
      expect(await read()).toEqual(before);
      expect((await request(path, ownToken, 'DELETE')).status).toBe(200);
      expect((await read()).deletedAt).toBeInstanceOf(Date);
    });

    it('lists every controller in the isolation matrix or records a reason for its exclusion', async () => {
      const matrix = await readFile(new URL('../../../../docs/quality/ORGANIZATION_ISOLATION_MATRIX.md', import.meta.url), 'utf8');
      const registered = [...app.get(ModulesContainer).values()].flatMap((module) => [...module.controllers.values()].map(({ name }) => name));
      const documented = [...matrix.matchAll(/^\| `(\w+Controller)` \| ([^|\n]+) \|$/gm)].map(([, controller]) => controller);
      expect(documented.sort()).toEqual([...new Set(registered)].sort());
    });
  });

});
