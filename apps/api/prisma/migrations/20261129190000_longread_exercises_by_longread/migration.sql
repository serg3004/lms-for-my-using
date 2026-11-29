-- PR 549: exercises of a longread belong to the longread itself, so a longread used in no course can have them.
-- Additive: the lesson and course links of tests and placements stay as they were.
ALTER TABLE "assessments" ADD COLUMN "longread_id" UUID;
ALTER TABLE "assessment_placements" ADD COLUMN "longread_id" UUID;

-- Repeatable backfill: an exercise test hangs on the lesson of a longread; that lesson is a placement of the longread.
UPDATE "assessments" a SET "longread_id" = p."longread_id"
  FROM "longread_placements" p
  WHERE a."is_longread_exercise" = true AND a."lesson_id" = p."lesson_id" AND a."longread_id" IS NULL;
UPDATE "assessment_placements" ap SET "longread_id" = p."longread_id"
  FROM "longread_placements" p
  WHERE ap."longread_block_id" IS NOT NULL AND ap."lesson_id" = p."lesson_id" AND ap."longread_id" IS NULL;

CREATE INDEX "assessments_longread_id_idx" ON "assessments"("longread_id");
CREATE INDEX "assessment_placements_longread_id_idx" ON "assessment_placements"("longread_id");
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_longread_id_fkey" FOREIGN KEY ("longread_id") REFERENCES "longreads"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "assessment_placements" ADD CONSTRAINT "assessment_placements_longread_id_fkey" FOREIGN KEY ("longread_id") REFERENCES "longreads"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Attempts are counted per place: the same person may answer one block of one
-- published revision in a standalone longread and in each course that uses it.
DROP INDEX "assessment_lr_sequence_key";
DROP INDEX "assessment_lr_request_key";
DROP INDEX "assessment_lr_result_key";
CREATE UNIQUE INDEX "assessment_lr_sequence_key" ON "assessment_attempts" ("user_id", "course_id", "longread_revision_id", "longread_block_id", "longread_sequence");
CREATE UNIQUE INDEX "assessment_lr_request_key" ON "assessment_attempts" ("user_id", "course_id", "longread_revision_id", "longread_block_id", "longread_request_id");
CREATE UNIQUE INDEX "assessment_lr_result_key" ON "assessment_attempts" ("user_id", "course_id", "longread_revision_id", "assessment_id", "longread_result_key");
-- NULL course_id (standalone place) is distinct for Postgres unique indexes, so it has its own partial indexes.
CREATE UNIQUE INDEX "assessment_lr_sequence_standalone_key" ON "assessment_attempts" ("user_id", "longread_revision_id", "longread_block_id", "longread_sequence") WHERE "course_id" IS NULL;
CREATE UNIQUE INDEX "assessment_lr_request_standalone_key" ON "assessment_attempts" ("user_id", "longread_revision_id", "longread_block_id", "longread_request_id") WHERE "course_id" IS NULL;
CREATE UNIQUE INDEX "assessment_lr_result_standalone_key" ON "assessment_attempts" ("user_id", "longread_revision_id", "assessment_id", "longread_result_key") WHERE "course_id" IS NULL;
