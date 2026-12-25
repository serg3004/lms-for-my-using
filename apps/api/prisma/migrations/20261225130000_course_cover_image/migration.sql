-- Stage 28.4: own picture of a course card (the private storage key and type, and the time of the last change).
ALTER TABLE "courses" ADD COLUMN "cover_object_key" TEXT,
ADD COLUMN "cover_mime_type" TEXT,
ADD COLUMN "cover_updated_at" TIMESTAMPTZ;
