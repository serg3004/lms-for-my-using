ALTER TABLE "checklists" ADD COLUMN "task_on_fail" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "checklists" ADD COLUMN "task_due_days" INTEGER NOT NULL DEFAULT 3;
ALTER TABLE "checklists" ADD COLUMN "task_assignee_id" UUID;

CREATE TABLE "checklist_tasks" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "instance_id" UUID NOT NULL,
  "item_id" UUID NOT NULL,
  "title" TEXT NOT NULL,
  "note" TEXT,
  "assignee_id" UUID NOT NULL,
  "created_by_id" UUID NOT NULL,
  "due_at" TIMESTAMPTZ NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'open',
  "resolution" TEXT,
  "photo_object_key" TEXT,
  "photo_mime_type" TEXT,
  "resolved_at" TIMESTAMPTZ,
  "reviewed_by_id" UUID,
  "reviewed_at" TIMESTAMPTZ,
  "review_comment" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL,
  CONSTRAINT "checklist_tasks_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "checklist_tasks_instance_id_item_id_key" ON "checklist_tasks"("instance_id", "item_id");
CREATE INDEX "checklist_tasks_organization_id_assignee_id_status_idx" ON "checklist_tasks"("organization_id", "assignee_id", "status");
CREATE INDEX "checklist_tasks_organization_id_status_due_at_idx" ON "checklist_tasks"("organization_id", "status", "due_at");

ALTER TABLE "checklist_tasks" ADD CONSTRAINT "checklist_tasks_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "checklist_tasks" ADD CONSTRAINT "checklist_tasks_instance_id_fkey" FOREIGN KEY ("instance_id") REFERENCES "checklist_instances"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "checklist_tasks" ADD CONSTRAINT "checklist_tasks_assignee_id_fkey" FOREIGN KEY ("assignee_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
