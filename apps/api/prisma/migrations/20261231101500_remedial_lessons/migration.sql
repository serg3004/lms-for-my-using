-- Plan 28.11 (1): a lesson after a mistake, then a repeat of the test or the check.
ALTER TYPE "LongreadAssignmentSource" ADD VALUE IF NOT EXISTS 'remedial';

ALTER TABLE "assessments" ADD COLUMN "remedial" JSONB;
ALTER TABLE "checklists"
  ADD COLUMN "remedial_longread_id" UUID,
  ADD COLUMN "remedial_due_days" INTEGER NOT NULL DEFAULT 7,
  ADD COLUMN "remedial_recheck" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "checklist_items" ADD COLUMN "remedial_longread_id" UUID;

CREATE TABLE "remediations" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "longread_id" UUID NOT NULL,
  "assessment_id" UUID,
  "checklist_id" UUID,
  "source_id" UUID NOT NULL,
  "recheck" BOOLEAN NOT NULL DEFAULT true,
  "read_at" TIMESTAMPTZ,
  "rechecked_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "remediations_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "remediations_source_id_longread_id_key" ON "remediations"("source_id", "longread_id");
CREATE INDEX "remediations_organization_id_user_id_longread_id_read_at_idx" ON "remediations"("organization_id", "user_id", "longread_id", "read_at");
ALTER TABLE "remediations" ADD CONSTRAINT "remediations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
