-- Модуль «Проблемы» по ТЗ: поля, аудит, складской резерв, расходы ТС.

ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "problem_seq" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "vehicles"
  ADD COLUMN IF NOT EXISTS "default_problem_responsible_user_id" TEXT,
  ADD COLUMN IF NOT EXISTS "default_problem_responsible_name" TEXT;

ALTER TABLE "spare_parts"
  ADD COLUMN IF NOT EXISTS "reserved_quantity" DOUBLE PRECISION NOT NULL DEFAULT 0;

ALTER TABLE "fleet_problems"
  ADD COLUMN IF NOT EXISTS "number" TEXT,
  ADD COLUMN IF NOT EXISTS "trailer_id" TEXT,
  ADD COLUMN IF NOT EXISTS "driver_id" TEXT,
  ADD COLUMN IF NOT EXISTS "trip_id" TEXT,
  ADD COLUMN IF NOT EXISTS "category" TEXT NOT NULL DEFAULT 'other',
  ADD COLUMN IF NOT EXISTS "priority" TEXT NOT NULL DEFAULT 'medium',
  ADD COLUMN IF NOT EXISTS "discovered_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN IF NOT EXISTS "discovered_by_user_id" TEXT,
  ADD COLUMN IF NOT EXISTS "discovered_by_name" TEXT,
  ADD COLUMN IF NOT EXISTS "odometer_km" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "responsible_user_id" TEXT,
  ADD COLUMN IF NOT EXISTS "executor_type" TEXT,
  ADD COLUMN IF NOT EXISTS "executor_name" TEXT,
  ADD COLUMN IF NOT EXISTS "waiting_reason" TEXT,
  ADD COLUMN IF NOT EXISTS "source" TEXT NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS "source_inspection_id" TEXT,
  ADD COLUMN IF NOT EXISTS "source_reminder_id" TEXT,
  ADD COLUMN IF NOT EXISTS "operation_ban" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "repair_description" TEXT,
  ADD COLUMN IF NOT EXISTS "repaired_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "repair_odometer_km" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "labor_cost" DECIMAL(12,2),
  ADD COLUMN IF NOT EXISTS "parts_cost" DECIMAL(12,2),
  ADD COLUMN IF NOT EXISTS "total_cost" DECIMAL(12,2),
  ADD COLUMN IF NOT EXISTS "work_order_id" TEXT,
  ADD COLUMN IF NOT EXISTS "comment" TEXT,
  ADD COLUMN IF NOT EXISTS "closed_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "closed_by_user_id" TEXT,
  ADD COLUMN IF NOT EXISTS "due_soon_notified_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "overdue_notified_at" TIMESTAMP(3);

UPDATE "fleet_problems" SET "discovered_at" = "created_at" WHERE "discovered_at" IS NULL;
UPDATE "fleet_problems" SET "status" = 'open' WHERE "status" = 'overdue';

WITH numbered AS (
  SELECT id, "company_id",
    ROW_NUMBER() OVER (PARTITION BY "company_id" ORDER BY "created_at") AS n
  FROM "fleet_problems"
  WHERE "number" IS NULL OR "number" = ''
)
UPDATE "fleet_problems" fp
SET "number" = 'PR-' || LPAD(numbered.n::text, 5, '0')
FROM numbered
WHERE fp.id = numbered.id;

UPDATE "companies" c
SET "problem_seq" = GREATEST(
  c."problem_seq",
  COALESCE((
    SELECT COUNT(*)::int FROM "fleet_problems" fp WHERE fp."company_id" = c.id
  ), 0)
);

ALTER TABLE "fleet_problems" ALTER COLUMN "number" SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "fleet_problems_company_id_number_key" ON "fleet_problems"("company_id", "number");
CREATE UNIQUE INDEX IF NOT EXISTS "fleet_problems_work_order_id_key" ON "fleet_problems"("work_order_id");
CREATE INDEX IF NOT EXISTS "fleet_problems_company_id_priority_idx" ON "fleet_problems"("company_id", "priority");

