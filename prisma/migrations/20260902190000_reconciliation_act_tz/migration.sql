-- ТЗ «Акт сверки» для перевозчика: договоры, версии, строки, расхождения, события

ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "kpp" TEXT;
ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "ogrn" TEXT;

CREATE TABLE IF NOT EXISTS "platform_contracts" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT 'Договор транспортной экспедиции',
    "signed_at" DATE,
    "valid_from" DATE,
    "valid_to" DATE,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "platform_contracts_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "platform_contracts_company_id_number_key" ON "platform_contracts"("company_id", "number");
CREATE INDEX IF NOT EXISTS "platform_contracts_company_id_is_active_idx" ON "platform_contracts"("company_id", "is_active");
ALTER TABLE "platform_contracts" DROP CONSTRAINT IF EXISTS "platform_contracts_company_id_fkey";
ALTER TABLE "platform_contracts"
  ADD CONSTRAINT "platform_contracts_company_id_fkey"
  FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "reconciliation_requests" ADD COLUMN IF NOT EXISTS "contract_id" TEXT;
ALTER TABLE "reconciliation_requests" ADD COLUMN IF NOT EXISTS "number" TEXT;
ALTER TABLE "reconciliation_requests" ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "reconciliation_requests" ADD COLUMN IF NOT EXISTS "parent_act_id" TEXT;
ALTER TABLE "reconciliation_requests" ADD COLUMN IF NOT EXISTS "fingerprint" TEXT;
ALTER TABLE "reconciliation_requests" ADD COLUMN IF NOT EXISTS "opening_balance" DECIMAL(14,2) NOT NULL DEFAULT 0;
ALTER TABLE "reconciliation_requests" ADD COLUMN IF NOT EXISTS "accrued_amount" DECIMAL(14,2) NOT NULL DEFAULT 0;
ALTER TABLE "reconciliation_requests" ADD COLUMN IF NOT EXISTS "paid_amount" DECIMAL(14,2) NOT NULL DEFAULT 0;
ALTER TABLE "reconciliation_requests" ADD COLUMN IF NOT EXISTS "adjustment_amount" DECIMAL(14,2) NOT NULL DEFAULT 0;
ALTER TABLE "reconciliation_requests" ADD COLUMN IF NOT EXISTS "closing_balance" DECIMAL(14,2) NOT NULL DEFAULT 0;
ALTER TABLE "reconciliation_requests" ADD COLUMN IF NOT EXISTS "turnover_amount" DECIMAL(14,2) NOT NULL DEFAULT 0;
ALTER TABLE "reconciliation_requests" ADD COLUMN IF NOT EXISTS "trip_count" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "reconciliation_requests" ADD COLUMN IF NOT EXISTS "generated_by_id" TEXT;
ALTER TABLE "reconciliation_requests" ADD COLUMN IF NOT EXISTS "sent_at" TIMESTAMP(3);
ALTER TABLE "reconciliation_requests" ADD COLUMN IF NOT EXISTS "sent_to" TEXT;
ALTER TABLE "reconciliation_requests" ADD COLUMN IF NOT EXISTS "agreed_at" TIMESTAMP(3);
ALTER TABLE "reconciliation_requests" ADD COLUMN IF NOT EXISTS "agreed_by_id" TEXT;
ALTER TABLE "reconciliation_requests" ADD COLUMN IF NOT EXISTS "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

UPDATE "reconciliation_requests" SET "status" = 'generated' WHERE "status" IN ('ready', 'pending');
UPDATE "reconciliation_requests" SET "status" = 'cancelled' WHERE "status" = 'error';

WITH numbered AS (
  SELECT
    id,
    'AS-' || EXTRACT(YEAR FROM period_from)::text || '-' ||
      LPAD(ROW_NUMBER() OVER (ORDER BY created_at)::text, 6, '0') AS num
  FROM "reconciliation_requests"
  WHERE "number" IS NULL
)
UPDATE "reconciliation_requests" r
SET "number" = n.num
FROM numbered n
WHERE r.id = n.id;

CREATE UNIQUE INDEX IF NOT EXISTS "reconciliation_requests_number_key" ON "reconciliation_requests"("number");
CREATE INDEX IF NOT EXISTS "reconciliation_requests_company_id_status_idx" ON "reconciliation_requests"("company_id", "status");
CREATE INDEX IF NOT EXISTS "reconciliation_requests_company_period_idx" ON "reconciliation_requests"("company_id", "period_from", "period_to");

ALTER TABLE "reconciliation_requests" DROP CONSTRAINT IF EXISTS "reconciliation_requests_contract_id_fkey";
ALTER TABLE "reconciliation_requests"
  ADD CONSTRAINT "reconciliation_requests_contract_id_fkey"
  FOREIGN KEY ("contract_id") REFERENCES "platform_contracts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "reconciliation_requests" DROP CONSTRAINT IF EXISTS "reconciliation_requests_parent_act_id_fkey";
