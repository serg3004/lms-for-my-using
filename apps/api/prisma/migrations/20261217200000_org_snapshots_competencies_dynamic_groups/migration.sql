-- AlterTable
ALTER TABLE "groups" ADD COLUMN     "is_dynamic" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "rule" JSONB;
-- CreateTable
CREATE TABLE "org_structure_snapshots" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "created_by_id" UUID,
    "tree" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "org_structure_snapshots_pkey" PRIMARY KEY ("id")
);
-- CreateTable
CREATE TABLE "competencies" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "competencies_pkey" PRIMARY KEY ("id")
);
-- CreateTable
CREATE TABLE "competency_courses" (
    "competency_id" UUID NOT NULL,
    "course_id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    CONSTRAINT "competency_courses_pkey" PRIMARY KEY ("competency_id","course_id")
);
-- CreateTable
CREATE TABLE "position_competencies" (
    "position_id" UUID NOT NULL,
    "competency_id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "level" INTEGER NOT NULL,
    CONSTRAINT "position_competencies_pkey" PRIMARY KEY ("position_id","competency_id")
);
-- CreateIndex
CREATE INDEX "org_structure_snapshots_organization_id_created_at_idx" ON "org_structure_snapshots"("organization_id", "created_at");
-- CreateIndex
CREATE UNIQUE INDEX "competencies_organization_id_name_key" ON "competencies"("organization_id", "name");
-- CreateIndex
CREATE UNIQUE INDEX "competencies_id_organization_id_key" ON "competencies"("id", "organization_id");
-- CreateIndex
CREATE INDEX "competency_courses_course_id_idx" ON "competency_courses"("course_id");
-- CreateIndex
CREATE INDEX "position_competencies_competency_id_idx" ON "position_competencies"("competency_id");
-- AddForeignKey
ALTER TABLE "org_structure_snapshots" ADD CONSTRAINT "org_structure_snapshots_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "competencies" ADD CONSTRAINT "competencies_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "competency_courses" ADD CONSTRAINT "competency_courses_competency_id_fkey" FOREIGN KEY ("competency_id") REFERENCES "competencies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "competency_courses" ADD CONSTRAINT "competency_courses_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "competency_courses" ADD CONSTRAINT "competency_courses_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "position_competencies" ADD CONSTRAINT "position_competencies_position_id_organization_id_fkey" FOREIGN KEY ("position_id", "organization_id") REFERENCES "positions"("id", "organization_id") ON DELETE CASCADE ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "position_competencies" ADD CONSTRAINT "position_competencies_competency_id_organization_id_fkey" FOREIGN KEY ("competency_id", "organization_id") REFERENCES "competencies"("id", "organization_id") ON DELETE CASCADE ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "position_competencies" ADD CONSTRAINT "position_competencies_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Required level of a competency is 1..3; no row means "not required".
ALTER TABLE "position_competencies" ADD CONSTRAINT "position_competencies_level_check" CHECK ("level" BETWEEN 1 AND 3);
