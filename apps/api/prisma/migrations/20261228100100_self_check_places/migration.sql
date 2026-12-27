-- Stage 28.7: the place of a self-filled check, so that the required location also covers checks without a session.
CREATE TABLE "checklist_instance_locations" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "instance_id" UUID NOT NULL,
    "status" "ChecklistLocationCaptureStatus" NOT NULL,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "accuracy_meters" DOUBLE PRECISION,
    "captured_by" UUID,
    "captured_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "checklist_instance_locations_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "checklist_instance_locations_instance_id_key" ON "checklist_instance_locations"("instance_id");
CREATE INDEX "checklist_instance_locations_organization_id_captured_at_idx" ON "checklist_instance_locations"("organization_id", "captured_at");
ALTER TABLE "checklist_instance_locations" ADD CONSTRAINT "checklist_instance_locations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "checklist_instance_locations" ADD CONSTRAINT "checklist_instance_locations_instance_id_fkey" FOREIGN KEY ("instance_id") REFERENCES "checklist_instances"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "checklist_instance_locations" ADD CONSTRAINT "checklist_instance_locations_captured_by_fkey" FOREIGN KEY ("captured_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
