/// <reference types="jest" />
import { randomUUID } from 'node:crypto';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { AssessmentCoEditingService, PRESENCE_WINDOW_MS } from '../modules/assessments/assessment-co-editing.service.js';
import { queryAssessmentLibrary } from '../modules/assessments/assessment-library.query.js';
import { assessmentLibrarySchema } from '../modules/assessments/assessments.schemas.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

describe('co-editing of a test — database', () => {
  const prisma = new PrismaService(), service = new AssessmentCoEditingService(prisma);
  let databaseReady = false;
  let org: string, testId: string;
  type Person = { id: string; organizationId: string; roles: string[] };
  let admin: Person, author: Person, colleague: Person, other: Person, manager: Person;
  async function person(role: 'admin' | 'instructor' | 'manager', name: string): Promise<Person> {
    const user = await prisma.user.create({ data: { organizationId: org, email: `${randomUUID()}@example.test`, firstName: name, lastName: 'Editor', passwordHash: 'unused' } });
    await prisma.membership.create({ data: { organizationId: org, userId: user.id, role } });
    return { id: user.id, organizationId: org, roles: [role] };
  }
  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, { allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true' });
    await prisma.$connect(); databaseReady = true;
  });
  afterAll(() => prisma.$disconnect());
  beforeEach(async () => {
    org = (await prisma.organization.create({ data: { name: 'Co-edit', slug: `co-edit-${randomUUID()}` } })).id;
    admin = await person('admin', 'Admin'); author = await person('instructor', 'Author'); colleague = await person('instructor', 'Colleague');
    other = await person('instructor', 'Other'); manager = await person('manager', 'Manager');
    testId = (await prisma.assessment.create({ data: { organizationId: org, title: 'Safety', slug: `safety-${randomUUID()}`, createdBy: author.id } })).id;
  });
  afterEach(async () => {
    if (!databaseReady || !org) return;
    await prisma.assessmentEditorPresence.deleteMany({ where: { organizationId: org } });
    await prisma.assessment.deleteMany({ where: { organizationId: org } });
    await prisma.membership.deleteMany({ where: { organizationId: org } });
    await prisma.user.deleteMany({ where: { organizationId: org } });
    await prisma.organization.deleteMany({ where: { id: org } });
  });

  it('shows a second author who has the test open and forgets them when the window passes or they leave', async () => {
    expect(await service.touchPresence(testId, author)).toEqual({ editors: [] });
    const seen = await service.touchPresence(testId, colleague);
    expect(seen.editors).toEqual([expect.objectContaining({ userId: author.id, name: 'Editor Author' })]);
    await prisma.assessmentEditorPresence.update({ where: { assessmentId_userId: { assessmentId: testId, userId: author.id } },
      data: { lastSeenAt: new Date(Date.now() - PRESENCE_WINDOW_MS - 5_000) } });
    expect((await service.touchPresence(testId, colleague)).editors).toEqual([]);
    await service.touchPresence(testId, author);
    await service.leave(testId, author);
    expect((await service.touchPresence(testId, colleague)).editors).toEqual([]);
  });

  it('does not show presence across organizations or for a missing test', async () => {
    await expect(service.touchPresence(randomUUID(), author)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.touchPresence(testId, { ...author, organizationId: randomUUID() })).rejects.toBeInstanceOf(NotFoundException);
  });

  it('lets only the author or the administrator name co-authors, and only instructors', async () => {
    await expect(service.setCoAuthors(testId, colleague, { userIds: [other.id] })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.setCoAuthors(testId, author, { userIds: [manager.id] })).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.setCoAuthors(testId, author, { userIds: [randomUUID()] })).rejects.toBeInstanceOf(NotFoundException);
    expect((await service.setCoAuthors(testId, author, { userIds: [colleague.id, colleague.id] })).users).toEqual([{ id: colleague.id, name: 'Editor Colleague' }]);
    expect(await service.isCoAuthor(testId, org, colleague.id)).toBe(true);
    expect(await service.isCoAuthor(testId, org, other.id)).toBe(false);
    expect(await service.isCoAuthor(testId, randomUUID(), colleague.id)).toBe(false);
    await expect(service.getCoAuthors(testId, colleague)).rejects.toBeInstanceOf(ForbiddenException);
    expect((await service.setCoAuthors(testId, admin, { userIds: [] })).users).toEqual([]);
    expect(await service.isCoAuthor(testId, org, colleague.id)).toBe(false);
  });

  it('puts the test into the library of its co-author only, although it belongs to no course of theirs', async () => {
    const query = assessmentLibrarySchema.parse({});
    const ids = async (user: Person) => (await queryAssessmentLibrary(prisma, { organizationId: org, actorId: user.id, courseScoped: true }, query)).items.map((item: { id: string }) => item.id);
    expect(await ids(colleague)).toEqual([]);
    await service.setCoAuthors(testId, author, { userIds: [colleague.id] });
    expect(await ids(colleague)).toEqual([testId]);
    expect(await ids(other)).toEqual([]);
  });
});
