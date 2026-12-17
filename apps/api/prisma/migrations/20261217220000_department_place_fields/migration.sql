-- Stage 27.8: a department may carry its place: address, time zone and interface language.
ALTER TABLE "departments" ADD COLUMN "address" TEXT;
ALTER TABLE "departments" ADD COLUMN "timezone" TEXT;
ALTER TABLE "departments" ADD COLUMN "language" TEXT;
