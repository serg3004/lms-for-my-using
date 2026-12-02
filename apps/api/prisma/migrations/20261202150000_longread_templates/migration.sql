-- CreateTable
CREATE TABLE "longread_templates" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "created_by" UUID,
    "chapter_count" INTEGER NOT NULL,
    "content" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "deleted_at" TIMESTAMPTZ,

    CONSTRAINT "longread_templates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "longread_templates_organization_id_deleted_at_idx" ON "longread_templates"("organization_id", "deleted_at");

-- AddForeignKey
ALTER TABLE "longread_templates" ADD CONSTRAINT "longread_templates_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
