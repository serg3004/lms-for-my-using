-- CreateTable
CREATE TABLE "material_projects" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "org_access" TEXT NOT NULL DEFAULT 'none',
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "deleted_at" TIMESTAMPTZ,

    CONSTRAINT "material_projects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_project_members" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "material_project_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_project_items" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "parent_id" UUID,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "ref_type" TEXT,
    "ref_id" UUID,
    "url" TEXT,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "deleted_at" TIMESTAMPTZ,
    "deleted_by_id" UUID,

    CONSTRAINT "material_project_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "material_project_favorites" (
    "user_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "material_project_favorites_pkey" PRIMARY KEY ("user_id","item_id")
);

-- CreateIndex
CREATE INDEX "material_projects_organization_id_deleted_at_idx" ON "material_projects"("organization_id", "deleted_at");

-- CreateIndex
CREATE INDEX "material_project_members_user_id_idx" ON "material_project_members"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "material_project_members_project_id_user_id_key" ON "material_project_members"("project_id", "user_id");

-- CreateIndex
CREATE INDEX "material_project_items_project_id_parent_id_deleted_at_idx" ON "material_project_items"("project_id", "parent_id", "deleted_at");

-- CreateIndex
CREATE INDEX "material_project_items_project_id_updated_at_idx" ON "material_project_items"("project_id", "updated_at");

-- AddForeignKey
ALTER TABLE "material_projects" ADD CONSTRAINT "material_projects_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_project_members" ADD CONSTRAINT "material_project_members_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "material_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_project_members" ADD CONSTRAINT "material_project_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_project_items" ADD CONSTRAINT "material_project_items_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "material_projects"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_project_items" ADD CONSTRAINT "material_project_items_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "material_project_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_project_favorites" ADD CONSTRAINT "material_project_favorites_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "material_project_favorites" ADD CONSTRAINT "material_project_favorites_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "material_project_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;
