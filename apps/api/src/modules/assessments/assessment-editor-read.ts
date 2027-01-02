import { NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import { validateQuestionDefinition } from '../../common/assessment-question-definition.js';
import type { PrismaService } from '../../database/prisma.service.js';
import { assessmentSelect } from './assessments.selects.js';
import { assessmentEditorContentSchema } from './assessments.schemas.js';

const editorSelect = (organizationId: string) => ({
  ...assessmentSelect,
  editorDraft: true,
  attempts: { where: { deletedAt: null }, take: 1, select: { id: true } },
  questions: {
    where: { organizationId, deletedAt: null, bankSampleCandidate: false },
    orderBy: [{ order: 'asc' }, { id: 'asc' }],
    select: {
      id: true, bankEntryId: true, type: true, title: true, text: true, imageUrl: true, material: true, points: true, definition: true, scoringMode: true, correctFeedback: true, incorrectFeedback: true,
      options: {
        where: { organizationId, deletedAt: null },
        orderBy: [{ order: 'asc' }, { id: 'asc' }],
        select: { id: true, text: true, imageUrl: true, material: true, isCorrect: true },
      },
    },
  },
  placements: {
    where: { organizationId, deletedAt: null, course: { deletedAt: null } },
    select: { id: true, longreadBlockId: true, course: { select: { title: true } }, lesson: { select: { title: true } } },
  },
  standaloneAssignments: {
    where: { organizationId, user: { deletedAt: null } },
    select: { userId: true, dueAt: true, user: { select: { firstName: true, lastName: true } } },
    orderBy: { dueAt: 'asc' },
  },
} satisfies Prisma.AssessmentSelect);

/** The test as its editor opens it: the saved settings, the draft with bank questions kept current, and where it is used. */
export async function readAssessmentEditor(prisma: PrismaService, id: string, organizationId: string) {
  const record = await prisma.assessment.findFirst({
    where: { id, organizationId, deletedAt: null },
    select: editorSelect(organizationId),
  });
  if (!record) throw new NotFoundException('Assessment not found');
  const { editorDraft, questions, placements, standaloneAssignments, attempts, ...assessment } = record;
  const draft = editorDraft == null ? null : assessmentEditorContentSchema.parse(editorDraft);
  if (draft) {
    const linked = new Map(questions.filter((question) => question.bankEntryId).map((question) => [question.id, question]));
    draft.questions = draft.questions.map((question) => {
      const source = linked.get(question.id);
      return source ? { ...source, points: question.points, definition: validateQuestionDefinition(source.type, source.definition) } : question;
    });
  }
  return { assessment, draft, questions, placements, assignments: standaloneAssignments, hasAttempts: !!attempts?.length };
}
