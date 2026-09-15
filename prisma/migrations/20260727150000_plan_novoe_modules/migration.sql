-- Ensure boolean columns are non-null before SET NOT NULL
UPDATE "vehicles" SET "second_counter_enabled" = false WHERE "second_counter_enabled" IS NULL;
UPDATE "vehicles" SET "gibdd_fines_enabled" = false WHERE "gibdd_fines_enabled" IS NULL;

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "DocumentType" ADD VALUE 'tn_cmr_copy';
ALTER TYPE "DocumentType" ADD VALUE 'tn_cmr_original';
ALTER TYPE "DocumentType" ADD VALUE 'waybill';
ALTER TYPE "DocumentType" ADD VALUE 'power_of_attorney';
ALTER TYPE "DocumentType" ADD VALUE 'act';
ALTER TYPE "DocumentType" ADD VALUE 'upd';
ALTER TYPE "DocumentType" ADD VALUE 'accident_photo';
ALTER TYPE "DocumentType" ADD VALUE 'port_pass_doc';
ALTER TYPE "DocumentType" ADD VALUE 'spare_part_photo';
ALTER TYPE "DocumentType" ADD VALUE 'other';

-- AlterTable
ALTER TABLE "callback_requests" ALTER COLUMN "updated_at" DROP DEFAULT;

-- AlterTable
ALTER TABLE "companies" ADD COLUMN     "own_order_counter" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "finance_records" ADD COLUMN     "avtodor_cost" DECIMAL(12,2),
ADD COLUMN     "client_due_date" TIMESTAMP(3),
ADD COLUMN     "client_paid_at" TIMESTAMP(3),
ADD COLUMN     "per_diem_cost" DECIMAL(12,2),
ADD COLUMN     "platon_cost" DECIMAL(12,2),
ADD COLUMN     "repair_cost" DECIMAL(12,2);

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "actual_distance_km" DOUBLE PRECISION,
ADD COLUMN     "carrier_customer_id" TEXT,
ADD COLUMN     "carrier_internal_number" TEXT,
ADD COLUMN     "customer_contact_email" TEXT,
ADD COLUMN     "customer_contact_name" TEXT,
ADD COLUMN     "customer_contact_phone" TEXT,
ADD COLUMN     "deferred_payment" TEXT,
ADD COLUMN     "payment_conditions" TEXT,
ADD COLUMN     "payment_form" TEXT,
ADD COLUMN     "transport_status" TEXT;

-- AlterTable
ALTER TABLE "vehicles" ALTER COLUMN "second_counter_enabled" SET NOT NULL,
ALTER COLUMN "gibdd_fines_enabled" SET NOT NULL;

