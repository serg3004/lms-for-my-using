-- PR 542: co-authors of a test and a heartbeat of who has it open in the editor. Existing rows get no co-authors; nothing is rewritten.
ALTER TABLE "assessments" ADD COLUMN "co_author_ids" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[];

CREATE TABLE "assessment_editor_presence" (
  "assessment_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "last_seen_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "assessment_editor_presence_pkey" PRIMARY KEY ("assessment_id", "user_id")
);
CREATE INDEX "assessment_editor_presence_assessment_id_last_seen_at_idx" ON "assessment_editor_presence"("assessment_id", "last_seen_at");
ALTER TABLE "assessment_editor_presence" ADD CONSTRAINT "assessment_editor_presence_assessment_id_fkey" FOREIGN KEY ("assessment_id") REFERENCES "assessments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "assessment_editor_presence" ADD CONSTRAINT "assessment_editor_presence_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
