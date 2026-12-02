CREATE TYPE "LongreadAssignmentSource" AS ENUM ('manual', 'rule', 'catalog');
CREATE TYPE "LongreadRuleTarget" AS ENUM ('department', 'group', 'role');

ALTER TABLE "longread_assignments"
  ADD COLUMN "source" "LongreadAssignmentSource" NOT NULL DEFAULT 'manual';

ALTER TABLE "longreads"
  ADD COLUMN "catalog_listed" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "catalog_description" TEXT,
  ADD COLUMN "catalog_cover_url" TEXT,
  ADD COLUMN "catalog_due_days" INTEGER NOT NULL DEFAULT 30,
  ADD CONSTRAINT "longreads_catalog_due_days_check" CHECK ("catalog_due_days" BETWEEN 1 AND 3650);

CREATE INDEX "longreads_organization_id_catalog_listed_deleted_at_idx"
  ON "longreads" ("organization_id", "catalog_listed", "deleted_at");

CREATE TABLE "longread_assignment_rules" (
  "id" UUID PRIMARY KEY,
  "longread_id" UUID NOT NULL REFERENCES "longreads"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "created_by" UUID REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "target" "LongreadRuleTarget" NOT NULL,
  "target_id" TEXT NOT NULL,
  "due_days" INTEGER NOT NULL CHECK ("due_days" BETWEEN 1 AND 3650),
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX "longread_assignment_rules_enabled_id_idx"
  ON "longread_assignment_rules" ("enabled", "id");
CREATE INDEX "longread_assignment_rules_longread_id_created_at_idx"
  ON "longread_assignment_rules" ("longread_id", "created_at");
CREATE INDEX "longread_assignment_rules_created_by_idx"
  ON "longread_assignment_rules" ("created_by");

CREATE TABLE "longread_assignment_rule_runs" (
  "rule_id" UUID NOT NULL REFERENCES "longread_assignment_rules"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "assigned_at" TIMESTAMPTZ NOT NULL,
  PRIMARY KEY ("rule_id", "user_id")
);

CREATE INDEX "longread_assignment_rule_runs_rule_id_assigned_at_user_id_idx"
  ON "longread_assignment_rule_runs" ("rule_id", "assigned_at", "user_id");
CREATE INDEX "longread_assignment_rule_runs_user_id_idx"
  ON "longread_assignment_rule_runs" ("user_id");
