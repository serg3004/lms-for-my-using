CREATE TABLE "longread_saved_blocks" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "author_id" UUID,
  "name" VARCHAR(120) NOT NULL,
  "block" JSONB NOT NULL,
  "files" JSONB NOT NULL DEFAULT '[]',
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "longread_saved_blocks_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "longread_saved_blocks_organization_id_created_at_idx" ON "longread_saved_blocks"("organization_id", "created_at");
CREATE INDEX "longread_saved_blocks_author_id_idx" ON "longread_saved_blocks"("author_id");
ALTER TABLE "longread_saved_blocks" ADD CONSTRAINT "longread_saved_blocks_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "longread_saved_blocks" ADD CONSTRAINT "longread_saved_blocks_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
