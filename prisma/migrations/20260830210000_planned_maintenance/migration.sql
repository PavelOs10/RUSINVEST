-- Плановое обслуживание: регламенты, шаблоны, материалы, факты ТО, телематика ТС.

ALTER TABLE "vehicles"
  ADD COLUMN IF NOT EXISTS "engine_hours" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "odometer_source" TEXT,
  ADD COLUMN IF NOT EXISTS "odometer_updated_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "engine_hours_updated_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "avg_daily_km" DOUBLE PRECISION;

ALTER TABLE "vehicle_expenses"
  ADD COLUMN IF NOT EXISTS "service_completion_id" TEXT;

ALTER TABLE "spare_part_movements"
  ADD COLUMN IF NOT EXISTS "reminder_id" TEXT,
  ADD COLUMN IF NOT EXISTS "completion_id" TEXT;

ALTER TABLE "service_reminders"
  ADD COLUMN IF NOT EXISTS "catalog_task_id" TEXT,
  ADD COLUMN IF NOT EXISTS "template_id" TEXT,
  ADD COLUMN IF NOT EXISTS "task_type" TEXT NOT NULL DEFAULT 'other',
  ADD COLUMN IF NOT EXISTS "responsible_user_id" TEXT,
  ADD COLUMN IF NOT EXISTS "responsible_name" TEXT,
  ADD COLUMN IF NOT EXISTS "last_done_engine_hours" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "next_due_engine_hours" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "estimated_labor_cost" DECIMAL(12,2),
  ADD COLUMN IF NOT EXISTS "estimated_parts_cost" DECIMAL(12,2),
  ADD COLUMN IF NOT EXISTS "last_soon_notified_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "last_due_notified_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "last_overdue_notified_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "last_email_notified_at" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "service_reminders_company_id_enabled_idx"
  ON "service_reminders"("company_id", "enabled");

CREATE TABLE IF NOT EXISTS "service_task_catalog" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "task_type" TEXT NOT NULL DEFAULT 'other',
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "default_interval_km" DOUBLE PRECISION,
    "default_interval_hours" DOUBLE PRECISION,
    "default_interval_months" INTEGER,
    "estimated_labor_cost" DECIMAL(12,2),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "service_task_catalog_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "service_task_catalog_company_id_name_key"
  ON "service_task_catalog"("company_id", "name");
CREATE INDEX IF NOT EXISTS "service_task_catalog_company_id_task_type_idx"
  ON "service_task_catalog"("company_id", "task_type");

CREATE TABLE IF NOT EXISTS "service_reminder_templates" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "make" TEXT,
    "model" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "service_reminder_templates_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "service_reminder_templates_company_id_make_model_idx"
  ON "service_reminder_templates"("company_id", "make", "model");

