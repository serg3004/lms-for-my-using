-- Stage 27.16: the cover (colour and icon) of a longread, test or checklist in the cards of its library.
CREATE TABLE "object_covers" (
    "organization_id" UUID NOT NULL,
    "target_type" TEXT NOT NULL,
    "target_id" UUID NOT NULL,
    "color" TEXT,
    "icon" TEXT,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "object_covers_pkey" PRIMARY KEY ("organization_id","target_type","target_id")
);

ALTER TABLE "object_covers" ADD CONSTRAINT "object_covers_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
