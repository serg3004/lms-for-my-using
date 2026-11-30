-- PR 560: foundation for AI functions. Everything is off until an administrator agrees and enables it; the journal holds counts only.
CREATE TABLE "organization_ai_settings" (
  "organization_id" UUID NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "features" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "monthly_limit" INTEGER NOT NULL DEFAULT 200,
  "daily_user_limit" INTEGER NOT NULL DEFAULT 20,
  "consent_version" INTEGER,
  "consent_at" TIMESTAMPTZ,
  "consent_by" UUID,
  "updated_at" TIMESTAMPTZ NOT NULL,
  CONSTRAINT "organization_ai_settings_pkey" PRIMARY KEY ("organization_id"),
  CONSTRAINT "organization_ai_settings_limits_check" CHECK ("monthly_limit" >= 0 AND "daily_user_limit" >= 0),
  CONSTRAINT "organization_ai_settings_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "ai_request_logs" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "user_id" UUID,
  "feature" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "outcome" TEXT NOT NULL,
  "input_chars" INTEGER NOT NULL DEFAULT 0,
  "output_chars" INTEGER NOT NULL DEFAULT 0,
  "duration_ms" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ai_request_logs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ai_request_logs_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ai_request_logs_organization_id_created_at_idx" ON "ai_request_logs"("organization_id", "created_at");
CREATE INDEX "ai_request_logs_organization_id_user_id_created_at_idx" ON "ai_request_logs"("organization_id", "user_id", "created_at");
