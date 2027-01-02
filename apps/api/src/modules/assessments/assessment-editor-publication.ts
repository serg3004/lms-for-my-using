import type { Prisma } from '@prisma/client';

import { frozenAssessmentQuestionSchema } from '../../common/assessment-frozen.js';
import { stableJson } from '../../common/stable-json.js';
import { refreshPublishedAssessmentExercises } from '../longreads/public.js';
import { liveQuestions, type TestKey } from './assessment-editor-questions.js';
import { assessmentRevisionQuestionSelect } from './assessments.selects.js';
import type { SaveAssessmentEditorInput } from './assessments.schemas.js';

export type PreviousQuestion = Prisma.AssessmentQuestionGetPayload<{ select: typeof assessmentRevisionQuestionSelect & { bankEntryId: true } }>;
type RevisionQuestion = Prisma.AssessmentQuestionGetPayload<{ select: typeof assessmentRevisionQuestionSelect }>;
export type Publication = {
  key: TestKey; input: SaveAssessmentEditorInput; actorId: string | undefined;
  previousQuestions: PreviousQuestion[]; changedSettings: string[]; previousStatus: string; status: string;
};

const titled = ({ id, title }: { id: string; title: string }) => ({ id, title });

function questionChanges(previous: PreviousQuestion[], questions: RevisionQuestion[]) {
  const byId = new Map(questions.map((question) => [question.id, question]));
  const previousById = new Map(previous.map((question) => [question.id, { ...question, bankEntryId: undefined }]));
  const added = questions.filter((question) => !previousById.has(question.id)).map(titled);
  const modified = questions.filter((question) => {
    const before = previousById.get(question.id);
    return before && stableJson(before) !== stableJson(question);
  }).map(titled);
  const archived = previous.filter((question) => !byId.has(question.id)).map(titled);
  return { byId, added, modified, archived };
}

/** Longread lessons that show a question of this test get its new text; a removed question leaves its block. */
async function refreshExercises({ key, input, actorId }: Publication, byId: Map<string, RevisionQuestion>) {
  const { tx, id, organizationId } = key;
  if (input.action !== 'publish') return;
  const placements = await tx.assessmentPlacement.findMany({
    where: { assessmentId: id, organizationId, deletedAt: null, longreadBlockId: { not: null } },
    select: { lessonId: true, longreadId: true, longreadBlockId: true },
  });
  if (!placements.length) return;
  const { title, passingScore, maxAttempts } = input.content.settings;
  const assessment = { id, title, passingScore, maxAttempts };
  const lessons = [...new Set(placements.flatMap(({ lessonId }) => lessonId ? [lessonId] : []))];
  const blocks = new Set(placements.map(({ longreadBlockId }) => longreadBlockId));
  const longreadIds = [...new Set(placements.flatMap(({ longreadId }) => longreadId ? [longreadId] : []))];
  await refreshPublishedAssessmentExercises(tx, organizationId, lessons, (old, blockId) => {
    if (old.assessment.id !== id || !blocks.has(blockId)) return old;
    const question = byId.get(old.id);
    return question ? frozenAssessmentQuestionSchema.parse({ ...question, points: old.points, assessment }) : null;
  }, actorId, longreadIds);
}

/** What a change of a published test leaves behind: refreshed exercises and a journal line listing what changed. */
export async function recordPublication(publication: Publication) {
  const { key, input, actorId, previousQuestions, changedSettings, previousStatus, status } = publication;
  const { tx, id, organizationId } = key;
  const questions = await tx.assessmentQuestion.findMany({ where: liveQuestions(key), select: assessmentRevisionQuestionSelect });
  const { byId, added, modified, archived } = questionChanges(previousQuestions, questions);
  await refreshExercises(publication, byId);
  await tx.auditLog.create({ data: {
    organizationId, actorId, action: `assessment.editor.${input.action}`, targetType: 'assessment', targetId: id,
    summary: input.content.settings.title,
    metadata: { revision: input.revision, changedSettings, added, modified, archived, previousStatus, status },
  } });
}
