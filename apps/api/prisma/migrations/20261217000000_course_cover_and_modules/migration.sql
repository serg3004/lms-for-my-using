-- Stage 27.5: course cover (colour and icon) and the module of a lesson.
ALTER TABLE "courses" ADD COLUMN "color" TEXT;
ALTER TABLE "courses" ADD COLUMN "cover_icon" TEXT;
ALTER TABLE "lessons" ADD COLUMN "section_title" TEXT;
