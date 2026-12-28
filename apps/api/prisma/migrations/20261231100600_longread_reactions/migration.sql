CREATE TABLE "longread_reactions" (
  "longread_id" UUID NOT NULL,
  "place" TEXT NOT NULL,
  "block_id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "emoji" VARCHAR(16) NOT NULL,
  "updated_at" TIMESTAMPTZ NOT NULL,
  CONSTRAINT "longread_reactions_pkey" PRIMARY KEY ("longread_id", "place", "block_id", "user_id")
);
CREATE INDEX "longread_reactions_user_id_idx" ON "longread_reactions"("user_id");
ALTER TABLE "longread_reactions" ADD CONSTRAINT "longread_reactions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "longread_reactions" ADD CONSTRAINT "longread_reactions_longread_id_fkey" FOREIGN KEY ("longread_id") REFERENCES "longreads"("id") ON DELETE CASCADE ON UPDATE CASCADE;
