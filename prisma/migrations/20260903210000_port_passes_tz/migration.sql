-- ТЗ «Пропуска»: номер заявки, объект доступа, прицеп/рейс, оплата, история, файлы.

ALTER TABLE "port_passes" ADD COLUMN IF NOT EXISTS "pass_number" TEXT;
ALTER TABLE "port_passes" ADD COLUMN IF NOT EXISTS "port_object" TEXT;
ALTER TABLE "port_passes" ADD COLUMN IF NOT EXISTS "trailer_id" TEXT;
ALTER TABLE "port_passes" ADD COLUMN IF NOT EXISTS "trip_id" TEXT;
ALTER TABLE "port_passes" ADD COLUMN IF NOT EXISTS "amount_paid" DECIMAL(12,2);
ALTER TABLE "port_passes" ADD COLUMN IF NOT EXISTS "reject_reason" TEXT;
ALTER TABLE "port_passes" ADD COLUMN IF NOT EXISTS "refund_scenario" TEXT;
ALTER TABLE "port_passes" ADD COLUMN IF NOT EXISTS "issued_at" TIMESTAMP(3);
ALTER TABLE "port_passes" ADD COLUMN IF NOT EXISTS "vehicle_expense_id" TEXT;
ALTER TABLE "port_passes" ADD COLUMN IF NOT EXISTS "ledger_tx_id" TEXT;
ALTER TABLE "port_passes" ADD COLUMN IF NOT EXISTS "repeated_from_id" TEXT;
ALTER TABLE "port_passes" ADD COLUMN IF NOT EXISTS "pass_file_json" JSONB;
ALTER TABLE "port_passes" ADD COLUMN IF NOT EXISTS "docs_snapshot_json" JSONB;

WITH numbered AS (
  SELECT id, ROW_NUMBER() OVER (ORDER BY created_at, id) AS n
  FROM "port_passes"
  WHERE "pass_number" IS NULL OR "pass_number" = ''
)
UPDATE "port_passes" p
SET "pass_number" = 'PASS-' || LPAD(numbered.n::text, 6, '0')
FROM numbered
WHERE p.id = numbered.id;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "port_passes" WHERE "pass_number" IS NULL OR "pass_number" = '') THEN
    RAISE EXCEPTION 'port_passes.pass_number backfill failed';
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "port_passes_pass_number_key" ON "port_passes"("pass_number");
ALTER TABLE "port_passes" ALTER COLUMN "pass_number" SET NOT NULL;

CREATE INDEX IF NOT EXISTS "port_passes_company_id_status_idx" ON "port_passes"("company_id", "status");
CREATE INDEX IF NOT EXISTS "port_passes_vehicle_id_valid_to_idx" ON "port_passes"("vehicle_id", "valid_to");

CREATE TABLE IF NOT EXISTS "port_pass_status_logs" (
    "id" TEXT NOT NULL,
    "pass_id" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" TEXT,

    CONSTRAINT "port_pass_status_logs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "port_pass_comments" (
    "id" TEXT NOT NULL,
    "pass_id" TEXT NOT NULL,
    "author_name" TEXT NOT NULL,
    "author_role" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "file_json" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "port_pass_comments_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "port_pass_payments" (
    "id" TEXT NOT NULL,
    "pass_id" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "method" TEXT,
    "operation_ref" TEXT,
    "refund_amount" DECIMAL(12,2),
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "port_pass_payments_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "port_pass_status_logs_pass_id_created_at_idx" ON "port_pass_status_logs"("pass_id", "created_at");
CREATE INDEX IF NOT EXISTS "port_pass_comments_pass_id_created_at_idx" ON "port_pass_comments"("pass_id", "created_at");
CREATE INDEX IF NOT EXISTS "port_pass_payments_pass_id_idx" ON "port_pass_payments"("pass_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'port_passes_trailer_id_fkey'
  ) THEN
    ALTER TABLE "port_passes"
      ADD CONSTRAINT "port_passes_trailer_id_fkey"
      FOREIGN KEY ("trailer_id") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'port_passes_trip_id_fkey'
  ) THEN
    ALTER TABLE "port_passes"
      ADD CONSTRAINT "port_passes_trip_id_fkey"
      FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'port_pass_status_logs_pass_id_fkey'
  ) THEN
    ALTER TABLE "port_pass_status_logs"
      ADD CONSTRAINT "port_pass_status_logs_pass_id_fkey"
      FOREIGN KEY ("pass_id") REFERENCES "port_passes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'port_pass_comments_pass_id_fkey'
  ) THEN
    ALTER TABLE "port_pass_comments"
      ADD CONSTRAINT "port_pass_comments_pass_id_fkey"
      FOREIGN KEY ("pass_id") REFERENCES "port_passes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'port_pass_payments_pass_id_fkey'
  ) THEN
    ALTER TABLE "port_pass_payments"
      ADD CONSTRAINT "port_pass_payments_pass_id_fkey"
      FOREIGN KEY ("pass_id") REFERENCES "port_passes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
