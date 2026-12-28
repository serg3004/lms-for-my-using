-- Stage 28.10: the colour of the person's own avatar circle (one of the eight of the reference); null = chosen by the name.
ALTER TABLE "users" ADD COLUMN "avatar_color" INTEGER;
ALTER TABLE "users" ADD CONSTRAINT "users_avatar_color_range" CHECK ("avatar_color" IS NULL OR "avatar_color" BETWEEN 0 AND 7);
