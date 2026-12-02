ALTER TABLE "longread_documents" ADD COLUMN "editor_leases" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "longreads" ADD COLUMN "co_author_ids" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[];
