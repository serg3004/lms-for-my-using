-- Stage 27.19: password rules, idle limit, two-step sign-in, allowed addresses.
ALTER TABLE "organizations"
  ADD COLUMN "password_require_upper" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "password_require_lower" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "password_require_digit" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "password_require_special" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "password_forbid_common" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "password_forbid_personal" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "password_max_age_days" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "session_idle_minutes" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "two_factor_roles" TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "allowed_ip_ranges" TEXT[] DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "show_user_sessions" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "users" ADD COLUMN "password_changed_at" TIMESTAMPTZ;

CREATE TABLE "user_two_factors" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "secret_encrypted" TEXT NOT NULL,
  "confirmed_at" TIMESTAMPTZ,
  "last_used_step" INTEGER,
  "recovery_hashes" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL,
  CONSTRAINT "user_two_factors_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "user_two_factors_user_id_key" ON "user_two_factors"("user_id");
CREATE INDEX "user_two_factors_organization_id_idx" ON "user_two_factors"("organization_id");
ALTER TABLE "user_two_factors" ADD CONSTRAINT "user_two_factors_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_two_factors" ADD CONSTRAINT "user_two_factors_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The audit journal shows the shortened address of the request.
ALTER TABLE "audit_logs" ADD COLUMN "ip_masked" TEXT;
