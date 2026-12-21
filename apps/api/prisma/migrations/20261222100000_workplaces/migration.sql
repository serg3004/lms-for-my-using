-- Stage 27.18: workplaces with QR codes and the allowed distance of the check map.
ALTER TABLE "checklist_workplace_settings" ADD COLUMN "geo_radius_meters" INTEGER NOT NULL DEFAULT 150;

CREATE TABLE "workplaces" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "department_id" UUID,
    "kind" TEXT NOT NULL,
    "target_id" UUID NOT NULL,
    "token" TEXT NOT NULL,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "workplaces_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "workplaces_token_key" ON "workplaces"("token");
CREATE INDEX "workplaces_organization_id_kind_target_id_idx" ON "workplaces"("organization_id", "kind", "target_id");

ALTER TABLE "workplaces" ADD CONSTRAINT "workplaces_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "workplaces" ADD CONSTRAINT "workplaces_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