-- CreateTable
CREATE TABLE "carrier_customers" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "inn" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT,
    "city" TEXT,
    "kpp" TEXT,
    "ogrn" TEXT,
    "bank_details" TEXT,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "carrier_customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "carrier_customer_contacts" (
    "id" TEXT NOT NULL,
    "customer_id" TEXT NOT NULL,
    "full_name" TEXT NOT NULL,
    "phone" TEXT,
    "email" TEXT,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "carrier_customer_contacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_route_points" (
    "id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "point_type" TEXT NOT NULL,
    "planned_date" DATE,
    "time_from" TEXT,
    "time_to" TEXT,
    "port_code" TEXT,
    "city" TEXT,
    "address" TEXT,
    "container_type" TEXT,
    "weight_tons" DOUBLE PRECISION,
    "cargo_name" TEXT,
    "extras" TEXT,
    "loading_method" TEXT,
    "volume_m3" DOUBLE PRECISION,
    "temp_from" DOUBLE PRECISION,
    "temp_to" DOUBLE PRECISION,

    CONSTRAINT "order_route_points_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fleet_problems" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "vehicle_id" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'open',
    "responsible_name" TEXT,
    "due_date" TIMESTAMP(3),
    "resolved_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fleet_problems_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "spare_parts" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "manufacturer" TEXT,
    "category" TEXT,
    "unit" TEXT NOT NULL DEFAULT 'шт.',
    "price" DECIMAL(12,2),
    "quantity" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "warehouse" TEXT,
    "stock_control" TEXT,
    "planned_mileage_km" DOUBLE PRECISION,
    "article" TEXT,
    "barcode" TEXT,
    "image_path" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "spare_parts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "service_reminders" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "vehicle_id" TEXT NOT NULL,
    "task_name" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "interval_km" DOUBLE PRECISION,
    "interval_engine_hours" DOUBLE PRECISION,
    "interval_months" INTEGER,
    "remind_before_km" DOUBLE PRECISION,
    "remind_before_hours" DOUBLE PRECISION,
    "remind_before_days" INTEGER,
    "email_notify" BOOLEAN NOT NULL DEFAULT false,
    "notify_user_name" TEXT,
    "last_done_at" TIMESTAMP(3),
    "last_done_odometer" DOUBLE PRECISION,
    "next_due_at" TIMESTAMP(3),
    "next_due_odometer" DOUBLE PRECISION,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "service_reminders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_orders" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "vehicle_id" TEXT NOT NULL,
    "order_number" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'start',
    "tasks" TEXT,
    "cost" DECIMAL(12,2),
    "created_by_name" TEXT,
    "responsible_name" TEXT,
    "supplier_name" TEXT,
    "labels" TEXT,
    "work_started_at" TIMESTAMP(3),
    "work_ended_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "work_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fuel_refuels" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "vehicle_id" TEXT NOT NULL,
    "station_name" TEXT,
    "fuel_type" TEXT NOT NULL DEFAULT 'ДТ',
    "volume_liters" DOUBLE PRECISION NOT NULL,
    "price_per_liter" DECIMAL(12,2),
    "total_amount" DECIMAL(12,2),
    "odometer_km" DOUBLE PRECISION,
    "ignore_odometer" BOOLEAN NOT NULL DEFAULT false,
    "mileage_delta_km" DOUBLE PRECISION,
    "validation_status" TEXT NOT NULL DEFAULT 'ok',
    "comment" TEXT,
    "provider_name" TEXT,
    "refueled_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fuel_refuels_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tires" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "vehicle_id" TEXT,
    "number" TEXT NOT NULL,
    "model" TEXT,
    "manufacturer" TEXT,
    "size" TEXT,
    "tire_type" TEXT,
    "seasonality" TEXT,
    "status" TEXT NOT NULL DEFAULT 'warehouse',
    "condition" TEXT,
    "warehouse" TEXT,
    "price" DECIMAL(12,2),
    "received_at" TIMESTAMP(3),
    "mileage_from_start_km" DOUBLE PRECISION,
    "mileage_norm_km" DOUBLE PRECISION,
    "min_tread_depth_mm" DOUBLE PRECISION,
    "recommended_pressure" DOUBLE PRECISION,
    "is_spare" BOOLEAN NOT NULL DEFAULT false,
    "set_name" TEXT,
    "comment" TEXT,
    "glonass_mileage_km" DOUBLE PRECISION,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tires_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "driver_inspections" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "vehicle_id" TEXT,
    "driver_id" TEXT,
    "performed_by_name" TEXT,
    "title" TEXT NOT NULL DEFAULT 'Осмотр',
    "status" TEXT NOT NULL DEFAULT 'all',
    "skips_count" INTEGER NOT NULL DEFAULT 0,
    "faults_count" INTEGER NOT NULL DEFAULT 0,
    "problems_count" INTEGER NOT NULL DEFAULT 0,
    "duration_sec" INTEGER,
    "geo_lat" DOUBLE PRECISION,
    "geo_lng" DOUBLE PRECISION,
    "checklist_json" JSONB,
    "notes" TEXT,
    "performed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "driver_inspections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accidents" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "vehicle_id" TEXT,
    "driver_id" TEXT,
    "event_type" TEXT NOT NULL,
    "occurred_at" TIMESTAMP(3) NOT NULL,
    "address" TEXT,
    "geo_lat" DOUBLE PRECISION,
    "geo_lng" DOUBLE PRECISION,
    "participants_count" INTEGER,
    "other_party_info" TEXT,
    "description" TEXT,
    "contact_name" TEXT,
    "contact_phone" TEXT,
    "status" TEXT NOT NULL DEFAULT 'new',
    "insurance_case_number" TEXT,
    "files_json" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "accidents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "port_passes" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "pass_type" TEXT NOT NULL,
    "object_type" TEXT NOT NULL,
    "driver_id" TEXT,
    "vehicle_id" TEXT,
    "object_label" TEXT NOT NULL,
    "valid_from" TIMESTAMP(3) NOT NULL,
    "valid_to" TIMESTAMP(3) NOT NULL,
    "amount" DECIMAL(12,2),
    "payment_status" TEXT NOT NULL DEFAULT 'unpaid',
    "status" TEXT NOT NULL DEFAULT 'in_progress',
    "cancel_reason" TEXT,
    "files_json" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "port_passes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "security_checks" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "driver_id" TEXT,
    "subject_name" TEXT NOT NULL,
    "subject_inn" TEXT,
    "subject_passport" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "result_json" JSONB,
    "source" TEXT NOT NULL DEFAULT 'otk',
    "checked_by_name" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "security_checks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "financing_applications" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "contact_name" TEXT,
    "contact_email" TEXT,
    "contact_phone" TEXT,
    "amount" DECIMAL(14,2),
    "term_months" INTEGER,
    "vehicle_brand" TEXT,
    "vehicle_model" TEXT,
    "vehicle_generation" TEXT,
    "vehicle_trim" TEXT,
    "dealer" TEXT,
    "quantity" INTEGER,
    "price_per_unit" DECIMAL(14,2),
    "down_payment" DECIMAL(14,2),
    "city" TEXT,
    "offer_file_name" TEXT,
    "offer_file_path" TEXT,
    "leasing_offer_id" TEXT,
    "notes" TEXT,
    "payload_json" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "financing_applications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leasing_offers" (
    "id" TEXT NOT NULL,
    "company_id" TEXT,
    "title" TEXT NOT NULL,
    "vehicle_kind" TEXT NOT NULL,
    "brand" TEXT,
    "model" TEXT,
    "specs" TEXT,
    "image_url" TEXT,
    "region" TEXT,
    "monthly_payment" DECIMAL(12,2),
    "price" DECIMAL(14,2),
    "price_old" DECIMAL(14,2),
    "discount_percent" DOUBLE PRECISION,
    "valid_until" TIMESTAMP(3),
    "external_url" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "leasing_offers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bank_accounts" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT 'Номинальный счет',
    "balance" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "available_for_transfer" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "preapproved_amount" DECIMAL(14,2),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bank_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bank_transactions" (
    "id" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "subtitle" TEXT,
    "amount" DECIMAL(14,2) NOT NULL,
    "occurred_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bank_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "menu_feedbacks" (
    "id" TEXT NOT NULL,
    "company_id" TEXT,
    "user_id" TEXT,
    "rating" INTEGER,
    "comment" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "menu_feedbacks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reconciliation_requests" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "period_from" DATE NOT NULL,
    "period_to" DATE NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "file_path" TEXT,
    "summary_json" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reconciliation_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "carrier_customers_company_id_inn_key" ON "carrier_customers"("company_id", "inn");

-- CreateIndex
CREATE INDEX "order_route_points_order_id_sort_order_idx" ON "order_route_points"("order_id", "sort_order");

-- CreateIndex
CREATE INDEX "fleet_problems_company_id_status_idx" ON "fleet_problems"("company_id", "status");

-- CreateIndex
CREATE INDEX "spare_parts_company_id_name_idx" ON "spare_parts"("company_id", "name");

-- CreateIndex
CREATE INDEX "service_reminders_company_id_vehicle_id_idx" ON "service_reminders"("company_id", "vehicle_id");

-- CreateIndex
CREATE UNIQUE INDEX "work_orders_company_id_order_number_key" ON "work_orders"("company_id", "order_number");

-- CreateIndex
CREATE INDEX "fuel_refuels_company_id_refueled_at_idx" ON "fuel_refuels"("company_id", "refueled_at");

-- CreateIndex
CREATE INDEX "tires_company_id_number_idx" ON "tires"("company_id", "number");

-- CreateIndex
CREATE INDEX "driver_inspections_company_id_performed_at_idx" ON "driver_inspections"("company_id", "performed_at");

-- CreateIndex
CREATE INDEX "accidents_company_id_status_idx" ON "accidents"("company_id", "status");

-- CreateIndex
CREATE INDEX "port_passes_company_id_created_at_idx" ON "port_passes"("company_id", "created_at");

-- CreateIndex
CREATE INDEX "security_checks_company_id_created_at_idx" ON "security_checks"("company_id", "created_at");

-- CreateIndex
CREATE INDEX "financing_applications_company_id_kind_status_idx" ON "financing_applications"("company_id", "kind", "status");

-- CreateIndex
CREATE UNIQUE INDEX "bank_accounts_company_id_key" ON "bank_accounts"("company_id");

-- CreateIndex
CREATE INDEX "bank_transactions_account_id_occurred_at_idx" ON "bank_transactions"("account_id", "occurred_at");

-- CreateIndex
CREATE INDEX "reconciliation_requests_company_id_created_at_idx" ON "reconciliation_requests"("company_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "drivers_assigned_vehicle_id_key" ON "drivers"("assigned_vehicle_id");

-- CreateIndex
CREATE INDEX "orders_owner_carrier_company_id_carrier_internal_number_idx" ON "orders"("owner_carrier_company_id", "carrier_internal_number");

-- AddForeignKey
ALTER TABLE "drivers" ADD CONSTRAINT "drivers_assigned_vehicle_id_fkey" FOREIGN KEY ("assigned_vehicle_id") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_carrier_customer_id_fkey" FOREIGN KEY ("carrier_customer_id") REFERENCES "carrier_customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "carrier_customers" ADD CONSTRAINT "carrier_customers_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "carrier_customer_contacts" ADD CONSTRAINT "carrier_customer_contacts_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "carrier_customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_route_points" ADD CONSTRAINT "order_route_points_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fleet_problems" ADD CONSTRAINT "fleet_problems_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fleet_problems" ADD CONSTRAINT "fleet_problems_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spare_parts" ADD CONSTRAINT "spare_parts_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_reminders" ADD CONSTRAINT "service_reminders_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_reminders" ADD CONSTRAINT "service_reminders_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fuel_refuels" ADD CONSTRAINT "fuel_refuels_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fuel_refuels" ADD CONSTRAINT "fuel_refuels_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tires" ADD CONSTRAINT "tires_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tires" ADD CONSTRAINT "tires_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_inspections" ADD CONSTRAINT "driver_inspections_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_inspections" ADD CONSTRAINT "driver_inspections_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_inspections" ADD CONSTRAINT "driver_inspections_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "drivers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accidents" ADD CONSTRAINT "accidents_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accidents" ADD CONSTRAINT "accidents_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accidents" ADD CONSTRAINT "accidents_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "drivers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "port_passes" ADD CONSTRAINT "port_passes_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "port_passes" ADD CONSTRAINT "port_passes_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "drivers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "port_passes" ADD CONSTRAINT "port_passes_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "security_checks" ADD CONSTRAINT "security_checks_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "security_checks" ADD CONSTRAINT "security_checks_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "drivers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financing_applications" ADD CONSTRAINT "financing_applications_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financing_applications" ADD CONSTRAINT "financing_applications_leasing_offer_id_fkey" FOREIGN KEY ("leasing_offer_id") REFERENCES "leasing_offers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leasing_offers" ADD CONSTRAINT "leasing_offers_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_accounts" ADD CONSTRAINT "bank_accounts_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_transactions" ADD CONSTRAINT "bank_transactions_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "bank_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "menu_feedbacks" ADD CONSTRAINT "menu_feedbacks_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reconciliation_requests" ADD CONSTRAINT "reconciliation_requests_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

