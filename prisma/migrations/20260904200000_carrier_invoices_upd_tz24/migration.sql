-- ТЗ 24: Счета и УПД перевозчика в адрес РУСИНВЕСТ

ALTER TABLE "companies"
  ADD COLUMN IF NOT EXISTS "allow_merged_invoices" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "platform_contracts"
  ADD COLUMN IF NOT EXISTS "allow_merged_invoices" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS "financial_document_kits" (
  "id" TEXT NOT NULL,
  "company_id" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'draft',
  "version" INTEGER NOT NULL DEFAULT 1,
  "supersedes_id" TEXT,
  "amount" DECIMAL(12,2) NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'RUB',
  "merged" BOOLEAN NOT NULL DEFAULT false,
  "sent_at" TIMESTAMP(3),
  "accepted_at" TIMESTAMP(3),
  "archived_at" TIMESTAMP(3),
  "settlements_at" TIMESTAMP(3),
  "rejection_reason" TEXT,
  "rejection_code" TEXT,
  "created_by_user_id" TEXT,
  "created_by_name" TEXT,
  "document_date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "financial_document_kits_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "financial_document_kit_trips" (
  "kit_id" TEXT NOT NULL,
  "trip_id" TEXT NOT NULL,
  "amount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  CONSTRAINT "financial_document_kit_trips_pkey" PRIMARY KEY ("kit_id","trip_id")
);

CREATE TABLE IF NOT EXISTS "financial_document_kit_actions" (
  "id" TEXT NOT NULL,
  "kit_id" TEXT NOT NULL,
  "actor_id" TEXT,
  "actor_name" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "comment" TEXT,
  "payload" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "financial_document_kit_actions_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "invoices"
  ADD COLUMN IF NOT EXISTS "kit_id" TEXT,
  ADD COLUMN IF NOT EXISTS "document_date" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "document_version" INTEGER NOT NULL DEFAULT 1;

CREATE INDEX IF NOT EXISTS "financial_document_kits_company_id_status_created_at_idx"
  ON "financial_document_kits"("company_id", "status", "created_at");
CREATE INDEX IF NOT EXISTS "financial_document_kits_supersedes_id_idx"
  ON "financial_document_kits"("supersedes_id");
CREATE INDEX IF NOT EXISTS "financial_document_kit_trips_trip_id_idx"
  ON "financial_document_kit_trips"("trip_id");
CREATE INDEX IF NOT EXISTS "financial_document_kit_actions_kit_id_created_at_idx"
  ON "financial_document_kit_actions"("kit_id", "created_at");
CREATE INDEX IF NOT EXISTS "invoices_kit_id_idx" ON "invoices"("kit_id");

ALTER TABLE "financial_document_kits"
  DROP CONSTRAINT IF EXISTS "financial_document_kits_company_id_fkey";
ALTER TABLE "financial_document_kits"
  ADD CONSTRAINT "financial_document_kits_company_id_fkey"
  FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "financial_document_kits"
  DROP CONSTRAINT IF EXISTS "financial_document_kits_created_by_user_id_fkey";
ALTER TABLE "financial_document_kits"
  ADD CONSTRAINT "financial_document_kits_created_by_user_id_fkey"
  FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "financial_document_kits"
  DROP CONSTRAINT IF EXISTS "financial_document_kits_supersedes_id_fkey";
ALTER TABLE "financial_document_kits"
  ADD CONSTRAINT "financial_document_kits_supersedes_id_fkey"
  FOREIGN KEY ("supersedes_id") REFERENCES "financial_document_kits"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "financial_document_kit_trips"
  DROP CONSTRAINT IF EXISTS "financial_document_kit_trips_kit_id_fkey";
ALTER TABLE "financial_document_kit_trips"
  ADD CONSTRAINT "financial_document_kit_trips_kit_id_fkey"
  FOREIGN KEY ("kit_id") REFERENCES "financial_document_kits"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "financial_document_kit_trips"
  DROP CONSTRAINT IF EXISTS "financial_document_kit_trips_trip_id_fkey";
ALTER TABLE "financial_document_kit_trips"
  ADD CONSTRAINT "financial_document_kit_trips_trip_id_fkey"
  FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "financial_document_kit_actions"
  DROP CONSTRAINT IF EXISTS "financial_document_kit_actions_kit_id_fkey";
ALTER TABLE "financial_document_kit_actions"
  ADD CONSTRAINT "financial_document_kit_actions_kit_id_fkey"
  FOREIGN KEY ("kit_id") REFERENCES "financial_document_kits"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "financial_document_kit_actions"
  DROP CONSTRAINT IF EXISTS "financial_document_kit_actions_actor_id_fkey";
ALTER TABLE "financial_document_kit_actions"
  ADD CONSTRAINT "financial_document_kit_actions_actor_id_fkey"
  FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "invoices"
  DROP CONSTRAINT IF EXISTS "invoices_kit_id_fkey";
ALTER TABLE "invoices"
  ADD CONSTRAINT "invoices_kit_id_fkey"
  FOREIGN KEY ("kit_id") REFERENCES "financial_document_kits"("id") ON DELETE SET NULL ON UPDATE CASCADE;
