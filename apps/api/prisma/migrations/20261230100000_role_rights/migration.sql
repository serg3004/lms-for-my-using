-- Stage 28.9: ticks of the matrix «Роли и права» that differ from the default, and the colour of a custom role.
ALTER TABLE "custom_roles" ADD COLUMN "color" TEXT;

CREATE TABLE "role_right_overrides" (
  "organization_id" UUID NOT NULL,
  "role_key" TEXT NOT NULL,
  "right_key" TEXT NOT NULL,
  "granted" BOOLEAN NOT NULL,
  "updated_at" TIMESTAMPTZ NOT NULL,
  CONSTRAINT "role_right_overrides_pkey" PRIMARY KEY ("organization_id", "role_key", "right_key")
);

ALTER TABLE "role_right_overrides" ADD CONSTRAINT "role_right_overrides_organization_id_fkey"
  FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
