-- Контроль топлива: расширяем журнал заправок до системы контроля ГСМ

ALTER TABLE "fuel_refuels" ADD COLUMN IF NOT EXISTS "driver_id" TEXT;
ALTER TABLE "fuel_refuels" ADD COLUMN IF NOT EXISTS "trip_id" TEXT;
ALTER TABLE "fuel_refuels" ADD COLUMN IF NOT EXISTS "kind" TEXT NOT NULL DEFAULT 'refuel';
ALTER TABLE "fuel_refuels" ADD COLUMN IF NOT EXISTS "source" TEXT NOT NULL DEFAULT 'manual';
ALTER TABLE "fuel_refuels" ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'confirmed';
ALTER TABLE "fuel_refuels" ADD COLUMN IF NOT EXISTS "transaction_id" TEXT;
ALTER TABLE "fuel_refuels" ADD COLUMN IF NOT EXISTS "odometer_source" TEXT;
ALTER TABLE "fuel_refuels" ADD COLUMN IF NOT EXISTS "odometer_at" TIMESTAMP(3);
ALTER TABLE "fuel_refuels" ADD COLUMN IF NOT EXISTS "consumption_l_per_100km" DOUBLE PRECISION;
ALTER TABLE "fuel_refuels" ADD COLUMN IF NOT EXISTS "fuel_level_before" DOUBLE PRECISION;
ALTER TABLE "fuel_refuels" ADD COLUMN IF NOT EXISTS "fuel_level_after" DOUBLE PRECISION;
ALTER TABLE "fuel_refuels" ADD COLUMN IF NOT EXISTS "fuel_level_source" TEXT;
ALTER TABLE "fuel_refuels" ADD COLUMN IF NOT EXISTS "dut_delta_liters" DOUBLE PRECISION;
ALTER TABLE "fuel_refuels" ADD COLUMN IF NOT EXISTS "discrepancy_liters" DOUBLE PRECISION;
ALTER TABLE "fuel_refuels" ADD COLUMN IF NOT EXISTS "geo_lat" DOUBLE PRECISION;
ALTER TABLE "fuel_refuels" ADD COLUMN IF NOT EXISTS "geo_lng" DOUBLE PRECISION;
ALTER TABLE "fuel_refuels" ADD COLUMN IF NOT EXISTS "geo_address" TEXT;
ALTER TABLE "fuel_refuels" ADD COLUMN IF NOT EXISTS "ignition_on" BOOLEAN;
ALTER TABLE "fuel_refuels" ADD COLUMN IF NOT EXISTS "parking_duration_min" DOUBLE PRECISION;
ALTER TABLE "fuel_refuels" ADD COLUMN IF NOT EXISTS "idle_minutes" DOUBLE PRECISION;
ALTER TABLE "fuel_refuels" ADD COLUMN IF NOT EXISTS "idle_liters_estimate" DOUBLE PRECISION;
ALTER TABLE "fuel_refuels" ADD COLUMN IF NOT EXISTS "flags" JSONB;
ALTER TABLE "fuel_refuels" ADD COLUMN IF NOT EXISTS "merged_from_ids" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "fuel_refuels" ADD COLUMN IF NOT EXISTS "financed_from_trip" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "fuel_refuels" ADD COLUMN IF NOT EXISTS "trip_money_payment_id" TEXT;
ALTER TABLE "fuel_refuels" ADD COLUMN IF NOT EXISTS "vehicle_expense_id" TEXT;
ALTER TABLE "fuel_refuels" ADD COLUMN IF NOT EXISTS "finance_synced" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "fuel_refuels" ADD COLUMN IF NOT EXISTS "problem_id" TEXT;
ALTER TABLE "fuel_refuels" ADD COLUMN IF NOT EXISTS "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

UPDATE "fuel_refuels"
SET "status" = CASE
  WHEN "validation_status" = 'suspicious' THEN 'needs_review'
  WHEN "validation_status" = 'ok' THEN 'confirmed'
  ELSE COALESCE(NULLIF("status", ''), 'confirmed')
END
WHERE "status" IS NULL OR "status" = 'confirmed';

UPDATE "fuel_refuels"
SET "status" = 'needs_review'
WHERE "validation_status" = 'suspicious' AND "status" = 'confirmed';

CREATE UNIQUE INDEX IF NOT EXISTS "fuel_refuels_trip_money_payment_id_key" ON "fuel_refuels"("trip_money_payment_id");
CREATE INDEX IF NOT EXISTS "fuel_refuels_company_id_vehicle_id_refueled_at_idx" ON "fuel_refuels"("company_id", "vehicle_id", "refueled_at");
CREATE INDEX IF NOT EXISTS "fuel_refuels_company_id_status_idx" ON "fuel_refuels"("company_id", "status");
CREATE INDEX IF NOT EXISTS "fuel_refuels_company_id_transaction_id_idx" ON "fuel_refuels"("company_id", "transaction_id");

