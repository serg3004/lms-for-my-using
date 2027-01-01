/// <reference types="jest" />

import { randomUUID } from 'node:crypto';

import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';

import type { PrismaService } from '../database/prisma.service.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

// «Модуль включён для этой организации»: one scenario over the real API, with the module switched off in the middle.
const PASSWORD = 'Invite1!Invite';
type Who = 'admin' | 'instructor';
type Answer = { id: string; version: number; total: number; created: number; items: { id: string; instanceId: string; version: number }[]; error?: { details?: { code: string }[] } };

describe('Workplace checks switch — database', () => {
  let app: INestApplication;
  let baseUrl: string;
  let prisma: PrismaService;
  let organizationId: string;
  const run = randomUUID();
  const headers = {} as Record<Who, Record<string, string>>;
  const ids = {} as Record<string, string>;

  async function call(who: Who, method: string, path: string, body?: unknown) {
    const response = await fetch(`${baseUrl}/api/v1${path}`, {
      method,
      headers: { ...headers[who], 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    return { status: response.status, body: (text.startsWith('{') ? JSON.parse(text) : {}) as Answer };
  }

  const outcome = (answer: { status: number; body: Answer }) => ({ status: answer.status, reason: answer.body.error?.details?.[0]?.code });
  const off = { status: 403, reason: 'workplace_checks_off' };
  const turn = (who: Who, moduleEnabled: boolean) => call(who, 'PATCH', '/checklists/workplace-settings', { moduleEnabled });
  const schedule = () => call('admin', 'POST', '/checklist-sessions/bulk', { checklistId: ids.checklist, learnerIds: [ids.learner], observerId: ids.admin });
  const transition = async (action: string) => {
    const { version } = (await call('admin', 'GET', `/checklist-sessions/${ids.session}`)).body;
    return call('admin', 'POST', `/checklist-sessions/${ids.session}/${action}`, { version, idempotencyKey: randomUUID() });
  };
  const answer = () => call('admin', 'PATCH', `/checklist-instances/${ids.instance}/items/${ids.item}`, { checked: true });

  async function person(who: Who | 'learner' | 'colleague') {
    const { hashPassword } = await import('../modules/auth/passwords.js');
    const email = `${who}-${run}@example.test`.toLowerCase();
    const user = await prisma.user.create({ data: { organizationId, email, passwordHash: await hashPassword(PASSWORD), firstName: who, lastName: 'Тест' } });
    await prisma.membership.create({ data: { organizationId, userId: user.id, role: who === 'colleague' ? 'learner' : who } });
    ids[who] = user.id;
    if (who === 'learner' || who === 'colleague') return;
    const response = await fetch(`${baseUrl}/api/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ organizationId, email, password: PASSWORD }) });
    headers[who] = { authorization: `Bearer ${((await response.json()) as { accessToken: string }).accessToken}` };
  }

  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, { allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true' });
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET ??= 'database-smoke-jwt-secret-32-characters';
    const [{ NestFactory }, { AppModule }, { PrismaService }, { ApiExceptionFilter }] = await Promise.all([
      import('@nestjs/core'), import('../app.module.js'), import('../database/prisma.service.js'), import('../common/filters/api-exception.filter.js'),
    ]);
    const application = await NestFactory.create<NestExpressApplication>(AppModule, { logger: false });
    application.setGlobalPrefix('api/v1');
    application.useGlobalFilters(new ApiExceptionFilter());
    await application.listen(0, '127.0.0.1');
    app = application;
    baseUrl = await app.getUrl();
    prisma = app.get(PrismaService);
    organizationId = (await prisma.organization.create({ data: { name: 'Switch', slug: `switch-${run}` } })).id;
    await person('admin');
    await person('instructor');
    await person('learner');
    ids.checklist = (await prisma.checklist.create({ data: { organizationId, title: 'Switch checklist', status: 'published' } })).id;
    ids.item = (await prisma.checklistItem.create({ data: { organizationId, checklistId: ids.checklist, text: 'Step', order: 0 } })).id;
  });

  afterAll(async () => {
    await app?.close();
  });

  it('is on for an organization that never opened the settings, and only an administrator switches it', async () => {
    expect((await call('admin', 'GET', '/checklists/workplace-settings')).body).toMatchObject({ moduleEnabled: true });
    expect((await turn('instructor', false)).status).toBe(403);
    expect((await schedule()).body.created).toBe(1);
    const [session] = (await call('admin', 'GET', '/checklist-sessions')).body.items;
    ids.session = session!.id;
    ids.instance = session!.instanceId;
    // A second check that stays planned: it is the one cancelled while the module is off.
    await person('colleague');
    expect((await call('admin', 'POST', '/checklist-sessions/bulk', { checklistId: ids.checklist, learnerIds: [ids.colleague], observerId: ids.admin, scheduledAt: '2030-01-01T10:00:00.000Z' })).body.created).toBe(1);
    ids.planned = (await call('admin', 'GET', '/checklist-sessions?status=scheduled')).body.items[0]!.id;
    expect((await transition('start')).status).toBe(201);
    expect((await answer()).status).toBe(200);
  });

  it('switched off: nothing is scheduled or conducted, the history stays readable and a planned check can be cancelled', async () => {
    expect((await turn('admin', false)).status).toBe(200);
    expect(outcome(await schedule())).toEqual(off);
    expect(outcome(await transition('complete'))).toEqual(off);
    expect(outcome(await answer())).toEqual(off);
    expect((await call('admin', 'GET', '/checklist-sessions')).body.total).toBe(2);
    expect((await call('admin', 'GET', `/checklist-sessions/${ids.session}/report`)).status).toBe(200);
    const planned = (await call('admin', 'GET', `/checklist-sessions/${ids.planned}`)).body;
    expect((await call('admin', 'POST', `/checklist-sessions/${ids.planned}/cancel`, { version: planned.version, idempotencyKey: randomUUID() })).status).toBe(201);
  });

  it('switched on again: checks are scheduled as before', async () => {
    expect((await turn('admin', true)).status).toBe(200);
    const another = (await prisma.checklist.create({ data: { organizationId, title: 'Another checklist', status: 'published' } })).id;
    expect((await call('admin', 'POST', '/checklist-sessions/bulk', { checklistId: another, learnerIds: [ids.colleague], observerId: ids.admin })).body.created).toBe(1);
  });
});
