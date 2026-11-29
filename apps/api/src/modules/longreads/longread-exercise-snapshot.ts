import { frozenAssessmentQuestionSchema } from '../../common/assessment-frozen.js';
import { Prisma } from '@prisma/client';
import { exerciseContentSchema, type ExerciseContent } from '@lms/shared/longread-exercises';
import { validateQuestionDefinition, publicQuestionDefinition } from '../../common/assessment-question-definition.js';
import { seededShuffle } from '../../common/seeded-shuffle.js';
import type { SnapshotChapter, SnapshotBlock, PublishRefusal } from './longread-publish-check.js';

export type FrozenQuestion = import('../../common/assessment-frozen.js').FrozenAssessmentQuestion;
export type ExerciseSnapshotBlock = SnapshotBlock & { id: string; question: FrozenQuestion; content: ExerciseContent };

export function visibleExercises(chapters: SnapshotChapter[]): ExerciseSnapshotBlock[] {
  return chapters.filter((chapter) => !chapter.hidden).flatMap((chapter) => chapter.blocks.filter((block) => !block.hidden && block.type === 'exercise' && block.id && block.question) as ExerciseSnapshotBlock[]);
}
export function publicExerciseQuestion(question: FrozenQuestion, seed: string) {
  return { id: question.id, type: question.type, title: question.title, text: question.text, imageUrl: question.imageUrl, material: question.material, points: question.points,
    scoringMode: question.scoringMode, assessment: question.assessment,
    options: question.definition ? [] : seededShuffle(question.options.map(({ id, text, imageUrl, material }) => ({ id, text, imageUrl, material })), `${seed}:options`),
    ...(question.definition ? { definition: publicQuestionDefinition(question.definition, seed) } : {}) };
}
/** Resolve references under the publication transaction. Only version snapshots contain answer keys. */
/** Which tests may serve as the exercises of a document: those of the longread, and (older data) those of its lesson. */
export type ExerciseScope = { lessonId: string | null; longreadId: string | null };
export async function captureExerciseQuestions(db: Pick<Prisma.TransactionClient, '$queryRaw'>, scope: ExerciseScope, organizationId: string, chapters: SnapshotChapter[]) {
  const { lessonId, longreadId } = scope;
  const blocks = chapters.flatMap((chapter) => chapter.blocks.filter((block) => block.type === 'exercise'));
  const ids = blocks.flatMap((block) => { const value = exerciseContentSchema.safeParse(block.content); return value.success && value.data.questionId ? [value.data.questionId] : []; });
  // One PostgreSQL statement supplies one MVCC snapshot, including keys/options/parent settings.
  // Independent ORM relation reads could straddle a concurrent edit through the ordinary test API.
  const captured = ids.length ? await db.$queryRaw<{ question: FrozenQuestion; lessonId: string | null; longreadId: string | null; placements: { blockId: string; active: boolean }[] }[]>(Prisma.sql`
    SELECT jsonb_build_object(
      'id', q.id, 'type', q.type, 'title', q.title, 'text', q.text, 'imageUrl', q.image_url, 'material', q.material,
      'order', q."order", 'points', q.points, 'scoringMode', q.scoring_mode, 'definition', q.definition,
      'options', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', o.id, 'text', o.text, 'imageUrl', o.image_url, 'material', o.material,
        'isCorrect', o.is_correct, 'order', o."order") ORDER BY o."order", o.id)
        FROM assessment_answer_options o WHERE o.question_id = q.id AND o.organization_id = ${organizationId}::uuid AND o.deleted_at IS NULL), '[]'::jsonb),
      'assessment', jsonb_build_object('id', a.id, 'title', a.title, 'passingScore', a.passing_score, 'maxAttempts', a.max_attempts)
    ) AS question, a.lesson_id AS "lessonId", a.longread_id AS "longreadId",
    COALESCE((SELECT jsonb_agg(jsonb_build_object('blockId', p.longread_block_id, 'active', p.deleted_at IS NULL))
      FROM assessment_placements p WHERE p.assessment_id = a.id AND p.organization_id = a.organization_id
        AND (p.longread_id = ${longreadId}::uuid OR p.lesson_id = ${lessonId}::uuid) AND p.longread_block_id IS NOT NULL), '[]'::jsonb) AS placements
    FROM assessment_questions q JOIN assessments a ON a.id = q.assessment_id
    WHERE q.id IN (${Prisma.join([...new Set(ids)].map((id) => Prisma.sql`${id}::uuid`))})
      AND q.organization_id = ${organizationId}::uuid AND q.deleted_at IS NULL
      AND a.organization_id = ${organizationId}::uuid AND a.deleted_at IS NULL
  `) : [];
  const byId = new Map(captured.map((row) => [row.question.id, row]));
  const reasons: PublishRefusal[] = [];
  const result = chapters.map((chapter) => ({ ...chapter, blocks: chapter.blocks.map((block, blockIndex) => {
    if (block.type !== 'exercise') return block;
    const parsed = exerciseContentSchema.safeParse(block.content);
    const row = parsed.success && parsed.data.questionId ? byId.get(parsed.data.questionId) : null;
    const placement = row?.placements.find((candidate) => candidate.blockId === block.id);
    const source = (placement ? placement.active : (longreadId !== null && row?.longreadId === longreadId) || (lessonId !== null && row?.lessonId === lessonId)) ? row?.question : null;
    try {
      if (!parsed.success || !source || !block.id) throw new Error('Missing exercise question');
      const definition = validateQuestionDefinition(source.type, source.definition);
      if (!definition && (source.options.length < 2 || !source.options.some((option) => option.isCorrect) || source.type !== 'multiple_choice' && source.options.filter((option) => option.isCorrect).length !== 1)) throw new Error('Invalid choice answer key');
      const question: FrozenQuestion = frozenAssessmentQuestionSchema.parse({ ...source, definition, points: parsed.data.weight });
      return { ...block, content: parsed.data, question };
    } catch {
      reasons.push({ code: 'question_unavailable', message: 'Exercise requires a valid question linked to this longread or block', chapter: chapter.title, blockIndex });
      return block;
    }
  }) }));
  const totals = new Map<string, number>();
  for (const block of visibleExercises(result)) {
    if (block.content.mode !== 'graded') continue;
    const id = block.question.assessment.id; totals.set(id, (totals.get(id) ?? 0) + block.question.points);
  }
  if ([...totals.values()].some((total) => total > 2147483647)) reasons.push({ code: 'invalid_block', message: 'Total graded exercise weight exceeds storage limit' });
  return { chapters: result, reasons };
}
