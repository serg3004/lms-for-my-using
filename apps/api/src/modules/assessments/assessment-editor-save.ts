import { surveyQuestionTypes } from '@lms/shared/assessment-question-types';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { stableJson } from '../../common/stable-json.js';
import { assertModeAllowed, validateLimits, validatePresentationTimer } from './assessment-checks.js';
import { recordPublication } from './assessment-editor-publication.js';
import { liveQuestions, writeQuestions, type TestKey } from './assessment-editor-questions.js';
import { assessmentRevisionQuestionSelect, assessmentSelect } from './assessments.selects.js';
import type { SaveAssessmentEditorInput } from './assessments.schemas.js';

type Current = Prisma.AssessmentGetPayload<{ select: typeof assessmentSelect }>;
type Content = SaveAssessmentEditorInput['content'];

/** What the editor may send: a survey has no right answers, so only a graded test needs a correct option before it is published. */
function assertContent(content: Content, action: SaveAssessmentEditorInput['action'], mode: 'graded' | 'survey', current: Current) {
  if (mode === 'survey' && content.questions.some((question) => !surveyQuestionTypes.includes(question.type))) {
    throw new BadRequestException('A survey offers choice and text questions only');
  }
  if (action === 'publish' && mode === 'graded') {
    const missing = content.questions.filter((question) => {
      const correct = question.options.filter((option) => option.isCorrect).length;
      return !question.definition && (correct === 0 || (question.type !== 'multiple_choice' && correct !== 1));
    });
    if (missing.length) throw new BadRequestException(missing.map((question) => question.title).join(', '));
  }
  if (action === 'publish' && !content.questions.length && !current.bankSampleSize) {
    throw new BadRequestException('Cannot publish assessment: it has no questions');
  }
}

async function loadCurrent({ tx, id, organizationId }: TestKey) {
  await tx.$queryRaw`SELECT id FROM assessments WHERE id = ${id}::uuid AND organization_id = ${organizationId}::uuid FOR UPDATE`;
  const current = await tx.assessment.findFirst({ where: { id, organizationId, deletedAt: null }, select: assessmentSelect });
  if (!current) throw new NotFoundException('Assessment not found');
  return current;
}

function assertSavable(input: SaveAssessmentEditorInput, current: Current) {
  const { content, confirmPublished, revision } = input;
  if (current.updatedAt.toISOString() !== revision) throw new ConflictException('Assessment was changed by another editor');
  if (current.status === 'published' && !confirmPublished) throw new ConflictException('Confirm changes to the published assessment');

  validateLimits(content.settings, current);
  validatePresentationTimer(content.settings.presentation ?? current.presentation, content.settings.timeLimitMinutes);
}

/** A published test keeps what learners see; the changes wait in the draft until they are published. */
async function keepAsDraft({ tx, id, organizationId }: TestKey, current: Current, input: SaveAssessmentEditorInput, actorId: string | undefined) {
  const { content, action, revision } = input;
  const result = await tx.assessment.update({
    where: { id, organizationId, deletedAt: null },
    data: { updatedAt: nextStamp(current), editorDraft: content, ...(action === 'archive' ? { status: 'archived' } : {}) },
    select: { updatedAt: true, status: true },
  });
  if (action === 'archive') await tx.auditLog.create({ data: {
    organizationId, actorId, action: 'assessment.editor.archive', targetType: 'assessment', targetId: id,
    summary: current.title, metadata: { revision },
  } });
  return result;
}

const nextStamp = (current: Current) => new Date(Math.max(Date.now(), current.updatedAt.getTime() + 1));

const changedSettingsOf = (content: Content, current: Current) => Object.entries(content.settings).filter(([key, value]) =>
  value !== undefined && stableJson(value) !== stableJson(current[key as keyof typeof content.settings]),
).map(([key]) => key);

/** Publishing must not pull questions from under someone who is answering them right now. */
async function assertNobodyAnswering({ tx, id, organizationId }: TestKey, current: Current, publishingUnchanged: boolean) {
  const active = await tx.assessmentAttempt.findFirst({
    where: {
      assessmentId: id, organizationId, status: 'in_progress', longreadRevisionId: null, deletedAt: null,
      ...(publishingUnchanged ? { bankQuestionSnapshot: { equals: Prisma.DbNull } } : {}),
      ...(current.timeLimitMinutes ? { startedAt: { gt: new Date(Date.now() - current.timeLimitMinutes * 60_000) } } : {}),
    },
    select: { id: true },
  });
  if (active) throw new ConflictException('Cannot publish while an attempt is in progress');
}

async function questionsBefore(key: TestKey, tracksPublication: boolean) {
  const where = liveQuestions(key);
  const previousQuestions = tracksPublication ? await key.tx.assessmentQuestion.findMany({
    where, select: { ...assessmentRevisionQuestionSelect, bankEntryId: true },
  }) : [];
  const linked = tracksPublication ? previousQuestions : await key.tx.assessmentQuestion.findMany({
    where: { ...where, bankEntryId: { not: null } }, select: { id: true, bankEntryId: true },
  });
  return { previousQuestions, linkedIds: new Set(linked.filter((question) => question.bankEntryId).map((question) => question.id)) };
}

const statusAfter = (action: 'publish' | 'save' | 'archive' | 'draft', current: Current) =>
  action === 'save' ? current.status : ({ publish: 'published', archive: 'archived', draft: 'draft' } as const)[action];

/** Saves the editor inside one transaction, holding the test's row. */
export async function saveEditorIn(key: TestKey, input: SaveAssessmentEditorInput, actorId: string | undefined) {
  const { content, action } = input;
  const current = await loadCurrent(key);
  const mode = content.settings.mode ?? current.mode;
  await assertModeAllowed(key.tx, current, mode);
  assertContent(content, action, mode, current);
  assertSavable(input, current);
  const published = current.status === 'published';
  if (published && (action === 'save' || action === 'archive')) return keepAsDraft(key, current, input, actorId);

  const updatedAt = nextStamp(current);
  const changedSettings = changedSettingsOf(content, current);
  const tracksPublication = published || action === 'publish';
  if (tracksPublication) await assertNobodyAnswering(key, current, action === 'publish' && !changedSettings.length);
  const { previousQuestions, linkedIds } = await questionsBefore(key, tracksPublication);
  await writeQuestions(key, content.questions, linkedIds);
  const result = await key.tx.assessment.update({
    where: { id: key.id, organizationId: key.organizationId, deletedAt: null },
    data: { ...content.settings, updatedAt, status: statusAfter(action, current), editorDraft: Prisma.DbNull },
    select: { updatedAt: true, status: true },
  });
  if (tracksPublication) {
    await recordPublication({ key, input, actorId, previousQuestions, changedSettings, previousStatus: current.status, status: result.status });
  }
  return result;
}
