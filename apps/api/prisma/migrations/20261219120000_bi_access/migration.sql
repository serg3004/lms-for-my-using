-- CreateTable
CREATE TABLE "bi_access_tokens" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "token_hint" TEXT NOT NULL,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_used_at" TIMESTAMPTZ,
    "revoked_at" TIMESTAMPTZ,

    CONSTRAINT "bi_access_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "bi_access_tokens_token_hash_key" ON "bi_access_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "bi_access_tokens_organization_id_revoked_at_idx" ON "bi_access_tokens"("organization_id", "revoked_at");

-- AddForeignKey
ALTER TABLE "bi_access_tokens" ADD CONSTRAINT "bi_access_tokens_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
