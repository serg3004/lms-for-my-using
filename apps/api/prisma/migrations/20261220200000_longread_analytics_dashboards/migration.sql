-- Stage 27.16: dashboards of the longread analytics page, per person.
CREATE TABLE "longread_analytics_dashboards" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "cards" JSONB NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "longread_analytics_dashboards_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "longread_analytics_dashboards_organization_id_user_id_position_idx" ON "longread_analytics_dashboards"("organization_id", "user_id", "position");

ALTER TABLE "longread_analytics_dashboards" ADD CONSTRAINT "longread_analytics_dashboards_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "longread_analytics_dashboards" ADD CONSTRAINT "longread_analytics_dashboards_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
