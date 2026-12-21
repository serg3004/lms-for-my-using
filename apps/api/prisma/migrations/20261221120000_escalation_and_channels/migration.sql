-- Stage 27.17: channel preferences of a person, escalation rules and the log of what they did.
CREATE TABLE "notification_preferences" (
    "user_id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "matrix" JSONB NOT NULL,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "notification_preferences_pkey" PRIMARY KEY ("user_id")
);

CREATE TABLE "escalation_rules" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "event" TEXT NOT NULL,
    "delay" INTEGER NOT NULL DEFAULT 0,
    "recipient" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "escalation_rules_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "escalation_logs" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "rule_id" UUID,
    "event" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "recipient_id" UUID,
    "subject_key" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "reason" TEXT,
    "data" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "escalation_logs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "notification_preferences_organization_id_idx" ON "notification_preferences"("organization_id");
CREATE INDEX "escalation_rules_organization_id_enabled_idx" ON "escalation_rules"("organization_id", "enabled");
CREATE UNIQUE INDEX "escalation_logs_rule_id_subject_key_recipient_id_key" ON "escalation_logs"("rule_id", "subject_key", "recipient_id");
CREATE INDEX "escalation_logs_organization_id_created_at_idx" ON "escalation_logs"("organization_id", "created_at");

ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "escalation_rules" ADD CONSTRAINT "escalation_rules_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "escalation_logs" ADD CONSTRAINT "escalation_logs_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "escalation_logs" ADD CONSTRAINT "escalation_logs_rule_id_fkey" FOREIGN KEY ("rule_id") REFERENCES "escalation_rules"("id") ON DELETE SET NULL ON UPDATE CASCADE;
