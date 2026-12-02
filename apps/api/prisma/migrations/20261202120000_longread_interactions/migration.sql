-- CreateTable
CREATE TABLE "longread_interaction_totals" (
    "longread_id" UUID NOT NULL,
    "place" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "groups_key" TEXT NOT NULL,
    "group_ids" UUID[],
    "language" TEXT NOT NULL,
    "chapter" TEXT NOT NULL,
    "block_id" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "total" INTEGER NOT NULL,

    CONSTRAINT "longread_interaction_totals_pkey" PRIMARY KEY ("longread_id","place","day","groups_key","language","chapter","block_id","event")
);

-- CreateTable
CREATE TABLE "longread_interaction_sessions" (
    "longread_id" UUID NOT NULL,
    "place" TEXT NOT NULL,
    "token" UUID NOT NULL,
    "sequence" INTEGER NOT NULL,
    "group_ids" UUID[],
    "language" TEXT NOT NULL,
    "chapter" TEXT NOT NULL,
    "block_id" UUID,
    "completed" BOOLEAN NOT NULL,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "longread_interaction_sessions_pkey" PRIMARY KEY ("longread_id","place","token")
);

-- CreateTable
CREATE TABLE "longread_chapter_feedback" (
    "id" UUID NOT NULL,
    "longread_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "place" TEXT NOT NULL,
    "chapter" TEXT NOT NULL,
    "language" TEXT NOT NULL,
    "rating" TEXT NOT NULL,
    "question" VARCHAR(500),
    "reply" VARCHAR(500),
    "question_notice" UUID,
    "reply_notice" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "longread_chapter_feedback_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "longread_interaction_totals_day_idx" ON "longread_interaction_totals"("day");

-- CreateIndex
CREATE INDEX "longread_interaction_sessions_longread_id_place_updated_at_idx" ON "longread_interaction_sessions"("longread_id", "place", "updated_at");

-- CreateIndex
CREATE INDEX "longread_interaction_sessions_updated_at_idx" ON "longread_interaction_sessions"("updated_at");

-- CreateIndex
CREATE INDEX "longread_chapter_feedback_longread_id_updated_at_id_idx" ON "longread_chapter_feedback"("longread_id", "updated_at", "id");

-- CreateIndex
CREATE INDEX "longread_chapter_feedback_updated_at_idx" ON "longread_chapter_feedback"("updated_at");

-- CreateIndex
CREATE UNIQUE INDEX "longread_chapter_feedback_longread_id_place_chapter_user_id_key" ON "longread_chapter_feedback"("longread_id", "place", "chapter", "user_id");

-- AddForeignKey
ALTER TABLE "longread_interaction_totals" ADD CONSTRAINT "longread_interaction_totals_longread_id_fkey" FOREIGN KEY ("longread_id") REFERENCES "longreads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "longread_interaction_sessions" ADD CONSTRAINT "longread_interaction_sessions_longread_id_fkey" FOREIGN KEY ("longread_id") REFERENCES "longreads"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "longread_chapter_feedback" ADD CONSTRAINT "longread_chapter_feedback_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "longread_chapter_feedback" ADD CONSTRAINT "longread_chapter_feedback_longread_id_fkey" FOREIGN KEY ("longread_id") REFERENCES "longreads"("id") ON DELETE CASCADE ON UPDATE CASCADE;
