-- Plan 28.11 (9): number answers, follow-up questions and the signature of the checked person.
ALTER TABLE "checklist_items"
  ADD COLUMN "answer_kind" TEXT NOT NULL DEFAULT 'mark',
  ADD COLUMN "number_min" DOUBLE PRECISION,
  ADD COLUMN "number_max" DOUBLE PRECISION,
  ADD COLUMN "unit" TEXT,
  ADD COLUMN "note_question" TEXT;

ALTER TABLE "checklist_item_results" ADD COLUMN "number_value" DOUBLE PRECISION;

ALTER TABLE "checklists" ADD COLUMN "signature_required" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "checklist_instances"
  ADD COLUMN "signature" TEXT,
  ADD COLUMN "signer_name" TEXT,
  ADD COLUMN "signed_at" TIMESTAMPTZ;
