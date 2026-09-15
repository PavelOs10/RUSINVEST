-- Учёт шин и покрышек: жизненный цикл, события, комплекты, замеры, файлы

ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "tire_seq" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "fleet_problems" ADD COLUMN IF NOT EXISTS "tire_id" TEXT;
CREATE INDEX IF NOT EXISTS "fleet_problems_tire_id_idx" ON "fleet_problems"("tire_id");

ALTER TABLE "vehicle_expenses" ADD COLUMN IF NOT EXISTS "tire_id" TEXT;
CREATE INDEX IF NOT EXISTS "vehicle_expenses_tire_id_idx" ON "vehicle_expenses"("tire_id");

ALTER TABLE "tires" ADD COLUMN IF NOT EXISTS "warehouse_id" TEXT;
ALTER TABLE "tires" ADD COLUMN IF NOT EXISTS "warehouse_zone" TEXT;
ALTER TABLE "tires" ADD COLUMN IF NOT EXISTS "location_kind" TEXT;
ALTER TABLE "tires" ADD COLUMN IF NOT EXISTS "spare_part_id" TEXT;
ALTER TABLE "tires" ADD COLUMN IF NOT EXISTS "set_id" TEXT;
ALTER TABLE "tires" ADD COLUMN IF NOT EXISTS "position_code" TEXT;
ALTER TABLE "tires" ADD COLUMN IF NOT EXISTS "axle_index" INTEGER;
ALTER TABLE "tires" ADD COLUMN IF NOT EXISTS "inner_outer" TEXT;
ALTER TABLE "tires" ADD COLUMN IF NOT EXISTS "serial_number" TEXT;
ALTER TABLE "tires" ADD COLUMN IF NOT EXISTS "construction_type" TEXT;
ALTER TABLE "tires" ADD COLUMN IF NOT EXISTS "dot_code" TEXT;
ALTER TABLE "tires" ADD COLUMN IF NOT EXISTS "production_week" INTEGER;
ALTER TABLE "tires" ADD COLUMN IF NOT EXISTS "production_year" INTEGER;
ALTER TABLE "tires" ADD COLUMN IF NOT EXISTS "produced_at" TIMESTAMP(3);
ALTER TABLE "tires" ADD COLUMN IF NOT EXISTS "current_tread_mm" DOUBLE PRECISION;
ALTER TABLE "tires" ADD COLUMN IF NOT EXISTS "initial_tread_mm" DOUBLE PRECISION;
ALTER TABLE "tires" ADD COLUMN IF NOT EXISTS "pressure_bar" DOUBLE PRECISION;
ALTER TABLE "tires" ADD COLUMN IF NOT EXISTS "temperature_c" DOUBLE PRECISION;
ALTER TABLE "tires" ADD COLUMN IF NOT EXISTS "min_pressure_bar" DOUBLE PRECISION;
ALTER TABLE "tires" ADD COLUMN IF NOT EXISTS "max_pressure_bar" DOUBLE PRECISION;
ALTER TABLE "tires" ADD COLUMN IF NOT EXISTS "purchase_vat" DECIMAL(12,2);
ALTER TABLE "tires" ADD COLUMN IF NOT EXISTS "purchase_supplier" TEXT;
ALTER TABLE "tires" ADD COLUMN IF NOT EXISTS "purchase_document" TEXT;
ALTER TABLE "tires" ADD COLUMN IF NOT EXISTS "mileage_accumulated_km" DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE "tires" ADD COLUMN IF NOT EXISTS "mileage_at_install_km" DOUBLE PRECISION;
ALTER TABLE "tires" ADD COLUMN IF NOT EXISTS "installed_at" TIMESTAMP(3);
ALTER TABLE "tires" ADD COLUMN IF NOT EXISTS "mileage_after_restore_km" DOUBLE PRECISION;
ALTER TABLE "tires" ADD COLUMN IF NOT EXISTS "restore_count" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "tires" ADD COLUMN IF NOT EXISTS "qr_code" TEXT;
ALTER TABLE "tires" ADD COLUMN IF NOT EXISTS "rfid" TEXT;
ALTER TABLE "tires" ADD COLUMN IF NOT EXISTS "last_mileage_sync_at" TIMESTAMP(3);
ALTER TABLE "tires" ADD COLUMN IF NOT EXISTS "written_off_at" TIMESTAMP(3);
ALTER TABLE "tires" ADD COLUMN IF NOT EXISTS "write_off_reason" TEXT;

DROP INDEX IF EXISTS "tires_company_id_number_idx";
CREATE UNIQUE INDEX IF NOT EXISTS "tires_company_id_number_key" ON "tires"("company_id", "number");
CREATE INDEX IF NOT EXISTS "tires_company_id_status_idx" ON "tires"("company_id", "status");
CREATE INDEX IF NOT EXISTS "tires_company_id_vehicle_id_idx" ON "tires"("company_id", "vehicle_id");
CREATE INDEX IF NOT EXISTS "tires_set_id_idx" ON "tires"("set_id");

