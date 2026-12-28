/// <reference types="jest" />

import { randomUUID } from 'node:crypto';

import { AI_CONSENT_VERSION } from '@lms/shared/ai';
import { jest } from '@jest/globals';
import { Logger } from '@nestjs/common';

import { PrismaService } from '../database/prisma.service.js';
import { AiService } from '../modules/ai/ai.service.js';
import { OffAiProvider, TestAiProvider } from '../modules/ai/ai.providers.js';
import type { AiProvider } from '../modules/ai/ai.provider.js';
import { AuditLogService } from '../modules/audit-log/audit-log.service.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

// PR 560 acceptance criteria, verified against real Postgres:
// - nothing is available until the organization agreed, switched AI on and allowed a function;
// - without a provider a request answers "not connected" and spends no limit;
// - the monthly and the daily limits stop requests, also parallel ones;
// - the journal holds counts only, and the secret text never reaches the journal, the audit log or the logs.
describe('AI layer (PR 560) — database', () => {
  let prisma: PrismaService, audit: AuditLogService;
  let org: string, otherOrg: string, adminId: string, authorId: string;
  const settings = { enabled: true, features: ['translate' as const], monthlyLimit: 5, dailyUserLimit: 3, consent: true };
  const service = (provider: AiProvider = new TestAiProvider()) => new AiService(prisma, audit, provider);
  const actor = () => ({ id: authorId, organizationId: org });
  const ask = (ai: AiService, text = 'Секретный текст урока', feature: 'translate' | 'exercise' = 'translate') => ai.draft(actor(), { feature, text, language: 'en' });

  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, { allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true' });
    prisma = new PrismaService(); await prisma.$connect(); audit = new AuditLogService(prisma);
  });
  afterAll(async () => { await prisma.$disconnect(); });
  beforeEach(async () => {
    org = (await prisma.organization.create({ data: { name: 'Ai', slug: `ai-${randomUUID()}` } })).id;
    otherOrg = (await prisma.organization.create({ data: { name: 'Ai other', slug: `ai-other-${randomUUID()}` } })).id;
    const person = (organizationId: string) => prisma.user.create({ data: { organizationId, email: `${randomUUID()}@example.invalid`, passwordHash: 'unused', firstName: 'Ai', lastName: 'Person' } });
    adminId = (await person(org)).id; authorId = (await person(org)).id;
  });
  afterEach(async () => {
    for (const organizationId of [org, otherOrg]) {
      await prisma.auditLog.deleteMany({ where: { organizationId } });
      await prisma.user.deleteMany({ where: { organizationId } });
      await prisma.organization.delete({ where: { id: organizationId } });
    }
  });

  it('offers nothing by default, and nothing without the agreement, a provider or an allowed function', async () => {
    const ai = service();
    expect(await ai.status(org)).toEqual({ available: false, features: [] });
    expect(await ai.settings(org)).toMatchObject({ enabled: false, features: [], consent: { accepted: false, current: false }, providerConfigured: true });
    await expect(ai.saveSettings({ id: adminId, organizationId: org }, { ...settings, consent: false })).rejects.toMatchObject({ status: 403 });
    await expect(ask(ai)).rejects.toMatchObject({ status: 403 });
    await ai.saveSettings({ id: adminId, organizationId: org }, { ...settings, features: [] });
    expect(await ai.status(org)).toEqual({ available: false, features: [] });
    await ai.saveSettings({ id: adminId, organizationId: org }, settings);
    expect(await ai.status(org)).toEqual({ available: true, features: ['translate'] });
    expect(await service(new OffAiProvider()).status(org)).toEqual({ available: false, features: [] });
    expect(await ai.status(otherOrg)).toEqual({ available: false, features: [] });
  });

  it('sends an image only with current consent and available quota', async () => {
    const animate = jest.fn(async () => 'ANIMATED');
    const ai = service({ id: 'adapter', configured: false, run: () => Promise.reject(), animate });
    const input = { feature: 'image_animation', image: 'U0VDUkVU', action: 'run' } as const;
    await expect(ai.animate(actor(), input)).rejects.toMatchObject({ status: 403 });
    expect(animate).not.toHaveBeenCalled();
    await ai.saveSettings({ id: adminId, organizationId: org }, { ...settings, features: ['image_animation'], dailyUserLimit: 1 });
    expect(await ai.status(org)).toEqual({ available: true, features: ['image_animation'] });
    expect(await ai.animate(actor(), input)).toEqual({ draft: true, webp: 'ANIMATED' });
    await expect(ai.animate(actor(), input)).rejects.toMatchObject({ status: 429 });
    await prisma.organizationAiSettings.update({ where: { organizationId: org }, data: { consentVersion: AI_CONSENT_VERSION - 1 } });
    await expect(ai.animate(actor(), input)).rejects.toMatchObject({ status: 403 });
    expect(animate).toHaveBeenCalledTimes(1);
    const logs = await prisma.aiRequestLog.findMany({ where: { organizationId: org } });
    expect(logs).toContainEqual(expect.objectContaining({ outcome: 'ok', inputChars: 8, outputChars: 8 }));
    expect(JSON.stringify(logs)).not.toMatch(/U0VDUkVU|ANIMATED/);
  });

  it('records who agreed and when, asks again for a new text version, and withdraws the agreement', async () => {
    const ai = service();
    const saved = await ai.saveSettings({ id: adminId, organizationId: org }, settings);
    expect(saved.consent).toMatchObject({ accepted: true, current: true, version: AI_CONSENT_VERSION, by: { id: adminId } });
    expect(saved.consent.at).not.toBeNull();
    await prisma.organizationAiSettings.update({ where: { organizationId: org }, data: { consentVersion: AI_CONSENT_VERSION - 1 } });
    expect((await ai.settings(org)).consent).toMatchObject({ accepted: true, current: false });
    expect(await ai.status(org)).toEqual({ available: false, features: [] });
    await expect(ask(ai)).rejects.toMatchObject({ status: 403 });
    const withdrawn = await ai.saveSettings({ id: adminId, organizationId: org }, { ...settings, enabled: false, consent: false });
    expect(withdrawn.consent).toMatchObject({ accepted: false, by: null });
    expect(await prisma.auditLog.count({ where: { organizationId: org, action: 'ai.settings_changed' } })).toBe(2);
  });

  it('refuses an unknown function, an oversize limit and an extra field', async () => {
    const ai = service();
    for (const bad of [{ ...settings, features: ['nope'] }, { ...settings, monthlyLimit: 10_000_000 }, { ...settings, extra: 1 }]) {
      await expect(ai.saveSettings({ id: adminId, organizationId: org }, bad)).rejects.toThrow();
    }
  });

  it('answers "not connected" without spending the limit when no provider is set', async () => {
    const ai = service(new OffAiProvider());
    await ai.saveSettings({ id: adminId, organizationId: org }, settings);
    await expect(ask(ai)).rejects.toMatchObject({ status: 503 });
    expect(await prisma.aiRequestLog.count({ where: { organizationId: org } })).toBe(0);
  });

  it('returns a draft, refuses a function that is not allowed, and keeps counts only in the journal', async () => {
    const ai = service();
    await ai.saveSettings({ id: adminId, organizationId: org }, settings);
    const secret = 'Секретный текст урока про допуск к станку';
    expect(await ask(ai, secret)).toEqual({ draft: true, text: `[test:translate:en] ${secret}` });
    await expect(ask(ai, secret, 'exercise')).rejects.toMatchObject({ status: 403 });
    const rows = await prisma.aiRequestLog.findMany({ where: { organizationId: org }, orderBy: { createdAt: 'asc' } });
    expect(rows.map((row) => [row.feature, row.outcome, row.provider])).toEqual([['translate', 'ok', 'test'], ['exercise', 'refused', 'test']]);
    expect(rows[0]).toMatchObject({ userId: authorId, inputChars: secret.length, outputChars: secret.length + '[test:translate:en] '.length });
    expect(JSON.stringify([rows, await prisma.auditLog.findMany({ where: { organizationId: org } })])).not.toContain('Секретный');
    const usage = await ai.usage(org);
    expect(usage.month).toEqual({ used: 1, limit: 5, byFeature: { translate: 1 } });
    expect(usage.recent).toHaveLength(2);
    expect(JSON.stringify(usage)).not.toContain('Секретный');
  });

  it('stops at the daily limit of a person and the monthly limit of the organization, also for parallel requests', async () => {
    const ai = service();
    await ai.saveSettings({ id: adminId, organizationId: org }, settings);
    const results = await Promise.allSettled(Array.from({ length: 6 }, () => ask(ai)));
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(3);
    expect(results.filter((result) => result.status === 'rejected' && (result.reason as { status: number }).status === 429)).toHaveLength(3);
    await prisma.aiRequestLog.updateMany({ where: { organizationId: org }, data: { createdAt: new Date(Date.now() - 36 * 3_600_000) } });
    const next = await Promise.allSettled([ask(ai), ask(ai), ask(ai), ask(ai)]);
    expect(await prisma.aiRequestLog.count({ where: { organizationId: org, outcome: 'ok', createdAt: { gte: new Date(Date.now() - 3_600_000) } } })).toBeLessThanOrEqual(3);
    expect(next.some((result) => result.status === 'rejected')).toBe(true);
  });

  it('counts a failed request as spent, logs the kind of failure only, and never leaks the text or the key', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const failing: AiProvider = { id: 'test', configured: true, run: async (request) => { throw new Error(`key sk-live-123 rejected for ${request.text}`); } };
    const ai = service(failing);
    await ai.saveSettings({ id: adminId, organizationId: org }, settings);
    await expect(ask(ai)).rejects.toMatchObject({ status: 502, message: 'The AI service did not answer' });
    expect(await prisma.aiRequestLog.findMany({ where: { organizationId: org } })).toMatchObject([{ outcome: 'error', outputChars: 0 }]);
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/sk-live|Секретный/);
    warn.mockRestore();
  });

  // Stage 27.20: the helper profile, the question to the helper, roles, personal data and the usage of the last 14 days.
  describe('the helper (stage 27.20)', () => {
    const profile = { name: 'Лумо', style: 'brief' as const, model: 'fast' as const, languages: ['ru' as const, 'kk' as const], instruction: 'Отвечай коротко', sources: { materials: false, courses: true, results: false }, roles: ['manager' as const], noPersonalData: true };
    const asker = (roles: string[]) => ({ id: authorId, organizationId: org, roles, firstName: 'Анна', lastName: 'Иванова' });
    const spy = () => { const run = jest.fn(async () => ({ text: 'ответ' })); return { run, provider: { id: 'test', configured: true, run } as unknown as AiProvider }; };

    it('keeps the profile with the settings, shows the counts of the sources, and falls back to the defaults', async () => {
      const ai = service();
      expect((await ai.settings(org)).profile).toMatchObject({ style: 'friendly', model: 'balanced', noPersonalData: true });
      await prisma.course.create({ data: { organizationId: org, title: 'Охрана труда', slug: `c-${randomUUID()}` } });
      const saved = await ai.saveSettings({ id: adminId, organizationId: org }, { ...settings, features: ['ask'], profile });
      expect(saved.profile).toEqual(profile);
      expect(saved.sources).toEqual({ materials: 0, courses: 1 });
      const kept = await ai.saveSettings({ id: adminId, organizationId: org }, { ...settings, features: ['ask'] });
      expect(kept.profile).toEqual(profile);
      await expect(ai.saveSettings({ id: adminId, organizationId: org }, { ...settings, profile: { ...profile, languages: [] } })).rejects.toThrow();
      await expect(ai.saveSettings({ id: adminId, organizationId: org }, { ...settings, profile: { ...profile, instruction: 'x'.repeat(2001) } })).rejects.toThrow();
    });

    it('answers only the roles the organization chose (an administrator always may) and passes the persona and the titles of the allowed sources', async () => {
      const { run, provider } = spy();
      const ai = service(provider);
      await prisma.course.create({ data: { organizationId: org, title: 'Охрана труда', slug: `c-${randomUUID()}` } });
      await ai.saveSettings({ id: adminId, organizationId: org }, { ...settings, features: ['ask'], profile });
      await expect(ai.ask(asker(['learner']), { text: 'Привет' })).rejects.toMatchObject({ status: 403 });
      expect(run).not.toHaveBeenCalled();
      expect(await ai.ask(asker(['manager']), { text: 'Что делать?' })).toEqual({ draft: true, text: 'ответ' });
      expect(await ai.ask(asker(['admin']), { text: 'Ещё вопрос' })).toEqual({ draft: true, text: 'ответ' });
      expect(run.mock.calls[0]?.[0]).toMatchObject({ feature: 'ask', persona: { name: 'Лумо', style: 'brief', model: 'fast', instruction: 'Отвечай коротко' }, context: 'course: Охрана труда' });
    });

    it('replaces mail, phones and the name of the asker before anything leaves the server, unless the organization allows it', async () => {
      const { run, provider } = spy();
      const ai = service(provider);
      await ai.saveSettings({ id: adminId, organizationId: org }, { ...settings, features: ['ask'], profile: { ...profile, roles: ['learner'] } });
      await ai.ask(asker(['learner']), { text: 'Я Анна Иванова, пишите на anna@example.com или +7 701 123 45 67', history: [{ role: 'user', text: 'Анна просила' }] });
      const sent = JSON.stringify(run.mock.calls[0]?.[0]);
      expect(sent).toContain('[email]');
      expect(sent).toContain('[phone]');
      expect(sent).toContain('[name]');
      expect(sent).not.toMatch(/anna@example|701 123|Анна|Иванова/);
      await ai.saveSettings({ id: adminId, organizationId: org }, { ...settings, features: ['ask'], profile: { ...profile, roles: ['learner'], noPersonalData: false } });
      await ai.ask(asker(['learner']), { text: 'Я Анна Иванова' });
      expect(JSON.stringify(run.mock.calls[1]?.[0])).toContain('Анна Иванова');
    });

    it('refuses the question when AI is off or the function is not allowed, and says not connected without a provider', async () => {
      const ai = service();
      await expect(ai.ask(asker(['admin']), { text: 'Привет' })).rejects.toMatchObject({ status: 403 });
      await ai.saveSettings({ id: adminId, organizationId: org }, { ...settings, features: ['translate'] });
      await expect(ai.ask(asker(['admin']), { text: 'Привет' })).rejects.toMatchObject({ status: 403 });
      await expect(service(new OffAiProvider()).ask(asker(['admin']), { text: 'Привет' })).rejects.toMatchObject({ status: 503 });
    });

    it('counts the requests of the last 14 days, one row per day, oldest first, without refused ones', async () => {
      const ai = service();
      await ai.saveSettings({ id: adminId, organizationId: org }, { ...settings, features: ['ask'], dailyUserLimit: 20 });
      await ai.ask(asker(['admin']), { text: 'Один' });
      await ai.ask(asker(['admin']), { text: 'Два' });
      await prisma.aiRequestLog.create({ data: { organizationId: org, userId: authorId, feature: 'ask', provider: 'test', outcome: 'refused' } });
      const usage = await ai.usage(org);
      expect(usage.days).toHaveLength(14);
      expect(usage.days.at(-1)).toEqual({ date: new Date().toISOString().slice(0, 10), count: 2 });
      expect(usage.days.slice(0, 13).every((day) => day.count === 0)).toBe(true);
    });
  });
});
