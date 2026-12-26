-- Stage 28.5: practical work of a lesson waiting for a reviewer.
-- CreateTable
CREATE TABLE "work_submissions" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "course_id" UUID NOT NULL,
    "lesson_id" UUID,
    "user_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "text" TEXT,
    "file_key" TEXT,
    "file_name" TEXT,
    "file_mime_type" TEXT,
    "status" TEXT NOT NULL DEFAULT 'new',
    "score" INTEGER,
    "comment" TEXT,
    "reviewed_by_id" UUID,
    "reviewed_at" TIMESTAMPTZ,
    "submitted_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

CONSTRAINT "work_submissions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "work_submissions_organization_id_status_created_at_idx" ON "work_submissions"("organization_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "work_submissions_organization_id_user_id_lesson_id_idx" ON "work_submissions"("organization_id", "user_id", "lesson_id");

-- CreateIndex
CREATE INDEX "work_submissions_course_id_idx" ON "work_submissions"("course_id");

-- CreateIndex
CREATE INDEX "work_submissions_lesson_id_idx" ON "work_submissions"("lesson_id");

-- AddForeignKey
ALTER TABLE "work_submissions" ADD CONSTRAINT "work_submissions_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_submissions" ADD CONSTRAINT "work_submissions_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_submissions" ADD CONSTRAINT "work_submissions_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_submissions" ADD CONSTRAINT "work_submissions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
