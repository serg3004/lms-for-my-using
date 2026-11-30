-- PR 557: the look of a longread. The theme itself lives in the document settings (JSON validated by the API).
ALTER TABLE "organizations" ADD COLUMN "longread_default_theme" JSONB;
ALTER TABLE "longread_chapters" ADD COLUMN "background" TEXT;
ALTER TABLE "longread_chapters" ADD CONSTRAINT "longread_chapters_background_check" CHECK ("background" IS NULL OR "background" ~ '^#[0-9A-Fa-f]{6}$');
