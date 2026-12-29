-- Stage 28.11, part 4: two new question types, question topics, retake of mistakes only, time per question and page leaves.
-- Additive only: stored questions, answers and grades keep their values.
ALTER TYPE "AssessmentQuestionType" ADD VALUE 'hotspot';
ALTER TYPE "AssessmentQuestionType" ADD VALUE 'numeric';

ALTER TABLE "assessment_questions" ADD COLUMN "topic" TEXT;

ALTER TABLE "assessment_attempts"
  ADD COLUMN "carried_answers" JSONB,
  ADD COLUMN "question_started_at" TIMESTAMPTZ,
  ADD COLUMN "page_leaves" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "away_seconds" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "assessment_attempt_answers" ADD COLUMN "timed_out" BOOLEAN NOT NULL DEFAULT false;

-- An answer holds exactly one format; a question whose time ran out holds none.
ALTER TABLE "assessment_attempt_answers"
  DROP CONSTRAINT "assessment_attempt_answers_selection_check",
  ADD CONSTRAINT "assessment_attempt_answers_selection_check" CHECK (
    num_nonnulls("selected_option_id", "selected_option_ids", "response") = CASE WHEN "timed_out" THEN 0 ELSE 1 END
    AND ("response" IS NULL OR (
      jsonb_typeof("response") = 'object'
      AND "response" ? 'type'
      AND "response" ->> 'type' IN ('true_false', 'matching', 'ordering', 'fill_blank', 'short_answer', 'image_drop', 'card_sort', 'hotspot', 'numeric')
    ))
  );
