-- Stage 27.6: course prerequisites, strict lesson order, certificate validity and the source of an assignment.
ALTER TYPE "CertificateStatus" ADD VALUE IF NOT EXISTS 'expired';

ALTER TABLE "courses" ADD COLUMN "strict_order" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "courses" ADD COLUMN "cert_valid_months" INTEGER;
ALTER TABLE "courses" ADD CONSTRAINT "courses_cert_valid_months_check" CHECK ("cert_valid_months" IS NULL OR ("cert_valid_months" >= 1 AND "cert_valid_months" <= 120));

ALTER TABLE "certificates" ADD COLUMN "valid_until" TIMESTAMPTZ;
CREATE INDEX "certificates_organization_id_status_valid_until_idx" ON "certificates"("organization_id", "status", "valid_until");

ALTER TABLE "assignments" ADD COLUMN "source" TEXT NOT NULL DEFAULT 'manual';

CREATE TABLE "course_prerequisites" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" UUID NOT NULL,
  "course_id" UUID NOT NULL,
  "required_course_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "course_prerequisites_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "course_prerequisites_not_self_check" CHECK ("course_id" <> "required_course_id")
);
CREATE UNIQUE INDEX "course_prerequisites_course_id_required_course_id_key" ON "course_prerequisites"("course_id", "required_course_id");
CREATE INDEX "course_prerequisites_organization_id_course_id_idx" ON "course_prerequisites"("organization_id", "course_id");
CREATE INDEX "course_prerequisites_required_course_id_idx" ON "course_prerequisites"("required_course_id");
ALTER TABLE "course_prerequisites" ADD CONSTRAINT "course_prerequisites_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "course_prerequisites" ADD CONSTRAINT "course_prerequisites_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "course_prerequisites" ADD CONSTRAINT "course_prerequisites_required_course_id_fkey" FOREIGN KEY ("required_course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
