-- Остатки ТЗ v2.0: вебхуки заказчика, версии профиля, контур своих заявок.

ALTER TABLE "companies"
  ADD COLUMN "profile_version" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "profile_needs_review" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "users"
  ADD COLUMN "custom_role_label" TEXT,
  ADD COLUMN "permission_overrides" JSONB,
  ADD COLUMN "own_orders_only" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "department" TEXT;

CREATE TABLE "company_webhooks" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "secret_hash" TEXT NOT NULL,
    "secret_cipher" TEXT NOT NULL,
    "secret_prefix" TEXT NOT NULL,
    "events" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "revoked_at" TIMESTAMP(3),
    "last_delivery_at" TIMESTAMP(3),
    "last_status" TEXT,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "company_webhooks_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "company_webhooks_company_id_created_at_idx" ON "company_webhooks"("company_id", "created_at");

ALTER TABLE "company_webhooks"
  ADD CONSTRAINT "company_webhooks_company_id_fkey"
  FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "company_webhooks"
  ADD CONSTRAINT "company_webhooks_created_by_id_fkey"
  FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "company_profile_revisions" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "snapshot" JSONB NOT NULL,
    "changed_fields" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "actor_user_id" TEXT,
    "needs_review" BOOLEAN NOT NULL DEFAULT true,
    "reviewed_at" TIMESTAMP(3),
    "reviewed_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "company_profile_revisions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "company_profile_revisions_company_id_version_key"
  ON "company_profile_revisions"("company_id", "version");

CREATE INDEX "company_profile_revisions_company_id_created_at_idx"
  ON "company_profile_revisions"("company_id", "created_at");

ALTER TABLE "company_profile_revisions"
  ADD CONSTRAINT "company_profile_revisions_company_id_fkey"
  FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "company_profile_revisions"
  ADD CONSTRAINT "company_profile_revisions_actor_user_id_fkey"
  FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "company_profile_revisions"
  ADD CONSTRAINT "company_profile_revisions_reviewed_by_id_fkey"
  FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
