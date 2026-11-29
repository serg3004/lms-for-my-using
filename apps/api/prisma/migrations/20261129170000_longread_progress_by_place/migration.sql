-- PR 548: longread progress by place. Additive: the course progress (`progress`) is not changed.
ALTER TABLE "longread_placements" ADD COLUMN "read_again" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "longread_readings" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "longread_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "status" "ProgressStatus" NOT NULL DEFAULT 'in_progress',
    "score" INTEGER,
    "completed_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "longread_reading_state" JSONB NOT NULL DEFAULT '{}',
    "longread_revision_id" UUID,
    CONSTRAINT "longread_readings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "longread_progress_resets" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "longread_id" UUID NOT NULL,
    "course_id" UUID,
    "user_id" UUID NOT NULL,
    "reset_by" UUID,
    "previous" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "longread_progress_resets_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "longread_readings_longread_id_user_id_key" ON "longread_readings"("longread_id", "user_id");
CREATE INDEX "longread_readings_organization_id_status_idx" ON "longread_readings"("organization_id", "status");
CREATE INDEX "longread_readings_user_id_idx" ON "longread_readings"("user_id");
CREATE INDEX "longread_progress_resets_organization_id_longread_id_user_i_idx" ON "longread_progress_resets"("organization_id", "longread_id", "user_id");

ALTER TABLE "longread_readings" ADD CONSTRAINT "longread_readings_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "longread_readings" ADD CONSTRAINT "longread_readings_longread_id_fkey" FOREIGN KEY ("longread_id") REFERENCES "longreads"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "longread_readings" ADD CONSTRAINT "longread_readings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "longread_readings" ADD CONSTRAINT "longread_readings_longread_revision_id_fkey" FOREIGN KEY ("longread_revision_id") REFERENCES "longread_revisions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "longread_progress_resets" ADD CONSTRAINT "longread_progress_resets_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "longread_progress_resets" ADD CONSTRAINT "longread_progress_resets_longread_id_fkey" FOREIGN KEY ("longread_id") REFERENCES "longreads"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "longread_progress_resets" ADD CONSTRAINT "longread_progress_resets_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "longread_progress_resets" ADD CONSTRAINT "longread_progress_resets_reset_by_fkey" FOREIGN KEY ("reset_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
