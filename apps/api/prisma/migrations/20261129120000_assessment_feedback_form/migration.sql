-- PR 544: the feedback form of a test, user templates of it and the employees' answers. Existing tests get no form; nothing is rewritten.
ALTER TABLE "assessments" ADD COLUMN "feedback" JSONB;

CREATE TABLE "assessment_feedback_templates" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT NOT NULL DEFAULT '',
  "form" JSONB NOT NULL,
  "created_by" UUID,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL,
  "deleted_at" TIMESTAMPTZ,
  CONSTRAINT "assessment_feedback_templates_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "assessment_feedback_templates_organization_id_deleted_at_name_idx" ON "assessment_feedback_templates"("organization_id", "deleted_at", "name");

CREATE TABLE "assessment_feedback_responses" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "assessment_id" UUID NOT NULL,
  "attempt_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "answers" JSONB NOT NULL,
  "form" JSONB NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "assessment_feedback_responses_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "assessment_feedback_responses_attempt_id_key" ON "assessment_feedback_responses"("attempt_id");
CREATE INDEX "assessment_feedback_responses_assessment_id_created_at_idx" ON "assessment_feedback_responses"("assessment_id", "created_at");
CREATE INDEX "assessment_feedback_responses_organization_id_user_id_idx" ON "assessment_feedback_responses"("organization_id", "user_id");
ALTER TABLE "assessment_feedback_responses" ADD CONSTRAINT "assessment_feedback_responses_assessment_id_fkey" FOREIGN KEY ("assessment_id") REFERENCES "assessments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "assessment_feedback_responses" ADD CONSTRAINT "assessment_feedback_responses_attempt_id_fkey" FOREIGN KEY ("attempt_id") REFERENCES "assessment_attempts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "assessment_feedback_responses" ADD CONSTRAINT "assessment_feedback_responses_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
