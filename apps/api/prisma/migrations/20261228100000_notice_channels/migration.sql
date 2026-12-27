-- Stage 28.7: notices are sent by e-mail and Telegram by the worker; the old ones are not sent again.
ALTER TABLE "notifications" ADD COLUMN "dispatched_at" TIMESTAMPTZ;
UPDATE "notifications" SET "dispatched_at" = "created_at";
CREATE INDEX "notifications_dispatched_at_created_at_idx" ON "notifications"("dispatched_at", "created_at");

ALTER TABLE "assignments" ADD COLUMN "due_soon_notified_at" TIMESTAMPTZ;

-- Timetables fire at 09:00 of their owner's time zone, not at 09:00 UTC.
UPDATE "report_schedules" AS s
SET "next_run_at" = (((s."next_run_at" AT TIME ZONE 'UTC')::date + TIME '09:00') AT TIME ZONE u."timezone")
FROM "users" AS u
WHERE u."id" = s."owner_id" AND u."timezone" IN (SELECT "name" FROM pg_timezone_names);
