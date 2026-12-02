/// <reference types="jest" />

import { randomUUID } from 'node:crypto';

import { ForbiddenException, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../database/prisma.service.js';
import type { CurrentUser } from '../modules/auth/public.js';
import { CourseAccessPolicy } from '../modules/course-access/public.js';
import { LongreadEntityService } from '../modules/longreads/longread-entity.service.js';
import { LongreadTemplatesService } from '../modules/longreads/longread-templates.service.js';
import { LongreadsService } from '../modules/longreads/longreads.service.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

// PR 598 acceptance criteria, verified against real Postgres:
// - a longread made from a template is not linked to it: editing the longread does not change the template;
// - another organization does not see the templates of this one;
// - a template holds no results, progress or personal data, and no files or tests.
describe('longread templates (PR 598) — database', () => {
  let prisma: PrismaService, drafts: LongreadsService, entities: LongreadEntityService, templates: LongreadTemplatesService;
  let org: string, otherOrg: string, admin: CurrentUser, teacher: CurrentUser, otherTeacher: CurrentUser, foreignAdmin: CurrentUser;

  async function user(roles: CurrentUser['roles'], organizationId = org): Promise<CurrentUser> {
    const person = await prisma.user.create({ data: { organizationId, email: `${randomUUID()}@example.invalid`, passwordHash: 'unused', firstName: 'Tp', lastName: 'Secret' } });
    await prisma.membership.createMany({ data: roles.map((role) => ({ organizationId, userId: person.id, role })) });
    return { ...person, roles };
  }
  const paragraph = (text: string) => ({ type: 'paragraph', schemaVersion: 1, content: { runs: [{ text }] } });
  const settings = { readingOrder: 'free' as const, requiredChapters: 0, direction: 'ltr' as const, allowCopy: true, tableOfContents: 'expanded' as const };
  async function write(longreadId: string, organizationId: string, blocks: unknown[], actor: CurrentUser) {
    const draft = await drafts.getDraft({ longreadId }, organizationId);
    return drafts.saveDraft({ longreadId }, organizationId, { revision: draft.revision, settings, chapters: [{ id: draft.chapters[0]!.id, title: 'Intro', hidden: false, blocks }] } as never, actor.id);
  }
  const firstText = async (longreadId: string, organizationId: string) => JSON.stringify((await drafts.getDraft({ longreadId }, organizationId)).chapters[0]!.blocks[0]!.content);

  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, { allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true' });
    prisma = new PrismaService(); await prisma.$connect();
    drafts = new LongreadsService(prisma);
    const policy = new CourseAccessPolicy(prisma);
    entities = new LongreadEntityService(prisma, drafts, policy);
    templates = new LongreadTemplatesService(prisma, drafts, entities, policy);
  });
  afterAll(async () => { await prisma.$disconnect(); });
  beforeEach(async () => {
    org = (await prisma.organization.create({ data: { name: 'Tpl', slug: `tp-${randomUUID()}`, longreadEnabled: true } })).id;
    otherOrg = (await prisma.organization.create({ data: { name: 'Tpl other', slug: `tp-${randomUUID()}`, longreadEnabled: true } })).id;
    admin = await user(['admin']); teacher = await user(['instructor']); otherTeacher = await user(['instructor']); foreignAdmin = await user(['admin'], otherOrg);
  });
  afterEach(async () => {
    for (const where of [{ organizationId: org }, { organizationId: otherOrg }]) {
      await prisma.auditLog.deleteMany({ where }); await prisma.courseMaterial.deleteMany({ where }); await prisma.longreadTemplate.deleteMany({ where });
      await prisma.longreadDocument.updateMany({ where, data: { publishedRevisionId: null } }); await prisma.longreadRevision.deleteMany({ where });
      await prisma.longreadBlock.deleteMany({ where }); await prisma.longreadChapter.deleteMany({ where }); await prisma.longreadDocument.deleteMany({ where }); await prisma.longread.deleteMany({ where });
      await prisma.membership.deleteMany({ where }); await prisma.user.deleteMany({ where }); await prisma.organization.deleteMany({ where: { id: where.organizationId } });
    }
  });

  it('starts a longread from a ready-made template in the chosen language', async () => {
    const catalog = await templates.list(admin, 'en');
    expect(catalog.builtIn.map((item) => item.id)).toEqual(expect.arrayContaining(['builtin:instruction', 'builtin:regulation']));
    const content = await templates.resolve(admin, 'builtin:instruction', 'kk');
    const created = await entities.create(admin, 'From a ready-made template', null, content);
    const draft = await drafts.getDraft({ longreadId: created.id }, org);
    expect(draft.chapters.length).toBe(content.chapters.length);
    expect(draft.chapters.length).toBeGreaterThan(1);
    await expect(templates.resolve(admin, 'builtin:nope', 'ru')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('keeps a longread made from a template apart from the template', async () => {
    const source = await entities.create(admin, 'Source');
    await write(source.id, org, [paragraph('Original text')], admin);
    const saved = await templates.save(admin, source.id, { name: 'My template', language: 'ru' });
    const made = await entities.create(admin, 'Made', null, await templates.resolve(admin, saved.id, 'ru'));
    expect(await firstText(made.id, org)).toContain('Original text');
    await write(made.id, org, [paragraph('Changed in the copy')], admin);
    await write(source.id, org, [paragraph('Changed in the source')], admin);
    const again = await entities.create(admin, 'Again', null, await templates.resolve(admin, saved.id, 'ru'));
    expect(await firstText(again.id, org)).toContain('Original text');
    expect(await prisma.longreadTemplate.count({ where: { organizationId: org } })).toBe(1);
  });

  it('is not seen by another organization and cannot be used or deleted there', async () => {
    const source = await entities.create(admin, 'Source'); await write(source.id, org, [paragraph('Private')], admin);
    const saved = await templates.save(admin, source.id, { name: 'Ours' });
    expect((await templates.list(foreignAdmin, 'ru')).organization).toEqual([]);
    expect((await templates.list(admin, 'ru')).organization.map((item) => item.id)).toEqual([saved.id]);
    await expect(templates.resolve(foreignAdmin, saved.id, 'ru')).rejects.toBeInstanceOf(NotFoundException);
    await expect(templates.remove(foreignAdmin, saved.id)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('holds no files, tests, results or personal data', async () => {
    const source = await entities.create(teacher, 'With files');
    const document = await prisma.longreadDocument.findFirstOrThrow({ where: { longreadId: source.id }, select: { id: true } });
    const fileId = randomUUID();
    await prisma.courseMaterial.create({ data: { id: fileId, longreadDocumentId: document.id, organizationId: org, title: 'pic.png', fileName: 'pic.png', mimeType: 'image/png', sizeBytes: 10, slug: fileId, objectKey: `k/${fileId}`, scanStatus: 'available' } });
    await write(source.id, org, [paragraph('Text'), { type: 'image', schemaVersion: 1, content: { fileId, alt: 'x' } }], teacher);
    const saved = await templates.save(teacher, source.id, { name: 'Clean', language: 'en' });
    const row = await prisma.longreadTemplate.findUniqueOrThrow({ where: { id: saved.id } });
    const stored = JSON.stringify(row.content);
    expect(stored).not.toContain('fileId');
    expect(stored).not.toContain(fileId);
    for (const person of [teacher, admin]) { expect(stored).not.toContain(person.id); expect(stored).not.toContain(person.email); expect(stored).not.toContain('Secret'); }
    expect(Object.keys(row).sort()).toEqual(['chapterCount', 'content', 'createdAt', 'createdBy', 'deletedAt', 'description', 'id', 'name', 'organizationId', 'updatedAt']);
  });

  it('lets only an editor save and only the administrator or the author delete', async () => {
    const source = await entities.create(teacher, 'Teacher longread');
    await expect(templates.save(otherTeacher, source.id, { name: 'Nope' })).rejects.toBeInstanceOf(NotFoundException);
    const saved = await templates.save(teacher, source.id, { name: 'Teacher template' });
    await expect(templates.remove(otherTeacher, saved.id)).rejects.toBeInstanceOf(ForbiddenException);
    expect((await templates.list(teacher, 'ru')).organization[0]).toMatchObject({ canDelete: true });
    expect((await templates.list(otherTeacher, 'ru')).organization[0]).toMatchObject({ canDelete: false });
    await templates.remove(admin, saved.id);
    expect((await templates.list(teacher, 'ru')).organization).toEqual([]);
    await expect(templates.resolve(teacher, saved.id, 'ru')).rejects.toBeInstanceOf(NotFoundException);
  });
});
