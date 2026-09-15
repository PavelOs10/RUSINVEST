-- Accidents / insurance cases TZ: full lifecycle

ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "accident_seq" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "case_number" TEXT;
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "trailer_id" TEXT;
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "trip_id" TEXT;
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "geo_source" TEXT;
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "vehicle_make_model" TEXT;
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "vehicle_plate" TEXT;
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "vehicle_vin" TEXT;
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "vehicle_sts" TEXT;
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "vehicle_policy_number" TEXT;
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "odometer_km" DOUBLE PRECISION;
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "trip_number" TEXT;
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "container_number" TEXT;
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "cargo_name" TEXT;
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "customer_name" TEXT;
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "route_label" TEXT;
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "can_continue" TEXT;
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "severity" TEXT;
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "injured" TEXT;
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "registration_method" TEXT;
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "vehicle_state" TEXT NOT NULL DEFAULT 'on_line';
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "driver_change_history" JSONB;
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "next_action" TEXT;
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "next_action_due_at" TIMESTAMP(3);
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "responsible_user_id" TEXT;
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "responsible_name" TEXT;
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "insurer_name" TEXT;
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "insurer_contact" TEXT;
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "insurer_case_registered_at" TIMESTAMP(3);
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "policy_type" TEXT;
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "policy_number" TEXT;
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "policy_valid_from" TIMESTAMP(3);
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "policy_valid_to" TIMESTAMP(3);
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "franchise_amount" DECIMAL(12,2);
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "estimated_damage" DECIMAL(12,2);
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "expert_assessment" DECIMAL(12,2);
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "agreed_amount" DECIMAL(12,2);
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "actual_repair_cost" DECIMAL(12,2);
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "claimed_amount" DECIMAL(12,2);
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "approved_amount" DECIMAL(12,2);
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "paid_amount" DECIMAL(12,2);
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "paid_at" TIMESTAMP(3);
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "uncovered_damage" DECIMAL(12,2);
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "driver_debt_amount" DECIMAL(12,2);
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "driver_debt_reason" TEXT;
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "driver_debt_author_id" TEXT;
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "driver_debt_author_name" TEXT;
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "driver_debt_at" TIMESTAMP(3);
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "sto_name" TEXT;
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "sto_appointment_at" TIMESTAMP(3);
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "vehicle_handed_at" TIMESTAMP(3);
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "repair_planned_end_at" TIMESTAMP(3);
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "repair_actual_end_at" TIMESTAMP(3);
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "repair_works" TEXT;
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "repair_cost" DECIMAL(12,2);
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "work_order_id" TEXT;
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "evacuation_company" TEXT;
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "evacuation_phone" TEXT;
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "evacuation_address" TEXT;
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "evacuation_cost" DECIMAL(12,2);
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "evacuation_status" TEXT;
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "unavailable_from" TIMESTAMP(3);
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "unavailable_until" TIMESTAMP(3);
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "returned_to_line_at" TIMESTAMP(3);
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "lost_revenue_estimate" DECIMAL(12,2);
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "cancelled_at" TIMESTAMP(3);
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "cancelled_by_user_id" TEXT;
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "cancelled_by_name" TEXT;
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "cancel_reason" TEXT;
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "closed_at" TIMESTAMP(3);
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "closed_by_user_id" TEXT;
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "insurer_external_id" TEXT;
ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "insurer_sync_status" TEXT;

UPDATE "accidents" SET status = 'in_repair' WHERE status = 'repair';

WITH numbered AS (
  SELECT id, company_id, created_at,
    ROW_NUMBER() OVER (PARTITION BY company_id ORDER BY created_at) AS n
  FROM "accidents"
  WHERE case_number IS NULL OR case_number = ''
)
UPDATE "accidents" a
SET case_number = 'INC-' || EXTRACT(YEAR FROM a.created_at)::int || '-' || LPAD(numbered.n::text, 6, '0')
FROM numbered
WHERE a.id = numbered.id;

UPDATE "companies" c
SET accident_seq = GREATEST(
  c.accident_seq,
  COALESCE((
    SELECT MAX(SUBSTRING(a.case_number FROM '[0-9]+$')::int)
    FROM "accidents" a
    WHERE a.company_id = c.id AND a.case_number IS NOT NULL
  ), 0)
);

ALTER TABLE "accidents" ALTER COLUMN "case_number" SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "accidents_company_id_case_number_key" ON "accidents"("company_id", "case_number");
CREATE UNIQUE INDEX IF NOT EXISTS "accidents_work_order_id_key" ON "accidents"("work_order_id");
CREATE INDEX IF NOT EXISTS "accidents_company_id_occurred_at_idx" ON "accidents"("company_id", "occurred_at");
CREATE INDEX IF NOT EXISTS "accidents_vehicle_id_idx" ON "accidents"("vehicle_id");
CREATE INDEX IF NOT EXISTS "accidents_driver_id_idx" ON "accidents"("driver_id");

ALTER TABLE "accidents" ADD CONSTRAINT "accidents_trailer_id_fkey"
  FOREIGN KEY ("trailer_id") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "accidents" ADD CONSTRAINT "accidents_trip_id_fkey"
  FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "accidents" ADD CONSTRAINT "accidents_work_order_id_fkey"
  FOREIGN KEY ("work_order_id") REFERENCES "work_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "accident_participants" (
  "id" TEXT NOT NULL,
  "accident_id" TEXT NOT NULL,
  "name" TEXT,
  "organization" TEXT,
  "phone" TEXT,
  "vehicle" TEXT,
  "plate" TEXT,
  "insurer" TEXT,
  "policy" TEXT,
  "comment" TEXT,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "accident_participants_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "accident_participants_accident_id_idx" ON "accident_participants"("accident_id");
