-- ТЗ 25: Взаиморасчёты перевозчика с РУСИНВЕСТ

ALTER TABLE "companies"
  ADD COLUMN IF NOT EXISTS "fast_payout_mode" TEXT NOT NULL DEFAULT 'on_request',
  ADD COLUMN IF NOT EXISTS "fast_payout_fee_percent" DECIMAL(5,2) NOT NULL DEFAULT 1.50,
  ADD COLUMN IF NOT EXISTS "standard_payout_delay_days" INTEGER NOT NULL DEFAULT 5;

ALTER TABLE "finance_records"
  ADD COLUMN IF NOT EXISTS "idle_accrual" DECIMAL(12,2),
  ADD COLUMN IF NOT EXISTS "extra_service_accrual" DECIMAL(12,2),
  ADD COLUMN IF NOT EXISTS "planned_payout_at" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "settlement_adjustments" (
  "id" TEXT NOT NULL,
  "company_id" TEXT NOT NULL,
  "trip_id" TEXT,
  "kind" TEXT NOT NULL,
  "category" TEXT NOT NULL DEFAULT 'other',
  "amount" DECIMAL(14,2) NOT NULL,
  "basis" TEXT NOT NULL,
  "comment" TEXT,
  "source_module" TEXT,
  "source_id" TEXT,
  "source_href" TEXT,
  "created_by_user_id" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "settlement_adjustments_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "settlement_discrepancies" (
  "id" TEXT NOT NULL,
  "company_id" TEXT NOT NULL,
  "trip_id" TEXT NOT NULL,
  "amount" DECIMAL(14,2) NOT NULL,
  "description" TEXT NOT NULL,
  "file_path" TEXT,
  "file_name" TEXT,
  "file_size" INTEGER,
  "mime_type" TEXT,
  "status" TEXT NOT NULL DEFAULT 'reported',
  "assigned_user_id" TEXT,
  "created_by_user_id" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "closed_at" TIMESTAMP(3),
  CONSTRAINT "settlement_discrepancies_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "settlement_discrepancy_events" (
  "id" TEXT NOT NULL,
  "discrepancy_id" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "comment" TEXT,
  "actor_id" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "settlement_discrepancy_events_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "settlement_payout_requests" (
  "id" TEXT NOT NULL,
  "company_id" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'requested',
  "mode" TEXT NOT NULL DEFAULT 'on_request',
  "accrued_amount" DECIMAL(14,2) NOT NULL,
  "fee_amount" DECIMAL(14,2) NOT NULL,
  "offsets_amount" DECIMAL(14,2) NOT NULL,
  "net_amount" DECIMAL(14,2) NOT NULL,
  "comment" TEXT,
  "created_by_user_id" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "paid_at" TIMESTAMP(3),
  CONSTRAINT "settlement_payout_requests_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "settlement_payout_items" (
  "id" TEXT NOT NULL,
  "request_id" TEXT NOT NULL,
  "trip_id" TEXT NOT NULL,
  "accrued" DECIMAL(14,2) NOT NULL,
  "fee" DECIMAL(14,2) NOT NULL,
  "offsets" DECIMAL(14,2) NOT NULL,
  "net" DECIMAL(14,2) NOT NULL,
  "payment_id" TEXT,
  CONSTRAINT "settlement_payout_items_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "settlement_payout_items_payment_id_key" ON "settlement_payout_items"("payment_id");
CREATE INDEX IF NOT EXISTS "settlement_adjustments_company_id_created_at_idx" ON "settlement_adjustments"("company_id", "created_at");
CREATE INDEX IF NOT EXISTS "settlement_adjustments_trip_id_created_at_idx" ON "settlement_adjustments"("trip_id", "created_at");
CREATE INDEX IF NOT EXISTS "settlement_adjustments_source_module_source_id_idx" ON "settlement_adjustments"("source_module", "source_id");
CREATE INDEX IF NOT EXISTS "settlement_discrepancies_company_id_status_idx" ON "settlement_discrepancies"("company_id", "status");
CREATE INDEX IF NOT EXISTS "settlement_discrepancies_trip_id_created_at_idx" ON "settlement_discrepancies"("trip_id", "created_at");
CREATE INDEX IF NOT EXISTS "settlement_discrepancy_events_discrepancy_id_created_at_idx" ON "settlement_discrepancy_events"("discrepancy_id", "created_at");
CREATE INDEX IF NOT EXISTS "settlement_payout_requests_company_id_created_at_idx" ON "settlement_payout_requests"("company_id", "created_at");
CREATE INDEX IF NOT EXISTS "settlement_payout_requests_company_id_status_idx" ON "settlement_payout_requests"("company_id", "status");
CREATE INDEX IF NOT EXISTS "settlement_payout_items_trip_id_idx" ON "settlement_payout_items"("trip_id");

ALTER TABLE "settlement_adjustments"
  ADD CONSTRAINT "settlement_adjustments_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "settlement_adjustments_trip_id_fkey" FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "settlement_adjustments_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "settlement_discrepancies"
  ADD CONSTRAINT "settlement_discrepancies_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "settlement_discrepancies_trip_id_fkey" FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "settlement_discrepancies_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "settlement_discrepancies_assigned_user_id_fkey" FOREIGN KEY ("assigned_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "settlement_discrepancy_events"
  ADD CONSTRAINT "settlement_discrepancy_events_discrepancy_id_fkey" FOREIGN KEY ("discrepancy_id") REFERENCES "settlement_discrepancies"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "settlement_discrepancy_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "settlement_payout_requests"
  ADD CONSTRAINT "settlement_payout_requests_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "settlement_payout_requests_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "settlement_payout_items"
  ADD CONSTRAINT "settlement_payout_items_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "settlement_payout_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "settlement_payout_items_trip_id_fkey" FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "settlement_payout_items_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
