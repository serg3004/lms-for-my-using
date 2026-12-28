-- Stage 28.10: the own certificate form of an organization.
ALTER TABLE "organizations" ADD COLUMN "certificate_design" JSONB;
