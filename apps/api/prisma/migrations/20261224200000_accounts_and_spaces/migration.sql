-- Stage 27.21: accounts, the account owner and spaces (one account = several organizations).
CREATE TABLE "accounts" (
  "id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "accounts_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "account_identities" (
  "id" UUID NOT NULL,
  "account_id" UUID NOT NULL,
  "is_owner" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "account_identities_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "organizations" ADD COLUMN "account_id" UUID, ADD COLUMN "space_color" TEXT;
ALTER TABLE "users" ADD COLUMN "account_identity_id" UUID;

CREATE INDEX "organizations_account_id_idx" ON "organizations"("account_id");
CREATE INDEX "users_account_identity_id_idx" ON "users"("account_identity_id");
CREATE INDEX "account_identities_account_id_idx" ON "account_identities"("account_id");


-- Every existing organization becomes the first space of its own account; its earliest active administrator is the account owner.
UPDATE "organizations" SET "account_id" = gen_random_uuid();
INSERT INTO "accounts" ("id", "name") SELECT "account_id", "name" FROM "organizations";

WITH "first_admins" AS (
  SELECT DISTINCT ON (m."organization_id") m."organization_id" AS "organization_id", m."user_id" AS "user_id"
  FROM "memberships" m
  JOIN "users" u ON u."id" = m."user_id"
  WHERE m."role" = 'admin' AND u."status" = 'active' AND u."deleted_at" IS NULL
  ORDER BY m."organization_id", u."created_at", u."id"
), "created" AS (
  INSERT INTO "account_identities" ("id", "account_id", "is_owner")
  SELECT gen_random_uuid(), o."account_id", true
  FROM "first_admins" f JOIN "organizations" o ON o."id" = f."organization_id"
  RETURNING "id", "account_id"
)
UPDATE "users" u SET "account_identity_id" = c."id"
FROM "first_admins" f, "organizations" o, "created" c
WHERE u."id" = f."user_id" AND o."id" = f."organization_id" AND c."account_id" = o."account_id";

-- Keys last: the backfill above fills the columns first.
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "users" ADD CONSTRAINT "users_account_identity_id_fkey" FOREIGN KEY ("account_identity_id") REFERENCES "account_identities"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "account_identities" ADD CONSTRAINT "account_identities_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
