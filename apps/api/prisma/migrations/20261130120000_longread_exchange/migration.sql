CREATE TABLE "longread_exchange_codes" (
  "longread_id" UUID NOT NULL,
  "token_hash" TEXT NOT NULL,
  "expires_at" TIMESTAMPTZ NOT NULL,
  CONSTRAINT "longread_exchange_codes_pkey" PRIMARY KEY ("longread_id"),
  CONSTRAINT "longread_exchange_codes_longread_id_fkey" FOREIGN KEY ("longread_id") REFERENCES "longreads"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "longread_exchange_codes_token_hash_key" ON "longread_exchange_codes"("token_hash");

-- Recover owners of older course longreads from the original lesson creation audit event.
UPDATE "longreads" AS lr
SET "created_by" = origin."actor_id"
FROM "longread_documents" AS doc
CROSS JOIN LATERAL (
  SELECT log."actor_id"
  FROM "audit_logs" AS log
  WHERE log."organization_id" = doc."organization_id"
    AND log."target_id" = doc."lesson_id"
    AND log."target_type" = 'lesson'
    AND log."action" = 'lesson.created'
  ORDER BY log."created_at", log."id"
  LIMIT 1
) AS origin
JOIN "users" AS creator ON creator."id" = origin."actor_id"
WHERE lr."id" = doc."longread_id"
  AND lr."organization_id" = doc."organization_id"
  AND lr."created_by" IS NULL;
