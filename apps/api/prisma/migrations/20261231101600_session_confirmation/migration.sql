-- Plan 28.17 (V9 037): the time of the last confirmation of identity in a session. Additive: old code ignores the column.
ALTER TABLE "sessions" ADD COLUMN "confirmed_at" TIMESTAMPTZ;
