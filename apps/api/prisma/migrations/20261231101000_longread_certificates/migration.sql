-- Stage 28.11: a certificate for a standalone longread. A certificate belongs to a course or to a longread.
ALTER TABLE "certificates" ALTER COLUMN "course_id" DROP NOT NULL;
ALTER TABLE "certificates" ADD COLUMN "longread_id" UUID;
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_longread_id_fkey" FOREIGN KEY ("longread_id") REFERENCES "longreads"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_course_or_longread" CHECK (("course_id" IS NULL) <> ("longread_id" IS NULL));
CREATE UNIQUE INDEX "certificates_organization_id_longread_id_user_id_key" ON "certificates"("organization_id", "longread_id", "user_id");
CREATE INDEX "certificates_longread_id_idx" ON "certificates"("longread_id");
