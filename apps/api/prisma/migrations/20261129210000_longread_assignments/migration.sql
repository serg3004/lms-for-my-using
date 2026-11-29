-- AlterTable
ALTER TABLE "longreads" ADD COLUMN     "standalone_token_hash" TEXT;

-- CreateTable
CREATE TABLE "longread_assignments" (
    "longread_id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "due_at" TIMESTAMPTZ NOT NULL,
    "reminded_at" TIMESTAMPTZ,

    CONSTRAINT "longread_assignments_pkey" PRIMARY KEY ("longread_id","user_id")
);

-- CreateTable
CREATE TABLE "longread_link_access" (
    "longread_id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "opened_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "longread_link_access_pkey" PRIMARY KEY ("longread_id","user_id")
);

-- CreateIndex
CREATE INDEX "longread_assignments_organization_id_user_id_due_at_idx" ON "longread_assignments"("organization_id", "user_id", "due_at");

-- CreateIndex
CREATE INDEX "longread_assignments_reminded_at_due_at_idx" ON "longread_assignments"("reminded_at", "due_at");

-- CreateIndex
CREATE INDEX "longread_link_access_organization_id_user_id_idx" ON "longread_link_access"("organization_id", "user_id");

-- AddForeignKey
ALTER TABLE "longread_assignments" ADD CONSTRAINT "longread_assignments_longread_id_fkey" FOREIGN KEY ("longread_id") REFERENCES "longreads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "longread_assignments" ADD CONSTRAINT "longread_assignments_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "longread_assignments" ADD CONSTRAINT "longread_assignments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "longread_link_access" ADD CONSTRAINT "longread_link_access_longread_id_fkey" FOREIGN KEY ("longread_id") REFERENCES "longreads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "longread_link_access" ADD CONSTRAINT "longread_link_access_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "longread_link_access" ADD CONSTRAINT "longread_link_access_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
