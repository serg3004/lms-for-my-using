-- «Отменить» after a deletion: what the deletion changed, kept for a few minutes so it can be put back.
CREATE TABLE "undo_entries" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "payload" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "undo_entries_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "undo_entries_created_at_idx" ON "undo_entries"("created_at");

ALTER TABLE "undo_entries" ADD CONSTRAINT "undo_entries_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