CREATE TABLE IF NOT EXISTS "tire_sets" (
  "id" TEXT NOT NULL,
  "company_id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "seasonality" TEXT,
  "purpose" TEXT,
  "vehicle_id" TEXT,
  "rotation_interval_km" DOUBLE PRECISION,
  "last_rotation_at" TIMESTAMP(3),
  "last_rotation_odometer" DOUBLE PRECISION,
  "comment" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "tire_sets_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "tire_sets_company_id_idx" ON "tire_sets"("company_id");

CREATE TABLE IF NOT EXISTS "tire_events" (
  "id" TEXT NOT NULL,
  "company_id" TEXT NOT NULL,
  "tire_id" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "occurred_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "vehicle_id" TEXT,
  "position_code" TEXT,
  "odometer_km" DOUBLE PRECISION,
  "tire_mileage_km" DOUBLE PRECISION,
  "tread_mm" DOUBLE PRECISION,
  "pressure_bar" DOUBLE PRECISION,
  "temperature_c" DOUBLE PRECISION,
  "cost" DECIMAL(12,2),
  "reason" TEXT,
  "comment" TEXT,
  "location_kind" TEXT,
  "warehouse_id" TEXT,
  "problem_id" TEXT,
  "inspection_id" TEXT,
  "actor_user_id" TEXT,
  "actor_name" TEXT,
  "payload_json" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "tire_events_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "tire_events_tire_id_occurred_at_idx" ON "tire_events"("tire_id", "occurred_at");
CREATE INDEX IF NOT EXISTS "tire_events_company_id_type_idx" ON "tire_events"("company_id", "type");

CREATE TABLE IF NOT EXISTS "tire_measurements" (
  "id" TEXT NOT NULL,
  "tire_id" TEXT NOT NULL,
  "measured_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "inner_mm" DOUBLE PRECISION,
  "center_mm" DOUBLE PRECISION,
  "outer_mm" DOUBLE PRECISION,
  "average_mm" DOUBLE PRECISION NOT NULL,
  "min_mm" DOUBLE PRECISION NOT NULL,
  "uneven_wear" BOOLEAN NOT NULL DEFAULT false,
  "pressure_bar" DOUBLE PRECISION,
  "temperature_c" DOUBLE PRECISION,
  "actor_user_id" TEXT,
  "actor_name" TEXT,
  "comment" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "tire_measurements_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "tire_measurements_tire_id_measured_at_idx" ON "tire_measurements"("tire_id", "measured_at");

CREATE TABLE IF NOT EXISTS "tire_files" (
  "id" TEXT NOT NULL,
  "tire_id" TEXT NOT NULL,
  "file_name" TEXT NOT NULL,
  "file_path" TEXT NOT NULL,
  "mime_type" TEXT,
  "size_bytes" INTEGER,
  "kind" TEXT NOT NULL DEFAULT 'photo',
  "actor_user_id" TEXT,
  "actor_name" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "tire_files_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "tire_files_tire_id_idx" ON "tire_files"("tire_id");

CREATE TABLE IF NOT EXISTS "tire_audits" (
  "id" TEXT NOT NULL,
  "tire_id" TEXT NOT NULL,
  "actor_user_id" TEXT,
  "actor_name" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "field" TEXT,
  "old_value" TEXT,
  "new_value" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "tire_audits_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "tire_audits_tire_id_created_at_idx" ON "tire_audits"("tire_id", "created_at");

DO $$ BEGIN
  ALTER TABLE "tire_sets" ADD CONSTRAINT "tire_sets_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "tire_sets" ADD CONSTRAINT "tire_sets_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "tires" ADD CONSTRAINT "tires_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouse_locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "tires" ADD CONSTRAINT "tires_spare_part_id_fkey" FOREIGN KEY ("spare_part_id") REFERENCES "spare_parts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "tires" ADD CONSTRAINT "tires_set_id_fkey" FOREIGN KEY ("set_id") REFERENCES "tire_sets"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "tire_events" ADD CONSTRAINT "tire_events_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "tire_events" ADD CONSTRAINT "tire_events_tire_id_fkey" FOREIGN KEY ("tire_id") REFERENCES "tires"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "tire_events" ADD CONSTRAINT "tire_events_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "tire_events" ADD CONSTRAINT "tire_events_problem_id_fkey" FOREIGN KEY ("problem_id") REFERENCES "fleet_problems"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "tire_events" ADD CONSTRAINT "tire_events_inspection_id_fkey" FOREIGN KEY ("inspection_id") REFERENCES "driver_inspections"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "tire_measurements" ADD CONSTRAINT "tire_measurements_tire_id_fkey" FOREIGN KEY ("tire_id") REFERENCES "tires"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "tire_files" ADD CONSTRAINT "tire_files_tire_id_fkey" FOREIGN KEY ("tire_id") REFERENCES "tires"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "tire_audits" ADD CONSTRAINT "tire_audits_tire_id_fkey" FOREIGN KEY ("tire_id") REFERENCES "tires"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "fleet_problems" ADD CONSTRAINT "fleet_problems_tire_id_fkey" FOREIGN KEY ("tire_id") REFERENCES "tires"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE "vehicle_expenses" ADD CONSTRAINT "vehicle_expenses_tire_id_fkey" FOREIGN KEY ("tire_id") REFERENCES "tires"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
