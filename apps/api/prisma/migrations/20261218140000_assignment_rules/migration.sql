-- CreateTable
CREATE TABLE "assignment_rules" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "trigger" TEXT NOT NULL DEFAULT 'join',
    "department_id" UUID,
    "position_id" UUID,
    "role" TEXT,
    "due_days" INTEGER NOT NULL DEFAULT 14,
    "unassign" BOOLEAN NOT NULL DEFAULT false,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "assignment_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assignment_rule_courses" (
    "rule_id" UUID NOT NULL,
    "course_id" UUID NOT NULL,

    CONSTRAINT "assignment_rule_courses_pkey" PRIMARY KEY ("rule_id","course_id")
);

-- CreateTable
CREATE TABLE "assignment_rule_grants" (
    "rule_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "course_id" UUID NOT NULL,
    "assignment_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assignment_rule_grants_pkey" PRIMARY KEY ("rule_id","user_id","course_id")
);

-- CreateTable
CREATE TABLE "assignment_rule_runs" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "rule_id" UUID,
    "trigger" TEXT NOT NULL,
    "user_id" UUID,
    "assigned" INTEGER NOT NULL DEFAULT 0,
    "removed" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assignment_rule_runs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "assignment_rules_organization_id_enabled_idx" ON "assignment_rules"("organization_id", "enabled");

-- CreateIndex
CREATE INDEX "assignment_rule_courses_course_id_idx" ON "assignment_rule_courses"("course_id");

-- CreateIndex
CREATE INDEX "assignment_rule_grants_user_id_idx" ON "assignment_rule_grants"("user_id");

-- CreateIndex
CREATE INDEX "assignment_rule_grants_assignment_id_idx" ON "assignment_rule_grants"("assignment_id");

-- CreateIndex
CREATE INDEX "assignment_rule_runs_organization_id_created_at_idx" ON "assignment_rule_runs"("organization_id", "created_at");

-- AddForeignKey
ALTER TABLE "assignment_rules" ADD CONSTRAINT "assignment_rules_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignment_rules" ADD CONSTRAINT "assignment_rules_department_id_organization_id_fkey" FOREIGN KEY ("department_id", "organization_id") REFERENCES "departments"("id", "organization_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignment_rules" ADD CONSTRAINT "assignment_rules_position_id_fkey" FOREIGN KEY ("position_id") REFERENCES "positions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignment_rule_courses" ADD CONSTRAINT "assignment_rule_courses_rule_id_fkey" FOREIGN KEY ("rule_id") REFERENCES "assignment_rules"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignment_rule_courses" ADD CONSTRAINT "assignment_rule_courses_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignment_rule_grants" ADD CONSTRAINT "assignment_rule_grants_rule_id_fkey" FOREIGN KEY ("rule_id") REFERENCES "assignment_rules"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignment_rule_grants" ADD CONSTRAINT "assignment_rule_grants_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignment_rule_grants" ADD CONSTRAINT "assignment_rule_grants_assignment_id_fkey" FOREIGN KEY ("assignment_id") REFERENCES "assignments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignment_rule_runs" ADD CONSTRAINT "assignment_rule_runs_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignment_rule_runs" ADD CONSTRAINT "assignment_rule_runs_rule_id_fkey" FOREIGN KEY ("rule_id") REFERENCES "assignment_rules"("id") ON DELETE SET NULL ON UPDATE CASCADE;
