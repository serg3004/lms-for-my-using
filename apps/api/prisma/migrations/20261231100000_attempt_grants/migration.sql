-- Stage 28.10: an extra attempt of a test for one person.
CREATE TABLE "assessment_attempt_grants" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "assessment_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "granted_by" UUID NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "assessment_attempt_grants_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "assessment_attempt_grants_organization_id_user_id_assessmen_idx" ON "assessment_attempt_grants"("organization_id", "user_id", "assessment_id");
ALTER TABLE "assessment_attempt_grants" ADD CONSTRAINT "assessment_attempt_grants_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "assessment_attempt_grants" ADD CONSTRAINT "assessment_attempt_grants_assessment_id_fkey" FOREIGN KEY ("assessment_id") REFERENCES "assessments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "assessment_attempt_grants" ADD CONSTRAINT "assessment_attempt_grants_user_id_organization_id_fkey" FOREIGN KEY ("user_id", "organization_id") REFERENCES "users"("id", "organization_id") ON DELETE CASCADE ON UPDATE CASCADE;
