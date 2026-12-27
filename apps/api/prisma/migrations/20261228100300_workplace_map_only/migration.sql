-- Stage 28.7: a place of the check map that needs no QR code (it is not shown among the codes).
ALTER TABLE "workplaces" ADD COLUMN "map_only" BOOLEAN NOT NULL DEFAULT false;
