-- CreateTable
CREATE TABLE "longread_reader_marks" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "place" UUID NOT NULL,
    "block_id" UUID NOT NULL,
    "bookmarked" BOOLEAN NOT NULL DEFAULT false,
    "color" TEXT,
    "note" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "longread_reader_marks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "longread_reader_marks_user_id_place_block_id_key" ON "longread_reader_marks"("user_id", "place", "block_id");

-- CreateIndex
CREATE INDEX "longread_reader_marks_organization_id_user_id_place_idx" ON "longread_reader_marks"("organization_id", "user_id", "place");

-- AddForeignKey
ALTER TABLE "longread_reader_marks" ADD CONSTRAINT "longread_reader_marks_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "longread_reader_marks" ADD CONSTRAINT "longread_reader_marks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
