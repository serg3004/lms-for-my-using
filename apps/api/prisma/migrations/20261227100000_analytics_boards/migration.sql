-- Stage 28.6: dashboards of the analytics page, one row per person of an organization.
CREATE TABLE "analytics_boards" (
    "organization_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "data" JSONB NOT NULL,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "analytics_boards_pkey" PRIMARY KEY ("organization_id", "user_id")
);

ALTER TABLE "analytics_boards" ADD CONSTRAINT "analytics_boards_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE "report_schedules" ADD COLUMN "mail_to_id" UUID;
