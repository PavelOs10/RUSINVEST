-- Модуль «Осмотры водителями» по ТЗ v1

ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "inspection_seq" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS "inspection_settings" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "require_pre_trip" BOOLEAN NOT NULL DEFAULT true,
    "require_post_trip" BOOLEAN NOT NULL DEFAULT true,
    "notify_on_remark" BOOLEAN NOT NULL DEFAULT false,
    "notify_on_critical" BOOLEAN NOT NULL DEFAULT true,
    "photo_required_on_critical" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "inspection_settings_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "inspection_settings_company_id_key" ON "inspection_settings"("company_id");
ALTER TABLE "inspection_settings" DROP CONSTRAINT IF EXISTS "inspection_settings_company_id_fkey";
ALTER TABLE "inspection_settings"
  ADD CONSTRAINT "inspection_settings_company_id_fkey"
  FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "inspection_templates" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'pre_trip',
    "vehicle_kind" TEXT NOT NULL DEFAULT 'any',
    "version" INTEGER NOT NULL DEFAULT 1,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "inspection_templates_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "inspection_templates_company_id_type_idx" ON "inspection_templates"("company_id", "type");
ALTER TABLE "inspection_templates" DROP CONSTRAINT IF EXISTS "inspection_templates_company_id_fkey";
ALTER TABLE "inspection_templates"
  ADD CONSTRAINT "inspection_templates_company_id_fkey"
  FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "inspection_template_items" (
    "id" TEXT NOT NULL,
    "template_id" TEXT NOT NULL,
    "group_key" TEXT NOT NULL,
    "group_label" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "applies_to" TEXT NOT NULL DEFAULT 'both',
    "category" TEXT NOT NULL DEFAULT 'other',
    "is_tire_related" BOOLEAN NOT NULL DEFAULT false,
    "photo_required" BOOLEAN NOT NULL DEFAULT false,
    "photo_required_on_critical" BOOLEAN NOT NULL DEFAULT true,
    "allow_photo_exception" BOOLEAN NOT NULL DEFAULT false,
    "wheel_position_hint" TEXT,
    CONSTRAINT "inspection_template_items_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "inspection_template_items_template_id_sort_order_idx" ON "inspection_template_items"("template_id", "sort_order");
ALTER TABLE "inspection_template_items" DROP CONSTRAINT IF EXISTS "inspection_template_items_template_id_fkey";
ALTER TABLE "inspection_template_items"
  ADD CONSTRAINT "inspection_template_items_template_id_fkey"
  FOREIGN KEY ("template_id") REFERENCES "inspection_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "inspection_schedules" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "template_id" TEXT,
    "vehicle_id" TEXT,
    "vehicle_kind" TEXT,
    "type" TEXT NOT NULL DEFAULT 'daily',
    "interval_days" INTEGER,
    "interval_km" DOUBLE PRECISION,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "last_generated_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "inspection_schedules_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "inspection_schedules_company_id_enabled_idx" ON "inspection_schedules"("company_id", "enabled");
ALTER TABLE "inspection_schedules" DROP CONSTRAINT IF EXISTS "inspection_schedules_company_id_fkey";
ALTER TABLE "inspection_schedules"
  ADD CONSTRAINT "inspection_schedules_company_id_fkey"
  FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "inspection_schedules" DROP CONSTRAINT IF EXISTS "inspection_schedules_template_id_fkey";
ALTER TABLE "inspection_schedules"
  ADD CONSTRAINT "inspection_schedules_template_id_fkey"
  FOREIGN KEY ("template_id") REFERENCES "inspection_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "inspection_schedules" DROP CONSTRAINT IF EXISTS "inspection_schedules_vehicle_id_fkey";
ALTER TABLE "inspection_schedules"
  ADD CONSTRAINT "inspection_schedules_vehicle_id_fkey"
  FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "driver_inspections" ADD COLUMN IF NOT EXISTS "number" TEXT;
ALTER TABLE "driver_inspections" ADD COLUMN IF NOT EXISTS "trailer_id" TEXT;
ALTER TABLE "driver_inspections" ADD COLUMN IF NOT EXISTS "trip_id" TEXT;
ALTER TABLE "driver_inspections" ADD COLUMN IF NOT EXISTS "template_id" TEXT;
ALTER TABLE "driver_inspections" ADD COLUMN IF NOT EXISTS "template_version" INTEGER;
ALTER TABLE "driver_inspections" ADD COLUMN IF NOT EXISTS "type" TEXT NOT NULL DEFAULT 'pre_trip';
ALTER TABLE "driver_inspections" ADD COLUMN IF NOT EXISTS "lifecycle" TEXT NOT NULL DEFAULT 'completed';
ALTER TABLE "driver_inspections" ADD COLUMN IF NOT EXISTS "result" TEXT NOT NULL DEFAULT 'ok';
ALTER TABLE "driver_inspections" ADD COLUMN IF NOT EXISTS "source" TEXT NOT NULL DEFAULT 'web';
ALTER TABLE "driver_inspections" ADD COLUMN IF NOT EXISTS "checked_count" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "driver_inspections" ADD COLUMN IF NOT EXISTS "total_count" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "driver_inspections" ADD COLUMN IF NOT EXISTS "ok_count" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "driver_inspections" ADD COLUMN IF NOT EXISTS "remarks_count" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "driver_inspections" ADD COLUMN IF NOT EXISTS "critical_count" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "driver_inspections" ADD COLUMN IF NOT EXISTS "odometer_km" DOUBLE PRECISION;
ALTER TABLE "driver_inspections" ADD COLUMN IF NOT EXISTS "odometer_manual" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "driver_inspections" ADD COLUMN IF NOT EXISTS "started_at" TIMESTAMP(3);
ALTER TABLE "driver_inspections" ADD COLUMN IF NOT EXISTS "completed_at" TIMESTAMP(3);
ALTER TABLE "driver_inspections" ADD COLUMN IF NOT EXISTS "client_created_at" TIMESTAMP(3);
ALTER TABLE "driver_inspections" ADD COLUMN IF NOT EXISTS "uploaded_at" TIMESTAMP(3);
ALTER TABLE "driver_inspections" ADD COLUMN IF NOT EXISTS "confirmed_at" TIMESTAMP(3);
ALTER TABLE "driver_inspections" ADD COLUMN IF NOT EXISTS "confirmation_text" TEXT;
ALTER TABLE "driver_inspections" ADD COLUMN IF NOT EXISTS "cancelled_at" TIMESTAMP(3);
ALTER TABLE "driver_inspections" ADD COLUMN IF NOT EXISTS "cancelled_by_user_id" TEXT;
ALTER TABLE "driver_inspections" ADD COLUMN IF NOT EXISTS "cancel_reason" TEXT;
ALTER TABLE "driver_inspections" ADD COLUMN IF NOT EXISTS "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

UPDATE "driver_inspections"
SET
  "type" = CASE WHEN lower(coalesce("title", '')) LIKE '%после%' THEN 'post_trip' ELSE 'pre_trip' END,
  "lifecycle" = CASE WHEN "status" IN ('all', 'closed', 'resolved', 'action_required', 'problem_open') THEN 'completed' ELSE 'completed' END,
  "result" = CASE
    WHEN "problems_count" > 0 OR "status" = 'problem_open' THEN 'critical'
    WHEN "faults_count" > 0 OR "status" = 'action_required' THEN 'remarks'
    ELSE 'ok'
  END,
  "status" = CASE
    WHEN "problems_count" > 0 OR "status" = 'problem_open' THEN 'problem_open'
    WHEN "faults_count" > 0 OR "status" = 'action_required' THEN 'action_required'
    ELSE 'closed'
  END,
  "started_at" = COALESCE("started_at", "performed_at"),
  "completed_at" = COALESCE("completed_at", "performed_at"),
  "checked_count" = GREATEST("faults_count", 0),
  "remarks_count" = GREATEST("faults_count" - "problems_count", 0),
  "critical_count" = GREATEST("problems_count", 0)
WHERE true;

CREATE UNIQUE INDEX IF NOT EXISTS "driver_inspections_company_id_number_key" ON "driver_inspections"("company_id", "number");
CREATE INDEX IF NOT EXISTS "driver_inspections_company_id_result_lifecycle_idx" ON "driver_inspections"("company_id", "result", "lifecycle");
CREATE INDEX IF NOT EXISTS "driver_inspections_vehicle_id_performed_at_idx" ON "driver_inspections"("vehicle_id", "performed_at");

ALTER TABLE "driver_inspections" DROP CONSTRAINT IF EXISTS "driver_inspections_trailer_id_fkey";
ALTER TABLE "driver_inspections"
  ADD CONSTRAINT "driver_inspections_trailer_id_fkey"
  FOREIGN KEY ("trailer_id") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "driver_inspections" DROP CONSTRAINT IF EXISTS "driver_inspections_trip_id_fkey";
ALTER TABLE "driver_inspections"
  ADD CONSTRAINT "driver_inspections_trip_id_fkey"
  FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "driver_inspections" DROP CONSTRAINT IF EXISTS "driver_inspections_template_id_fkey";
ALTER TABLE "driver_inspections"
  ADD CONSTRAINT "driver_inspections_template_id_fkey"
  FOREIGN KEY ("template_id") REFERENCES "inspection_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "inspection_tasks" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "driver_id" TEXT,
    "vehicle_id" TEXT,
    "trailer_id" TEXT,
    "trip_id" TEXT,
    "schedule_id" TEXT,
    "inspection_id" TEXT,
    "type" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'manual',
    "due_at" TIMESTAMP(3) NOT NULL,
    "due_odometer_km" DOUBLE PRECISION,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "missed_at" TIMESTAMP(3),
    "completed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "inspection_tasks_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "inspection_tasks_inspection_id_key" ON "inspection_tasks"("inspection_id");
CREATE INDEX IF NOT EXISTS "inspection_tasks_company_id_status_due_at_idx" ON "inspection_tasks"("company_id", "status", "due_at");
CREATE INDEX IF NOT EXISTS "inspection_tasks_trip_id_type_idx" ON "inspection_tasks"("trip_id", "type");
ALTER TABLE "inspection_tasks" DROP CONSTRAINT IF EXISTS "inspection_tasks_company_id_fkey";
ALTER TABLE "inspection_tasks"
  ADD CONSTRAINT "inspection_tasks_company_id_fkey"
  FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "inspection_tasks" DROP CONSTRAINT IF EXISTS "inspection_tasks_driver_id_fkey";
ALTER TABLE "inspection_tasks"
  ADD CONSTRAINT "inspection_tasks_driver_id_fkey"
  FOREIGN KEY ("driver_id") REFERENCES "drivers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "inspection_tasks" DROP CONSTRAINT IF EXISTS "inspection_tasks_vehicle_id_fkey";
ALTER TABLE "inspection_tasks"
  ADD CONSTRAINT "inspection_tasks_vehicle_id_fkey"
  FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "inspection_tasks" DROP CONSTRAINT IF EXISTS "inspection_tasks_trailer_id_fkey";
ALTER TABLE "inspection_tasks"
  ADD CONSTRAINT "inspection_tasks_trailer_id_fkey"
  FOREIGN KEY ("trailer_id") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "inspection_tasks" DROP CONSTRAINT IF EXISTS "inspection_tasks_trip_id_fkey";
ALTER TABLE "inspection_tasks"
  ADD CONSTRAINT "inspection_tasks_trip_id_fkey"
  FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "inspection_tasks" DROP CONSTRAINT IF EXISTS "inspection_tasks_schedule_id_fkey";
ALTER TABLE "inspection_tasks"
  ADD CONSTRAINT "inspection_tasks_schedule_id_fkey"
  FOREIGN KEY ("schedule_id") REFERENCES "inspection_schedules"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "inspection_tasks" DROP CONSTRAINT IF EXISTS "inspection_tasks_inspection_id_fkey";
ALTER TABLE "inspection_tasks"
  ADD CONSTRAINT "inspection_tasks_inspection_id_fkey"
  FOREIGN KEY ("inspection_id") REFERENCES "driver_inspections"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "driver_inspection_items" (
    "id" TEXT NOT NULL,
    "inspection_id" TEXT NOT NULL,
    "template_item_id" TEXT,
    "group_key" TEXT NOT NULL,
    "group_label" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "applies_to" TEXT NOT NULL DEFAULT 'both',
    "category" TEXT NOT NULL DEFAULT 'other',
    "is_tire_related" BOOLEAN NOT NULL DEFAULT false,
    "photo_required" BOOLEAN NOT NULL DEFAULT false,
    "photo_required_on_critical" BOOLEAN NOT NULL DEFAULT true,
    "allow_photo_exception" BOOLEAN NOT NULL DEFAULT false,
    "result" TEXT NOT NULL DEFAULT 'pending',
    "note" TEXT,
    "priority" TEXT,
    "tire_id" TEXT,
    "wheel_position" TEXT,
    "tread_depth_mm" DOUBLE PRECISION,
    "pressure_bar" DOUBLE PRECISION,
    "temperature_c" DOUBLE PRECISION,
    "pressure_manual" BOOLEAN NOT NULL DEFAULT false,
    "problem_id" TEXT,
    "create_problem" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "driver_inspection_items_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "driver_inspection_items_inspection_id_sort_order_idx" ON "driver_inspection_items"("inspection_id", "sort_order");
ALTER TABLE "driver_inspection_items" DROP CONSTRAINT IF EXISTS "driver_inspection_items_inspection_id_fkey";
ALTER TABLE "driver_inspection_items"
  ADD CONSTRAINT "driver_inspection_items_inspection_id_fkey"
  FOREIGN KEY ("inspection_id") REFERENCES "driver_inspections"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "driver_inspection_items" DROP CONSTRAINT IF EXISTS "driver_inspection_items_problem_id_fkey";
ALTER TABLE "driver_inspection_items"
  ADD CONSTRAINT "driver_inspection_items_problem_id_fkey"
  FOREIGN KEY ("problem_id") REFERENCES "fleet_problems"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "driver_inspection_photos" (
    "id" TEXT NOT NULL,
    "inspection_id" TEXT NOT NULL,
    "item_id" TEXT,
    "file_name" TEXT NOT NULL,
    "file_path" TEXT NOT NULL,
    "mime_type" TEXT,
    "size_bytes" INTEGER,
    "captured_at" TIMESTAMP(3),
    "uploaded_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "driver_inspection_photos_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "driver_inspection_photos_inspection_id_idx" ON "driver_inspection_photos"("inspection_id");
CREATE INDEX IF NOT EXISTS "driver_inspection_photos_item_id_idx" ON "driver_inspection_photos"("item_id");
ALTER TABLE "driver_inspection_photos" DROP CONSTRAINT IF EXISTS "driver_inspection_photos_inspection_id_fkey";
ALTER TABLE "driver_inspection_photos"
  ADD CONSTRAINT "driver_inspection_photos_inspection_id_fkey"
  FOREIGN KEY ("inspection_id") REFERENCES "driver_inspections"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "driver_inspection_photos" DROP CONSTRAINT IF EXISTS "driver_inspection_photos_item_id_fkey";
ALTER TABLE "driver_inspection_photos"
  ADD CONSTRAINT "driver_inspection_photos_item_id_fkey"
  FOREIGN KEY ("item_id") REFERENCES "driver_inspection_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "driver_inspection_audits" (
    "id" TEXT NOT NULL,
    "inspection_id" TEXT NOT NULL,
    "actor_user_id" TEXT,
    "actor_name" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "field" TEXT,
    "old_value" TEXT,
    "new_value" TEXT,
    "reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "driver_inspection_audits_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "driver_inspection_audits_inspection_id_created_at_idx" ON "driver_inspection_audits"("inspection_id", "created_at");
ALTER TABLE "driver_inspection_audits" DROP CONSTRAINT IF EXISTS "driver_inspection_audits_inspection_id_fkey";
ALTER TABLE "driver_inspection_audits"
  ADD CONSTRAINT "driver_inspection_audits_inspection_id_fkey"
  FOREIGN KEY ("inspection_id") REFERENCES "driver_inspections"("id") ON DELETE CASCADE ON UPDATE CASCADE;