ALTER TABLE "accident_participants" ADD CONSTRAINT "accident_participants_accident_id_fkey"
  FOREIGN KEY ("accident_id") REFERENCES "accidents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "accident_files" (
  "id" TEXT NOT NULL,
  "accident_id" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "file_name" TEXT NOT NULL,
  "file_path" TEXT NOT NULL,
  "mime_type" TEXT,
  "size_bytes" INTEGER,
  "sha256" TEXT,
  "source" TEXT NOT NULL DEFAULT 'upload',
  "author_user_id" TEXT,
  "author_name" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "accident_files_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "accident_files_accident_id_category_idx" ON "accident_files"("accident_id", "category");
CREATE INDEX IF NOT EXISTS "accident_files_sha256_idx" ON "accident_files"("sha256");
ALTER TABLE "accident_files" ADD CONSTRAINT "accident_files_accident_id_fkey"
  FOREIGN KEY ("accident_id") REFERENCES "accidents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "accident_comments" (
  "id" TEXT NOT NULL,
  "accident_id" TEXT NOT NULL,
  "author_user_id" TEXT,
  "author_name" TEXT NOT NULL,
  "author_role" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "file_json" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "accident_comments_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "accident_comments_accident_id_created_at_idx" ON "accident_comments"("accident_id", "created_at");
ALTER TABLE "accident_comments" ADD CONSTRAINT "accident_comments_accident_id_fkey"
  FOREIGN KEY ("accident_id") REFERENCES "accidents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "accident_audits" (
  "id" TEXT NOT NULL,
  "accident_id" TEXT NOT NULL,
  "actor_user_id" TEXT,
  "actor_name" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "field" TEXT,
  "old_value" TEXT,
  "new_value" TEXT,
  "reason" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "accident_audits_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "accident_audits_accident_id_created_at_idx" ON "accident_audits"("accident_id", "created_at");
ALTER TABLE "accident_audits" ADD CONSTRAINT "accident_audits_accident_id_fkey"
  FOREIGN KEY ("accident_id") REFERENCES "accidents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "accident_expenses" (
  "id" TEXT NOT NULL,
  "accident_id" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "amount" DECIMAL(12,2) NOT NULL,
  "note" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "accident_expenses_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "accident_expenses_accident_id_idx" ON "accident_expenses"("accident_id");
ALTER TABLE "accident_expenses" ADD CONSTRAINT "accident_expenses_accident_id_fkey"
  FOREIGN KEY ("accident_id") REFERENCES "accidents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "accident_status_logs" (
  "id" TEXT NOT NULL,
  "accident_id" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "event" TEXT NOT NULL,
  "created_by" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "accident_status_logs_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "accident_status_logs_accident_id_created_at_idx" ON "accident_status_logs"("accident_id", "created_at");
ALTER TABLE "accident_status_logs" ADD CONSTRAINT "accident_status_logs_accident_id_fkey"
  FOREIGN KEY ("accident_id") REFERENCES "accidents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "accident_parts" (
  "id" TEXT NOT NULL,
  "accident_id" TEXT NOT NULL,
  "spare_part_id" TEXT NOT NULL,
  "warehouse_id" TEXT,
  "quantity_reserved" DOUBLE PRECISION NOT NULL,
  "quantity_used" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "status" TEXT NOT NULL DEFAULT 'reserved',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "accident_parts_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "accident_parts_accident_id_idx" ON "accident_parts"("accident_id");
ALTER TABLE "accident_parts" ADD CONSTRAINT "accident_parts_accident_id_fkey"
  FOREIGN KEY ("accident_id") REFERENCES "accidents"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "accident_parts" ADD CONSTRAINT "accident_parts_spare_part_id_fkey"
  FOREIGN KEY ("spare_part_id") REFERENCES "spare_parts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "accident_parts" ADD CONSTRAINT "accident_parts_warehouse_id_fkey"
  FOREIGN KEY ("warehouse_id") REFERENCES "warehouse_locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "fleet_problems" ADD COLUMN IF NOT EXISTS "accident_id" TEXT;
CREATE INDEX IF NOT EXISTS "fleet_problems_accident_id_idx" ON "fleet_problems"("accident_id");
ALTER TABLE "fleet_problems" ADD CONSTRAINT "fleet_problems_accident_id_fkey"
  FOREIGN KEY ("accident_id") REFERENCES "accidents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "vehicle_expenses" ADD COLUMN IF NOT EXISTS "accident_id" TEXT;
ALTER TABLE "vehicle_expenses" ADD CONSTRAINT "vehicle_expenses_accident_id_fkey"
  FOREIGN KEY ("accident_id") REFERENCES "accidents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "spare_part_movements" ADD COLUMN IF NOT EXISTS "accident_id" TEXT;
ALTER TABLE "spare_part_movements" ADD CONSTRAINT "spare_part_movements_accident_id_fkey"
  FOREIGN KEY ("accident_id") REFERENCES "accidents"("id") ON DELETE SET NULL ON UPDATE CASCADE;