CREATE TABLE IF NOT EXISTS "service_reminder_template_tasks" (
    "id" TEXT NOT NULL,
    "template_id" TEXT NOT NULL,
    "catalog_task_id" TEXT,
    "task_name" TEXT NOT NULL,
    "task_type" TEXT NOT NULL DEFAULT 'other',
    "interval_km" DOUBLE PRECISION,
    "interval_engine_hours" DOUBLE PRECISION,
    "interval_months" INTEGER,
    "remind_before_km" DOUBLE PRECISION,
    "remind_before_hours" DOUBLE PRECISION,
    "remind_before_days" INTEGER,
    "estimated_labor_cost" DECIMAL(12,2),
    "estimated_parts_cost" DECIMAL(12,2),
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "service_reminder_template_tasks_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "service_reminder_template_tasks_template_id_idx"
  ON "service_reminder_template_tasks"("template_id");

CREATE TABLE IF NOT EXISTS "service_reminder_materials" (
    "id" TEXT NOT NULL,
    "reminder_id" TEXT NOT NULL,
    "spare_part_id" TEXT NOT NULL,
    "warehouse_id" TEXT,
    "quantity_required" DOUBLE PRECISION NOT NULL,
    "quantity_reserved" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'planned',
    "estimated_unit_cost" DECIMAL(12,2),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "service_reminder_materials_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "service_reminder_materials_reminder_id_spare_part_id_key"
  ON "service_reminder_materials"("reminder_id", "spare_part_id");
CREATE INDEX IF NOT EXISTS "service_reminder_materials_reminder_id_idx"
  ON "service_reminder_materials"("reminder_id");

CREATE TABLE IF NOT EXISTS "service_reminder_completions" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "reminder_id" TEXT NOT NULL,
    "vehicle_id" TEXT NOT NULL,
    "work_order_id" TEXT,
    "performed_at" TIMESTAMP(3) NOT NULL,
    "odometer_km" DOUBLE PRECISION,
    "engine_hours" DOUBLE PRECISION,
    "works" TEXT NOT NULL,
    "executor_name" TEXT,
    "labor_cost" DECIMAL(12,2),
    "parts_cost" DECIMAL(12,2),
    "comment" TEXT,
    "created_by_name" TEXT,
    "resolved_problem_ids" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "service_reminder_completions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "service_reminder_completions_work_order_id_key"
  ON "service_reminder_completions"("work_order_id");
CREATE INDEX IF NOT EXISTS "service_reminder_completions_company_id_performed_at_idx"
  ON "service_reminder_completions"("company_id", "performed_at");
CREATE INDEX IF NOT EXISTS "service_reminder_completions_reminder_id_performed_at_idx"
  ON "service_reminder_completions"("reminder_id", "performed_at");

CREATE TABLE IF NOT EXISTS "service_reminder_completion_parts" (
    "id" TEXT NOT NULL,
    "completion_id" TEXT NOT NULL,
    "spare_part_id" TEXT NOT NULL,
    "warehouse_id" TEXT,
    "quantity" DOUBLE PRECISION NOT NULL,
    "unit_cost" DECIMAL(12,2),
    "total_cost" DECIMAL(12,2),

    CONSTRAINT "service_reminder_completion_parts_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "service_reminder_completion_parts_completion_id_idx"
  ON "service_reminder_completion_parts"("completion_id");

CREATE TABLE IF NOT EXISTS "service_reminder_completion_files" (
    "id" TEXT NOT NULL,
    "completion_id" TEXT NOT NULL,
    "file_name" TEXT NOT NULL,
    "file_path" TEXT NOT NULL,
    "mime_type" TEXT,
    "size_bytes" INTEGER,
    "kind" TEXT NOT NULL DEFAULT 'document',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "service_reminder_completion_files_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "service_reminder_completion_files_completion_id_idx"
  ON "service_reminder_completion_files"("completion_id");

DO $$ BEGIN
  ALTER TABLE "service_task_catalog"
    ADD CONSTRAINT "service_task_catalog_company_id_fkey"
    FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "service_reminder_templates"
    ADD CONSTRAINT "service_reminder_templates_company_id_fkey"
    FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "service_reminder_template_tasks"
    ADD CONSTRAINT "service_reminder_template_tasks_template_id_fkey"
    FOREIGN KEY ("template_id") REFERENCES "service_reminder_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "service_reminder_template_tasks"
    ADD CONSTRAINT "service_reminder_template_tasks_catalog_task_id_fkey"
    FOREIGN KEY ("catalog_task_id") REFERENCES "service_task_catalog"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "service_reminders"
    ADD CONSTRAINT "service_reminders_catalog_task_id_fkey"
    FOREIGN KEY ("catalog_task_id") REFERENCES "service_task_catalog"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "service_reminders"
    ADD CONSTRAINT "service_reminders_template_id_fkey"
    FOREIGN KEY ("template_id") REFERENCES "service_reminder_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "service_reminder_materials"
    ADD CONSTRAINT "service_reminder_materials_reminder_id_fkey"
    FOREIGN KEY ("reminder_id") REFERENCES "service_reminders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "service_reminder_materials"
    ADD CONSTRAINT "service_reminder_materials_spare_part_id_fkey"
    FOREIGN KEY ("spare_part_id") REFERENCES "spare_parts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "service_reminder_materials"
    ADD CONSTRAINT "service_reminder_materials_warehouse_id_fkey"
    FOREIGN KEY ("warehouse_id") REFERENCES "warehouse_locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "service_reminder_completions"
    ADD CONSTRAINT "service_reminder_completions_company_id_fkey"
    FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "service_reminder_completions"
    ADD CONSTRAINT "service_reminder_completions_reminder_id_fkey"
    FOREIGN KEY ("reminder_id") REFERENCES "service_reminders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "service_reminder_completions"
    ADD CONSTRAINT "service_reminder_completions_vehicle_id_fkey"
    FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "service_reminder_completions"
    ADD CONSTRAINT "service_reminder_completions_work_order_id_fkey"
    FOREIGN KEY ("work_order_id") REFERENCES "work_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "service_reminder_completion_parts"
    ADD CONSTRAINT "service_reminder_completion_parts_completion_id_fkey"
    FOREIGN KEY ("completion_id") REFERENCES "service_reminder_completions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "service_reminder_completion_parts"
    ADD CONSTRAINT "service_reminder_completion_parts_spare_part_id_fkey"
    FOREIGN KEY ("spare_part_id") REFERENCES "spare_parts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "service_reminder_completion_files"
    ADD CONSTRAINT "service_reminder_completion_files_completion_id_fkey"
    FOREIGN KEY ("completion_id") REFERENCES "service_reminder_completions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "vehicle_expenses"
    ADD CONSTRAINT "vehicle_expenses_service_completion_id_fkey"
    FOREIGN KEY ("service_completion_id") REFERENCES "service_reminder_completions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "vehicle_expenses_service_completion_id_category_key"
  ON "vehicle_expenses"("service_completion_id", "category");

DO $$ BEGIN
  ALTER TABLE "spare_part_movements"
    ADD CONSTRAINT "spare_part_movements_reminder_id_fkey"
    FOREIGN KEY ("reminder_id") REFERENCES "service_reminders"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "spare_part_movements"
    ADD CONSTRAINT "spare_part_movements_completion_id_fkey"
    FOREIGN KEY ("completion_id") REFERENCES "service_reminder_completions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
