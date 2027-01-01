-- Stage 28.20: one event that cannot be handed to the queue no longer holds up the events behind it.
ALTER TABLE "outbox_events"
  ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "correlation_id" TEXT,
  ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "next_attempt_at" TIMESTAMPTZ,
  ADD COLUMN "dead_at" TIMESTAMPTZ;
