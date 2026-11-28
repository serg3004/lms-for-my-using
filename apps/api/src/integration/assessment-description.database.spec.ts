/// <reference types="jest" />
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../database/prisma.service.js';
import { assessmentFromDescription } from '../modules/assessments/assessment-description.js';
import { assessmentEditorContentSchema } from '../modules/assessments/assessments.schemas.js';
import { AssessmentsService } from '../modules/assessments/assessments.service.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

describe('versioned test description — database', () => {
  const prisma = new PrismaService(), papers = new AssessmentsService(prisma);
  let databaseReady = false;
  let org: string, testId: string;
  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, { allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true' });
    await prisma.$connect(); databaseReady = true;
  });
  afterAll(() => prisma.$disconnect());
  beforeEach(async () => {
    org = (await prisma.organization.create({ data: { name: 'Description', slug: `description-${randomUUID()}` } })).id;
    testId = (await prisma.assessment.create({ data: { organizationId: org, title: 'Safety', slug: `safety-${randomUUID()}` } })).id;
  });
  afterEach(async () => {
    if (!databaseReady || !org) return;
    await prisma.assessmentAnswerOption.deleteMany({ where: { organizationId: org } });
    await prisma.assessmentQuestion.deleteMany({ where: { organizationId: org } });
    await prisma.assessment.deleteMany({ where: { organizationId: org } });
    await prisma.organization.deleteMany({ where: { id: org } });
  });

  it('describes a saved test, and the description gives back the content that was saved', async () => {
    const editor = await papers.getEditor(testId, org);
    const content = assessmentEditorContentSchema.parse({
      settings: { ...editor.assessment, title: 'Safety rules', policy: editor.assessment.policy ?? undefined },
      questions: [
        { id: randomUUID(), type: 'single_choice', title: 'Pick one', text: null, imageUrl: null, points: 2, scoringMode: 'all_or_nothing', definition: null,
          options: [{ id: randomUUID(), text: 'Yes', imageUrl: null, isCorrect: true }, { id: randomUUID(), text: 'No', imageUrl: null, isCorrect: false }] },
        { id: randomUUID(), type: 'true_false', title: 'True?', text: null, imageUrl: null, points: 1, scoringMode: 'all_or_nothing', definition: { type: 'true_false', correctAnswer: true }, options: [] },
      ],
    });
    await papers.saveEditor(testId, org, { revision: editor.assessment.updatedAt.toISOString(), action: 'save', confirmPublished: false, content });
    const description = await papers.getDescription(testId, org);
    expect(description).toMatchObject({ format: 'lms.assessment', version: 1, export: { enabled: false, profiles: [] }, settings: { title: 'Safety rules' } });
    const restored = assessmentFromDescription(JSON.parse(JSON.stringify(description)));
    expect(restored.questions.map(({ id, type, title, points }) => ({ id, type, title, points })))
      .toEqual(content.questions.map(({ id, type, title, points }) => ({ id, type, title, points })));
    expect(restored.questions[0]!.options.map(({ id, text, isCorrect }) => ({ id, text, isCorrect })))
      .toEqual(content.questions[0]!.options.map(({ id, text, isCorrect }) => ({ id, text, isCorrect })));
    expect(restored.questions[1]!.definition).toEqual({ type: 'true_false', correctAnswer: true });
  });
});