DO $$ BEGIN
  ALTER TABLE "fuel_refuels" ADD CONSTRAINT "fuel_refuels_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "drivers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "fuel_refuels" ADD CONSTRAINT "fuel_refuels_trip_id_fkey" FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "fuel_refuels" ADD CONSTRAINT "fuel_refuels_trip_money_payment_id_fkey" FOREIGN KEY ("trip_money_payment_id") REFERENCES "trip_money_payments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "fuel_refuels" ADD CONSTRAINT "fuel_refuels_problem_id_fkey" FOREIGN KEY ("problem_id") REFERENCES "fleet_problems"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "fuel_operation_files" (
  "id" TEXT NOT NULL,
  "operation_id" TEXT NOT NULL,
  "file_name" TEXT NOT NULL,
  "file_path" TEXT NOT NULL,
  "mime_type" TEXT,
  "size_bytes" INTEGER,
  "kind" TEXT NOT NULL DEFAULT 'document',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "fuel_operation_files_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "fuel_operation_files_operation_id_idx" ON "fuel_operation_files"("operation_id");

DO $$ BEGIN
  ALTER TABLE "fuel_operation_files" ADD CONSTRAINT "fuel_operation_files_operation_id_fkey" FOREIGN KEY ("operation_id") REFERENCES "fuel_refuels"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "fuel_operation_audits" (
  "id" TEXT NOT NULL,
  "operation_id" TEXT NOT NULL,
  "actor_user_id" TEXT,
  "actor_name" TEXT NOT NULL,
  "field" TEXT NOT NULL,
  "old_value" TEXT,
  "new_value" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "fuel_operation_audits_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "fuel_operation_audits_operation_id_created_at_idx" ON "fuel_operation_audits"("operation_id", "created_at");

DO $$ BEGIN
  ALTER TABLE "fuel_operation_audits" ADD CONSTRAINT "fuel_operation_audits_operation_id_fkey" FOREIGN KEY ("operation_id") REFERENCES "fuel_refuels"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "fuel_operation_audits" ADD CONSTRAINT "fuel_operation_audits_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "fuel_level_samples" (
  "id" TEXT NOT NULL,
  "company_id" TEXT NOT NULL,
  "vehicle_id" TEXT NOT NULL,
  "recorded_at" TIMESTAMP(3) NOT NULL,
  "level_liters" DOUBLE PRECISION NOT NULL,
  "source" TEXT NOT NULL,
  "ignition_on" BOOLEAN,
  "is_moving" BOOLEAN,
  "speed_kmh" DOUBLE PRECISION,
  "odometer_km" DOUBLE PRECISION,
  "engine_hours" DOUBLE PRECISION,
  "geo_lat" DOUBLE PRECISION,
  "geo_lng" DOUBLE PRECISION,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "fuel_level_samples_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "fuel_level_samples_vehicle_id_recorded_at_idx" ON "fuel_level_samples"("vehicle_id", "recorded_at");
CREATE INDEX IF NOT EXISTS "fuel_level_samples_company_id_recorded_at_idx" ON "fuel_level_samples"("company_id", "recorded_at");

DO $$ BEGIN
  ALTER TABLE "fuel_level_samples" ADD CONSTRAINT "fuel_level_samples_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "fuel_level_samples" ADD CONSTRAINT "fuel_level_samples_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "fuel_alerts" (
  "id" TEXT NOT NULL,
  "company_id" TEXT NOT NULL,
  "vehicle_id" TEXT NOT NULL,
  "operation_id" TEXT,
  "kind" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'open',
  "title" TEXT NOT NULL,
  "detail" TEXT,
  "volume_liters" DOUBLE PRECISION,
  "occurred_at" TIMESTAMP(3) NOT NULL,
  "geo_lat" DOUBLE PRECISION,
  "geo_lng" DOUBLE PRECISION,
  "geo_address" TEXT,
  "ignition_on" BOOLEAN,
  "parking_duration_min" DOUBLE PRECISION,
  "payload" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "fuel_alerts_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "fuel_alerts_company_id_status_occurred_at_idx" ON "fuel_alerts"("company_id", "status", "occurred_at");
CREATE INDEX IF NOT EXISTS "fuel_alerts_vehicle_id_occurred_at_idx" ON "fuel_alerts"("vehicle_id", "occurred_at");

DO $$ BEGIN
  ALTER TABLE "fuel_alerts" ADD CONSTRAINT "fuel_alerts_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "fuel_alerts" ADD CONSTRAINT "fuel_alerts_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "fuel_alerts" ADD CONSTRAINT "fuel_alerts_operation_id_fkey" FOREIGN KEY ("operation_id") REFERENCES "fuel_refuels"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "fuel_telematics_states" (
  "vehicle_id" TEXT NOT NULL,
  "company_id" TEXT NOT NULL,
  "last_glonass_at" TIMESTAMP(3),
  "last_dut_at" TIMESTAMP(3),
  "last_can_at" TIMESTAMP(3),
  "last_level_liters" DOUBLE PRECISION,
  "last_level_source" TEXT,
  "last_odometer_km" DOUBLE PRECISION,
  "calculated_level_liters" DOUBLE PRECISION,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "fuel_telematics_states_pkey" PRIMARY KEY ("vehicle_id")
);

CREATE INDEX IF NOT EXISTS "fuel_telematics_states_company_id_idx" ON "fuel_telematics_states"("company_id");

DO $$ BEGIN
  ALTER TABLE "fuel_telematics_states" ADD CONSTRAINT "fuel_telematics_states_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "fuel_telematics_states" ADD CONSTRAINT "fuel_telematics_states_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
