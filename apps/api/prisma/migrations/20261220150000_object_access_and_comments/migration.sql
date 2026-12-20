-- CreateTable
CREATE TABLE "object_access" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "target_type" TEXT NOT NULL,
    "target_id" UUID NOT NULL,
    "mode" TEXT NOT NULL DEFAULT 'all',
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "object_access_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "object_access_members" (
    "id" UUID NOT NULL,
    "access_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "level" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "object_access_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "object_comments" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "target_type" TEXT NOT NULL,
    "target_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ,

    CONSTRAINT "object_comments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "object_access_organization_id_target_type_mode_idx" ON "object_access"("organization_id", "target_type", "mode");

-- CreateIndex
CREATE UNIQUE INDEX "object_access_organization_id_target_type_target_id_key" ON "object_access"("organization_id", "target_type", "target_id");

-- CreateIndex
CREATE INDEX "object_access_members_user_id_idx" ON "object_access_members"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "object_access_members_access_id_user_id_key" ON "object_access_members"("access_id", "user_id");

-- CreateIndex
CREATE INDEX "object_comments_organization_id_target_type_target_id_creat_idx" ON "object_comments"("organization_id", "target_type", "target_id", "created_at");

-- AddForeignKey
ALTER TABLE "object_access" ADD CONSTRAINT "object_access_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "object_access_members" ADD CONSTRAINT "object_access_members_access_id_fkey" FOREIGN KEY ("access_id") REFERENCES "object_access"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "object_access_members" ADD CONSTRAINT "object_access_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "object_comments" ADD CONSTRAINT "object_comments_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "object_comments" ADD CONSTRAINT "object_comments_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