CREATE TABLE IF NOT EXISTS "fleet_problem_events" (
  "id" TEXT NOT NULL,
  "problem_id" TEXT NOT NULL,
  "actor_user_id" TEXT,
  "actor_name" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "payload_json" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "fleet_problem_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "fleet_problem_events_problem_id_created_at_idx"
  ON "fleet_problem_events"("problem_id", "created_at");

CREATE TABLE IF NOT EXISTS "fleet_problem_comments" (
  "id" TEXT NOT NULL,
  "problem_id" TEXT NOT NULL,
  "author_user_id" TEXT,
  "author_name" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "fleet_problem_comments_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "fleet_problem_comments_problem_id_created_at_idx"
  ON "fleet_problem_comments"("problem_id", "created_at");

CREATE TABLE IF NOT EXISTS "fleet_problem_files" (
  "id" TEXT NOT NULL,
  "problem_id" TEXT NOT NULL,
  "file_name" TEXT NOT NULL,
  "file_path" TEXT NOT NULL,
  "mime_type" TEXT,
  "size_bytes" INTEGER,
  "kind" TEXT NOT NULL DEFAULT 'document',
  "author_user_id" TEXT,
  "author_name" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "fleet_problem_files_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "fleet_problem_files_problem_id_idx" ON "fleet_problem_files"("problem_id");

CREATE TABLE IF NOT EXISTS "fleet_problem_parts" (
  "id" TEXT NOT NULL,
  "problem_id" TEXT NOT NULL,
  "spare_part_id" TEXT NOT NULL,
  "quantity_reserved" DOUBLE PRECISION NOT NULL,
  "quantity_used" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "status" TEXT NOT NULL DEFAULT 'reserved',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "fleet_problem_parts_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "fleet_problem_parts_problem_id_idx" ON "fleet_problem_parts"("problem_id");

CREATE TABLE IF NOT EXISTS "vehicle_expenses" (
  "id" TEXT NOT NULL,
  "company_id" TEXT NOT NULL,
  "vehicle_id" TEXT NOT NULL,
  "trip_id" TEXT,
  "fleet_problem_id" TEXT,
  "work_order_id" TEXT,
  "category" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "amount" DECIMAL(12,2) NOT NULL,
  "occurred_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "vehicle_expenses_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "vehicle_expenses_company_id_vehicle_id_idx"
  ON "vehicle_expenses"("company_id", "vehicle_id");

ALTER TABLE "fleet_problems"
  ADD CONSTRAINT "fleet_problems_trailer_id_fkey"
  FOREIGN KEY ("trailer_id") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "fleet_problems"
  ADD CONSTRAINT "fleet_problems_driver_id_fkey"
  FOREIGN KEY ("driver_id") REFERENCES "drivers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "fleet_problems"
  ADD CONSTRAINT "fleet_problems_trip_id_fkey"
  FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "fleet_problems"
  ADD CONSTRAINT "fleet_problems_source_inspection_id_fkey"
  FOREIGN KEY ("source_inspection_id") REFERENCES "driver_inspections"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "fleet_problems"
  ADD CONSTRAINT "fleet_problems_source_reminder_id_fkey"
  FOREIGN KEY ("source_reminder_id") REFERENCES "service_reminders"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "fleet_problems"
  ADD CONSTRAINT "fleet_problems_work_order_id_fkey"
  FOREIGN KEY ("work_order_id") REFERENCES "work_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "fleet_problem_events"
  ADD CONSTRAINT "fleet_problem_events_problem_id_fkey"
  FOREIGN KEY ("problem_id") REFERENCES "fleet_problems"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fleet_problem_comments"
  ADD CONSTRAINT "fleet_problem_comments_problem_id_fkey"
  FOREIGN KEY ("problem_id") REFERENCES "fleet_problems"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fleet_problem_files"
  ADD CONSTRAINT "fleet_problem_files_problem_id_fkey"
  FOREIGN KEY ("problem_id") REFERENCES "fleet_problems"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fleet_problem_parts"
  ADD CONSTRAINT "fleet_problem_parts_problem_id_fkey"
  FOREIGN KEY ("problem_id") REFERENCES "fleet_problems"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "fleet_problem_parts"
  ADD CONSTRAINT "fleet_problem_parts_spare_part_id_fkey"
  FOREIGN KEY ("spare_part_id") REFERENCES "spare_parts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "vehicle_expenses"
  ADD CONSTRAINT "vehicle_expenses_company_id_fkey"
  FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "vehicle_expenses"
  ADD CONSTRAINT "vehicle_expenses_vehicle_id_fkey"
  FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "vehicle_expenses"
  ADD CONSTRAINT "vehicle_expenses_trip_id_fkey"
  FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "vehicle_expenses"
  ADD CONSTRAINT "vehicle_expenses_fleet_problem_id_fkey"
  FOREIGN KEY ("fleet_problem_id") REFERENCES "fleet_problems"("id") ON DELETE SET NULL ON UPDATE CASCADE;
