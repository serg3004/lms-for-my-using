/// <reference types="jest" />

import { randomUUID } from 'node:crypto';

import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';

import type { PrismaService } from '../database/prisma.service.js';
import { positionPageResponseSchema, positionResponseSchema } from '../modules/positions/positions.schemas.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

// Plan 28.19: the described shapes of the positions routes are what the server really answers with,
// and its refusals are the ones the web client expects.
const PASSWORD = 'Invite1!Invite';

describe('Positions contract — database', () => {
  let app: INestApplication;
  let baseUrl: string;
  let prisma: PrismaService;
  let organizationId: string;
  const headers: Record<'admin' | 'learner', Record<string, string>> = { admin: {}, learner: {} };

  async function call(who: 'admin' | 'learner' | null, method: string, path: string, body?: unknown) {
    const response = await fetch(`${baseUrl}/api/v1/positions${path}`, {
      method,
      headers: { ...(who ? headers[who] : {}), 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, body: (await response.json()) as Record<string, unknown> };
  }

  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, { allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true' });
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'database-smoke-jwt-secret-32-characters';
    const { Test } = await import('@nestjs/testing');
    const { AppModule } = await import('../app.module.js');
    const { PrismaService: Prisma } = await import('../database/prisma.service.js');
    const { ApiExceptionFilter } = await import('../common/filters/api-exception.filter.js');
    const { hashPassword } = await import('../modules/auth/passwords.js');
    const testingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const express = testingModule.createNestApplication<NestExpressApplication>({ bodyParser: false });
    express.useBodyParser('json');
    app = express;
    app.setGlobalPrefix('api/v1');
    app.useGlobalFilters(new ApiExceptionFilter());
    await app.listen(0, '127.0.0.1');
    baseUrl = await app.getUrl();
    prisma = app.get(Prisma);
    const runId = randomUUID();
    organizationId = (await prisma.organization.create({ data: { name: `Positions ${runId}`, slug: `positions-${runId}` } })).id;
    for (const role of ['admin', 'learner'] as const) {
      const email = `${role}-${runId}@example.test`;
      const user = await prisma.user.create({ data: { organizationId, email, passwordHash: await hashPassword(PASSWORD), firstName: role, lastName: 'Тест' } });
      await prisma.membership.create({ data: { organizationId, userId: user.id, role } });
      const response = await fetch(`${baseUrl}/api/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ organizationId, email, password: PASSWORD }) });
      const body = (await response.json()) as { accessToken: string };
      headers[role] = { authorization: `Bearer ${body.accessToken}` };
    }
  });

  afterAll(async () => {
    try {
      if (organizationId) {
        await prisma.orgStructureEvent.deleteMany({ where: { organizationId } });
        await prisma.position.deleteMany({ where: { organizationId } });
        await prisma.auditLog.deleteMany({ where: { organizationId } });
        await prisma.user.deleteMany({ where: { organizationId } });
        await prisma.organization.deleteMany({ where: { id: organizationId } });
      }
    } finally {
      await app?.close();
    }
  });

  it('answers with the described shapes on every route', async () => {
    const created = await call('admin', 'POST', '', { organizationId, code: 'cook', title: 'Повар', description: 'Горячий цех' });
    expect(created.status).toBe(201);
    const { id } = positionResponseSchema.parse(created.body);
    positionPageResponseSchema.parse((await call('admin', 'GET', '?status=active')).body);
    positionResponseSchema.parse((await call('admin', 'GET', `/${id}`)).body);
    positionResponseSchema.parse((await call('admin', 'PATCH', `/${id}`, { title: 'Старший повар', description: null })).body);
    positionResponseSchema.parse((await call('admin', 'POST', `/${id}/archive`)).body);
    positionResponseSchema.parse((await call('admin', 'POST', `/${id}/restore`)).body);
  });

  it('refuses with 400, 401, 403, 404 and 409', async () => {
    await call('admin', 'POST', '', { organizationId, code: 'host', title: 'Хостес' });
    expect((await call('admin', 'POST', '', { organizationId, code: 'host', title: 'Другой' })).status).toBe(409);
    expect((await call('admin', 'POST', '', { organizationId, code: '', title: '' })).status).toBe(400);
    expect((await call(null, 'GET', '')).status).toBe(401);
    expect((await call('learner', 'POST', '', { organizationId, code: 'x', title: 'x' })).status).toBe(403);
    expect((await call('admin', 'GET', `/${randomUUID()}`)).status).toBe(404);
  });
});