ALTER TABLE "reconciliation_requests"
  ADD CONSTRAINT "reconciliation_requests_parent_act_id_fkey"
  FOREIGN KEY ("parent_act_id") REFERENCES "reconciliation_requests"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "reconciliation_requests" DROP CONSTRAINT IF EXISTS "reconciliation_requests_generated_by_id_fkey";
ALTER TABLE "reconciliation_requests"
  ADD CONSTRAINT "reconciliation_requests_generated_by_id_fkey"
  FOREIGN KEY ("generated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "reconciliation_requests" DROP CONSTRAINT IF EXISTS "reconciliation_requests_agreed_by_id_fkey";
ALTER TABLE "reconciliation_requests"
  ADD CONSTRAINT "reconciliation_requests_agreed_by_id_fkey"
  FOREIGN KEY ("agreed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "reconciliation_act_lines" (
    "id" TEXT NOT NULL,
    "act_id" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL,
    "line_kind" TEXT NOT NULL,
    "date" DATE,
    "document_type" TEXT,
    "document_number" TEXT,
    "description" TEXT NOT NULL,
    "debit" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "credit" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "balance" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "source_type" TEXT,
    "source_id" TEXT,
    "trip_id" TEXT,
    "payload_json" JSONB,
    CONSTRAINT "reconciliation_act_lines_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "reconciliation_act_lines_act_id_sort_order_idx" ON "reconciliation_act_lines"("act_id", "sort_order");
ALTER TABLE "reconciliation_act_lines" DROP CONSTRAINT IF EXISTS "reconciliation_act_lines_act_id_fkey";
ALTER TABLE "reconciliation_act_lines"
  ADD CONSTRAINT "reconciliation_act_lines_act_id_fkey"
  FOREIGN KEY ("act_id") REFERENCES "reconciliation_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "reconciliation_discrepancies" (
    "id" TEXT NOT NULL,
    "act_id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'reported',
    "amount" DECIMAL(14,2) NOT NULL,
    "comment" TEXT NOT NULL,
    "file_name" TEXT,
    "file_path" TEXT,
    "file_size" INTEGER,
    "mime_type" TEXT,
    "reported_by_id" TEXT NOT NULL,
    "taken_by_id" TEXT,
    "taken_at" TIMESTAMP(3),
    "resolved_at" TIMESTAMP(3),
    "resolution_note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "reconciliation_discrepancies_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "reconciliation_discrepancies_act_id_created_at_idx" ON "reconciliation_discrepancies"("act_id", "created_at");
ALTER TABLE "reconciliation_discrepancies" DROP CONSTRAINT IF EXISTS "reconciliation_discrepancies_act_id_fkey";
ALTER TABLE "reconciliation_discrepancies"
  ADD CONSTRAINT "reconciliation_discrepancies_act_id_fkey"
  FOREIGN KEY ("act_id") REFERENCES "reconciliation_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "reconciliation_discrepancies" DROP CONSTRAINT IF EXISTS "reconciliation_discrepancies_reported_by_id_fkey";
ALTER TABLE "reconciliation_discrepancies"
  ADD CONSTRAINT "reconciliation_discrepancies_reported_by_id_fkey"
  FOREIGN KEY ("reported_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "reconciliation_discrepancies" DROP CONSTRAINT IF EXISTS "reconciliation_discrepancies_taken_by_id_fkey";
ALTER TABLE "reconciliation_discrepancies"
  ADD CONSTRAINT "reconciliation_discrepancies_taken_by_id_fkey"
  FOREIGN KEY ("taken_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "reconciliation_act_events" (
    "id" TEXT NOT NULL,
    "act_id" TEXT NOT NULL,
    "discrepancy_id" TEXT,
    "type" TEXT NOT NULL,
    "actor_name" TEXT NOT NULL,
    "actor_role" TEXT,
    "actor_id" TEXT,
    "payload_json" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "reconciliation_act_events_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "reconciliation_act_events_act_id_created_at_idx" ON "reconciliation_act_events"("act_id", "created_at");
ALTER TABLE "reconciliation_act_events" DROP CONSTRAINT IF EXISTS "reconciliation_act_events_act_id_fkey";
ALTER TABLE "reconciliation_act_events"
  ADD CONSTRAINT "reconciliation_act_events_act_id_fkey"
  FOREIGN KEY ("act_id") REFERENCES "reconciliation_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "reconciliation_act_events" DROP CONSTRAINT IF EXISTS "reconciliation_act_events_discrepancy_id_fkey";
ALTER TABLE "reconciliation_act_events"
  ADD CONSTRAINT "reconciliation_act_events_discrepancy_id_fkey"
  FOREIGN KEY ("discrepancy_id") REFERENCES "reconciliation_discrepancies"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "reconciliation_act_events" DROP CONSTRAINT IF EXISTS "reconciliation_act_events_actor_id_fkey";
ALTER TABLE "reconciliation_act_events"
  ADD CONSTRAINT "reconciliation_act_events_actor_id_fkey"
  FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
