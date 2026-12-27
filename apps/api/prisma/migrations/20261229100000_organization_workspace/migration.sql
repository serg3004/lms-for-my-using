-- Stage 28.8: the organization screen (head and team of a department, notes of transfers, the check of the structure, filters by own fields).
ALTER TABLE "departments" ADD COLUMN "see_below" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "department_memberships" ADD COLUMN "note" TEXT;
ALTER TABLE "user_field_definitions" ADD COLUMN "in_filters" BOOLEAN NOT NULL DEFAULT true;

CREATE TYPE "DepartmentTeamRole" AS ENUM ('deputy', 'hrbp', 'mentor', 'trainer');

CREATE TABLE "department_team_members" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "department_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "role" "DepartmentTeamRole" NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "department_team_members_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "department_team_members_organization_id_department_id_user__key" ON "department_team_members"("organization_id", "department_id", "user_id", "role");
CREATE INDEX "department_team_members_organization_id_user_id_role_idx" ON "department_team_members"("organization_id", "user_id", "role");
ALTER TABLE "department_team_members" ADD CONSTRAINT "department_team_members_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "department_team_members" ADD CONSTRAINT "department_team_members_department_id_organization_id_fkey" FOREIGN KEY ("department_id", "organization_id") REFERENCES "departments"("id", "organization_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "department_team_members" ADD CONSTRAINT "department_team_members_user_id_organization_id_fkey" FOREIGN KEY ("user_id", "organization_id") REFERENCES "users"("id", "organization_id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "org_sync_settings" (
  "organization_id" UUID NOT NULL,
  "source" TEXT NOT NULL DEFAULT 'hr',
  "schedule" TEXT NOT NULL DEFAULT 'daily',
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "last_checked_at" TIMESTAMPTZ,
  "report" JSONB,
  "updated_at" TIMESTAMPTZ NOT NULL,
  CONSTRAINT "org_sync_settings_pkey" PRIMARY KEY ("organization_id")
);
ALTER TABLE "org_sync_settings" ADD CONSTRAINT "org_sync_settings_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
