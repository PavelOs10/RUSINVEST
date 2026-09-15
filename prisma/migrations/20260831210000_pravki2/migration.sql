-- Правки 2: ЭТрН, soft-delete заявок, обязательные документы, SLA проблем, здоровье парка.

ALTER TABLE "orders"
  ADD COLUMN IF NOT EXISTS "etrn_mapping_version" TEXT NOT NULL DEFAULT '2026-09',
  ADD COLUMN IF NOT EXISTS "required_document_types" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS "marked_for_deletion" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "deletion_requested_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "deletion_requested_by_id" TEXT;

ALTER TABLE "fleet_problems"
  ADD COLUMN IF NOT EXISTS "repair_class" TEXT,
  ADD COLUMN IF NOT EXISTS "accepted_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "repair_started_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "repair_deadline" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "operation_permission" TEXT NOT NULL DEFAULT 'allowed',
  ADD COLUMN IF NOT EXISTS "reaction_sla_minutes" INTEGER,
  ADD COLUMN IF NOT EXISTS "repair_sla_minutes" INTEGER,
  ADD COLUMN IF NOT EXISTS "reaction_sla_met" BOOLEAN,
  ADD COLUMN IF NOT EXISTS "repair_sla_met" BOOLEAN,
  ADD COLUMN IF NOT EXISTS "expected_return_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "planned_repair_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "cancel_reason" TEXT;

UPDATE "fleet_problems"
SET "operation_permission" = 'banned'
WHERE "operation_ban" = true AND "operation_permission" = 'allowed';

CREATE TABLE IF NOT EXISTS "fleet_problem_sla_pauses" (
    "id" TEXT NOT NULL,
    "problem_id" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "started_at" TIMESTAMP(3) NOT NULL,
    "ended_at" TIMESTAMP(3),
    "created_by_id" TEXT,
    "created_by_name" TEXT,
    "comment" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "fleet_problem_sla_pauses_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "fleet_problem_sla_pauses_problem_id_started_at_idx"
  ON "fleet_problem_sla_pauses"("problem_id", "started_at");

ALTER TABLE "fleet_problem_sla_pauses"
  DROP CONSTRAINT IF EXISTS "fleet_problem_sla_pauses_problem_id_fkey";
ALTER TABLE "fleet_problem_sla_pauses"
  ADD CONSTRAINT "fleet_problem_sla_pauses_problem_id_fkey"
  FOREIGN KEY ("problem_id") REFERENCES "fleet_problems"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "fleet_health_settings" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "safety_weight" DOUBLE PRECISION NOT NULL DEFAULT 0.4,
    "maintenance_weight" DOUBLE PRECISION NOT NULL DEFAULT 0.35,
    "reliability_weight" DOUBLE PRECISION NOT NULL DEFAULT 0.25,
    "ban_cap" DOUBLE PRECISION NOT NULL DEFAULT 20,
    "critical_cap" DOUBLE PRECISION NOT NULL DEFAULT 40,
    "overdue_to_cap" DOUBLE PRECISION NOT NULL DEFAULT 40,
    "reaction_critical_min" INTEGER NOT NULL DEFAULT 15,
    "reaction_high_min" INTEGER NOT NULL DEFAULT 60,
    "reaction_medium_min" INTEGER NOT NULL DEFAULT 240,
    "reaction_low_min" INTEGER NOT NULL DEFAULT 480,
    "repair_minor_hours" INTEGER NOT NULL DEFAULT 24,
    "repair_standard_hours" INTEGER NOT NULL DEFAULT 72,
    "repair_complex_hours" INTEGER NOT NULL DEFAULT 168,
    "repair_major_hours" INTEGER NOT NULL DEFAULT 336,
    CONSTRAINT "fleet_health_settings_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "fleet_health_settings_company_id_key"
  ON "fleet_health_settings"("company_id");

ALTER TABLE "fleet_health_settings"
  DROP CONSTRAINT IF EXISTS "fleet_health_settings_company_id_fkey";
ALTER TABLE "fleet_health_settings"
  ADD CONSTRAINT "fleet_health_settings_company_id_fkey"
  FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "epd_documents" (
    "id" TEXT NOT NULL,
    "company_id" TEXT,
    "order_id" TEXT,
    "trip_id" TEXT,
    "document_kind" TEXT NOT NULL,
    "format_version" TEXT NOT NULL DEFAULT '2026-09',
    "mapping_version" TEXT NOT NULL DEFAULT '2026-09',
    "status" TEXT NOT NULL DEFAULT 'draft',
    "operator_name" TEXT,
    "external_id" TEXT,
    "exchange_file_id" TEXT,
    "gis_uuid" TEXT,
    "next_signer_role" TEXT,
    "validation_ok" BOOLEAN NOT NULL DEFAULT false,
    "error_code" TEXT,
    "error_text" TEXT,
    "payload" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sent_at" TIMESTAMP(3),
    "signed_at" TIMESTAMP(3),
    CONSTRAINT "epd_documents_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "epd_documents_order_id_document_kind_idx"
  ON "epd_documents"("order_id", "document_kind");
CREATE INDEX IF NOT EXISTS "epd_documents_trip_id_document_kind_idx"
  ON "epd_documents"("trip_id", "document_kind");

ALTER TABLE "epd_documents"
  DROP CONSTRAINT IF EXISTS "epd_documents_company_id_fkey";
ALTER TABLE "epd_documents"
  ADD CONSTRAINT "epd_documents_company_id_fkey"
  FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "epd_documents"
  DROP CONSTRAINT IF EXISTS "epd_documents_order_id_fkey";
ALTER TABLE "epd_documents"
  ADD CONSTRAINT "epd_documents_order_id_fkey"
  FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "epd_documents"
  DROP CONSTRAINT IF EXISTS "epd_documents_trip_id_fkey";
ALTER TABLE "epd_documents"
  ADD CONSTRAINT "epd_documents_trip_id_fkey"
  FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE IF NOT EXISTS "epd_document_events" (
    "id" TEXT NOT NULL,
    "document_id" TEXT NOT NULL,
    "actor_user_id" TEXT,
    "actor_name" TEXT,
    "action" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "payload" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "epd_document_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "epd_document_events_document_id_created_at_idx"
  ON "epd_document_events"("document_id", "created_at");

ALTER TABLE "epd_document_events"
  DROP CONSTRAINT IF EXISTS "epd_document_events_document_id_fkey";
ALTER TABLE "epd_document_events"
  ADD CONSTRAINT "epd_document_events_document_id_fkey"
  FOREIGN KEY ("document_id") REFERENCES "epd_documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;
