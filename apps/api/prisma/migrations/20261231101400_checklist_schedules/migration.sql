CREATE TABLE "checklist_schedules" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "checklist_id" UUID NOT NULL,
  "created_by_id" UUID NOT NULL,
  "targets" JSONB NOT NULL,
  "frequency" TEXT NOT NULL DEFAULT 'weekly',
  "weekdays" INTEGER[],
  "month_day" INTEGER,
  "time" TEXT NOT NULL,
  "timezone" TEXT NOT NULL,
  "due_hours" INTEGER NOT NULL DEFAULT 24,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "last_run_on" TEXT,
  "last_run_at" TIMESTAMPTZ,
  "last_created" INTEGER,
  "last_failed" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL,
  CONSTRAINT "checklist_schedules_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "checklist_schedules_checklist_id_key" ON "checklist_schedules"("checklist_id");
CREATE INDEX "checklist_schedules_active_idx" ON "checklist_schedules"("active");

ALTER TABLE "checklist_schedules" ADD CONSTRAINT "checklist_schedules_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "checklist_schedules" ADD CONSTRAINT "checklist_schedules_checklist_id_fkey" FOREIGN KEY ("checklist_id") REFERENCES "checklists"("id") ON DELETE CASCADE ON UPDATE CASCADE;
