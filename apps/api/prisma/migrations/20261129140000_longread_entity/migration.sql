-- PR 546: the longread becomes an entity of its own. Additive: two new tables and one nullable column; nothing is
-- removed or renamed, so the old lesson-based routes keep working on the same rows.
CREATE TABLE "longreads" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "title" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL,
  "deleted_at" TIMESTAMPTZ,
  CONSTRAINT "longreads_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "longread_placements" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "longread_id" UUID NOT NULL,
  "course_id" UUID NOT NULL,
  "lesson_id" UUID NOT NULL,
  "order" INTEGER NOT NULL DEFAULT 0,
  "required" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL,
  "deleted_at" TIMESTAMPTZ,
  CONSTRAINT "longread_placements_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "longread_documents" ADD COLUMN "longread_id" UUID;

CREATE UNIQUE INDEX "longreads_organization_id_slug_key" ON "longreads"("organization_id", "slug");
CREATE INDEX "longreads_organization_id_deleted_at_idx" ON "longreads"("organization_id", "deleted_at");
CREATE UNIQUE INDEX "longread_placements_lesson_id_key" ON "longread_placements"("lesson_id");
CREATE INDEX "longread_placements_longread_id_idx" ON "longread_placements"("longread_id");
CREATE INDEX "longread_placements_organization_id_course_id_deleted_at_idx" ON "longread_placements"("organization_id", "course_id", "deleted_at");
CREATE UNIQUE INDEX "longread_documents_longread_id_key" ON "longread_documents"("longread_id");

ALTER TABLE "longreads" ADD CONSTRAINT "longreads_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "longread_placements" ADD CONSTRAINT "longread_placements_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "longread_placements" ADD CONSTRAINT "longread_placements_longread_id_fkey" FOREIGN KEY ("longread_id") REFERENCES "longreads"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "longread_placements" ADD CONSTRAINT "longread_placements_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "longread_placements" ADD CONSTRAINT "longread_placements_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "longread_documents" ADD CONSTRAINT "longread_documents_longread_id_fkey" FOREIGN KEY ("longread_id") REFERENCES "longreads"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Move every existing longread. The new longread takes the id of its document, so the step is repeatable: a second run
-- finds the rows already there and does nothing. A slug that another longread of the organization already uses gets the
-- first eight characters of the lesson id appended.
INSERT INTO "longreads" ("id", "organization_id", "title", "slug", "created_at", "updated_at", "deleted_at")
SELECT d."id", d."organization_id", l."title",
  CASE WHEN row_number() OVER (PARTITION BY d."organization_id", l."slug" ORDER BY l."created_at", l."id") = 1
       THEN l."slug" ELSE l."slug" || '-' || left(l."id"::text, 8) END,
  l."created_at", l."updated_at", l."deleted_at"
FROM "longread_documents" d JOIN "lessons" l ON l."id" = d."lesson_id"
WHERE d."longread_id" IS NULL
ON CONFLICT ("id") DO NOTHING;

UPDATE "longread_documents" SET "longread_id" = "id"
WHERE "longread_id" IS NULL AND EXISTS (SELECT 1 FROM "longreads" r WHERE r."id" = "longread_documents"."id");

INSERT INTO "longread_placements" ("id", "organization_id", "longread_id", "course_id", "lesson_id", "order", "required", "created_at", "updated_at", "deleted_at")
SELECT gen_random_uuid(), d."organization_id", d."id", l."course_id", l."id", l."order", true, l."created_at", l."updated_at", l."deleted_at"
FROM "longread_documents" d JOIN "lessons" l ON l."id" = d."lesson_id"
WHERE d."longread_id" IS NOT NULL
ON CONFLICT ("lesson_id") DO NOTHING;
