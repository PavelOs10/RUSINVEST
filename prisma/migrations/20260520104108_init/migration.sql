-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('admin', 'dispatcher', 'shipper', 'carrier_owner', 'driver_light');

-- CreateEnum
CREATE TYPE "UserStatus" AS ENUM ('active', 'blocked');

-- CreateEnum
CREATE TYPE "CompanyType" AS ENUM ('platform_operator', 'shipper', 'carrier', 'mixed');

-- CreateEnum
CREATE TYPE "CompanyStatus" AS ENUM ('active', 'archived');

-- CreateEnum
CREATE TYPE "VehicleType" AS ENUM ('container_truck', 'universal');

-- CreateEnum
CREATE TYPE "AvailabilityStatus" AS ENUM ('free', 'busy', 'maintenance');

-- CreateEnum
CREATE TYPE "DriverStatus" AS ENUM ('active', 'inactive');

-- CreateEnum
CREATE TYPE "ContainerType" AS ENUM ('ft20', 'ft40', 'reefer', 'high_cube');

-- CreateEnum
CREATE TYPE "PickupType" AS ENUM ('terminal', 'warehouse', 'port');

-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('draft', 'new', 'verified', 'published', 'assigned', 'in_progress', 'completed', 'docs_pending', 'closed', 'dispute');

-- CreateEnum
CREATE TYPE "TripType" AS ENUM ('main_container_trip', 'container_return', 'backhaul_trip');

-- CreateEnum
CREATE TYPE "TripStatus" AS ENUM ('assigned', 'accepted', 'en_route', 'at_pickup', 'loaded', 'at_dropoff', 'unloaded', 'returned', 'completed', 'issue');

-- CreateEnum
CREATE TYPE "TripEventType" AS ENUM ('accepted', 'departed', 'arrived_pickup', 'loaded', 'departed_pickup', 'arrived_dropoff', 'unloaded', 'returned_container', 'delayed', 'problem_reported', 'completed');

-- CreateEnum
CREATE TYPE "EventSource" AS ENUM ('dispatcher', 'carrier', 'driver', 'system');

-- CreateEnum
CREATE TYPE "DocumentEntityType" AS ENUM ('order', 'trip', 'company', 'vehicle');

-- CreateEnum
CREATE TYPE "DocumentType" AS ENUM ('order_request', 'transport_note', 'pod', 'eir', 'container_photo', 'invoice', 'additional_charge_doc');

-- CreateEnum
CREATE TYPE "VerificationStatus" AS ENUM ('uploaded', 'under_review', 'approved', 'rejected', 'missing');

-- CreateEnum
CREATE TYPE "BackhaulStatus" AS ENUM ('suggested', 'viewed', 'accepted', 'rejected', 'expired');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('pending', 'partial', 'paid');

-- CreateEnum
CREATE TYPE "InvoiceStatus" AS ENUM ('issued', 'paid', 'overdue', 'cancelled');

-- CreateTable
CREATE TABLE "companies" (
    "id" TEXT NOT NULL,
    "company_name" TEXT NOT NULL,
    "company_type" "CompanyType" NOT NULL,
    "inn" TEXT,
    "contact_person" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "city" TEXT,
    "address" TEXT,
    "status" "CompanyStatus" NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "companies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "full_name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "role" "UserRole" NOT NULL,
    "company_id" TEXT NOT NULL,
    "status" "UserStatus" NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_login_at" TIMESTAMP(3),

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vehicles" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "truck_number" TEXT NOT NULL,
    "trailer_number" TEXT,
    "vehicle_type" "VehicleType" NOT NULL,
    "container_types_supported" TEXT[],
    "payload_tons" DOUBLE PRECISION,
    "current_city" TEXT,
    "availability_status" "AvailabilityStatus" NOT NULL DEFAULT 'free',
    "driver_id" TEXT,
    "gps_enabled" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,

    CONSTRAINT "vehicles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "drivers" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "full_name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "license_number" TEXT,
    "status" "DriverStatus" NOT NULL DEFAULT 'active',
    "current_location" TEXT,
    "assigned_vehicle_id" TEXT,
    "notes" TEXT,

    CONSTRAINT "drivers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orders" (
    "id" TEXT NOT NULL,
    "order_number" TEXT NOT NULL,
    "shipper_company_id" TEXT NOT NULL,
    "created_by_user_id" TEXT NOT NULL,
    "cargo_name" TEXT,
    "cargo_type" TEXT,
    "container_type" "ContainerType" NOT NULL,
    "container_count" INTEGER NOT NULL DEFAULT 1,
    "pickup_type" "PickupType" NOT NULL,
    "pickup_point_name" TEXT,
    "pickup_address" TEXT NOT NULL,
    "pickup_city" TEXT NOT NULL,
    "dropoff_point_name" TEXT,
    "dropoff_address" TEXT NOT NULL,
    "dropoff_city" TEXT NOT NULL,
    "return_container_required" BOOLEAN NOT NULL DEFAULT false,
    "ready_date" TIMESTAMP(3) NOT NULL,
    "pickup_time_window_from" TIMESTAMP(3),
    "pickup_time_window_to" TIMESTAMP(3),
    "delivery_time_window_from" TIMESTAMP(3),
    "delivery_time_window_to" TIMESTAMP(3),
    "rate_price" DECIMAL(12,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'RUB',
    "payment_terms" TEXT,
    "special_requirements" TEXT,
    "status" "OrderStatus" NOT NULL DEFAULT 'draft',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trips" (
    "id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "carrier_company_id" TEXT,
    "assigned_vehicle_id" TEXT,
    "assigned_driver_id" TEXT,
    "dispatcher_id" TEXT,
    "trip_type" "TripType" NOT NULL DEFAULT 'main_container_trip',
    "start_city" TEXT NOT NULL,
    "end_city" TEXT NOT NULL,
    "planned_departure_at" TIMESTAMP(3),
    "planned_arrival_at" TIMESTAMP(3),
    "actual_departure_at" TIMESTAMP(3),
    "actual_arrival_at" TIMESTAMP(3),
    "status" "TripStatus" NOT NULL DEFAULT 'assigned',
    "empty_miles_before" DOUBLE PRECISION,
    "loaded_miles" DOUBLE PRECISION,
    "empty_miles_after" DOUBLE PRECISION,
    "revenue" DECIMAL(12,2),
    "cost_estimate" DECIMAL(12,2),
    "margin_estimate" DECIMAL(12,2),
    "issue_flag" BOOLEAN NOT NULL DEFAULT false,
    "issue_comment" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "trips_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trip_events" (
    "id" TEXT NOT NULL,
    "trip_id" TEXT NOT NULL,
    "event_type" "TripEventType" NOT NULL,
    "event_time" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "geo_lat" DOUBLE PRECISION,
    "geo_lng" DOUBLE PRECISION,
    "comment" TEXT,
    "created_by_user_id" TEXT NOT NULL,
    "source" "EventSource" NOT NULL DEFAULT 'system',

    CONSTRAINT "trip_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "documents" (
    "id" TEXT NOT NULL,
    "entity_type" "DocumentEntityType" NOT NULL,
    "entity_id" TEXT NOT NULL,
    "document_type" "DocumentType" NOT NULL,
    "file_name" TEXT NOT NULL,
    "file_path" TEXT NOT NULL,
    "file_size" INTEGER NOT NULL,
    "mime_type" TEXT NOT NULL,
    "uploaded_by_user_id" TEXT NOT NULL,
    "uploaded_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verification_status" "VerificationStatus" NOT NULL DEFAULT 'uploaded',
    "review_comment" TEXT,
    "reviewed_by_user_id" TEXT,
    "reviewed_at" TIMESTAMP(3),
    "trip_id" TEXT,

    CONSTRAINT "documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "backhaul_suggestions" (
    "id" TEXT NOT NULL,
    "base_trip_id" TEXT NOT NULL,
    "candidate_order_id" TEXT NOT NULL,
    "candidate_trip_id" TEXT,
    "suggested_pickup_city" TEXT NOT NULL,
    "suggested_dropoff_city" TEXT NOT NULL,
    "distance_from_last_dropoff_km" DOUBLE PRECISION NOT NULL,
    "waiting_time_hours" DOUBLE PRECISION,
    "estimated_extra_cost" DECIMAL(12,2),
    "estimated_revenue" DECIMAL(12,2),
    "estimated_margin" DECIMAL(12,2),
    "score" DOUBLE PRECISION NOT NULL,
    "recommendation_reason" TEXT,
    "status" "BackhaulStatus" NOT NULL DEFAULT 'suggested',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "backhaul_suggestions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "finance_records" (
    "id" TEXT NOT NULL,
    "trip_id" TEXT NOT NULL,
    "revenue_amount" DECIMAL(12,2) NOT NULL,
    "driver_payment" DECIMAL(12,2),
    "fuel_cost_estimate" DECIMAL(12,2),
    "toll_cost_estimate" DECIMAL(12,2),
    "extra_costs" DECIMAL(12,2),
    "downtime_cost" DECIMAL(12,2),
    "margin_fact" DECIMAL(12,2),
    "payment_status" "PaymentStatus" NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "finance_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoices" (
    "id" TEXT NOT NULL,
    "invoice_number" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "trip_id" TEXT,
    "amount" DECIMAL(12,2) NOT NULL,
    "paid_amount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'RUB',
    "status" "InvoiceStatus" NOT NULL DEFAULT 'issued',
    "due_date" TIMESTAMP(3) NOT NULL,
    "paid_at" TIMESTAMP(3),
    "description" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invoices_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "vehicles_driver_id_key" ON "vehicles"("driver_id");

-- CreateIndex
CREATE UNIQUE INDEX "orders_order_number_key" ON "orders"("order_number");

-- CreateIndex
CREATE UNIQUE INDEX "finance_records_trip_id_key" ON "finance_records"("trip_id");

-- CreateIndex
CREATE UNIQUE INDEX "invoices_invoice_number_key" ON "invoices"("invoice_number");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "drivers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "drivers" ADD CONSTRAINT "drivers_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_shipper_company_id_fkey" FOREIGN KEY ("shipper_company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trips" ADD CONSTRAINT "trips_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trips" ADD CONSTRAINT "trips_carrier_company_id_fkey" FOREIGN KEY ("carrier_company_id") REFERENCES "companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trips" ADD CONSTRAINT "trips_assigned_vehicle_id_fkey" FOREIGN KEY ("assigned_vehicle_id") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trips" ADD CONSTRAINT "trips_assigned_driver_id_fkey" FOREIGN KEY ("assigned_driver_id") REFERENCES "drivers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trips" ADD CONSTRAINT "trips_dispatcher_id_fkey" FOREIGN KEY ("dispatcher_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trip_events" ADD CONSTRAINT "trip_events_trip_id_fkey" FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trip_events" ADD CONSTRAINT "trip_events_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_uploaded_by_user_id_fkey" FOREIGN KEY ("uploaded_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_reviewed_by_user_id_fkey" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_trip_id_fkey" FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "backhaul_suggestions" ADD CONSTRAINT "backhaul_suggestions_base_trip_id_fkey" FOREIGN KEY ("base_trip_id") REFERENCES "trips"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "backhaul_suggestions" ADD CONSTRAINT "backhaul_suggestions_candidate_order_id_fkey" FOREIGN KEY ("candidate_order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "backhaul_suggestions" ADD CONSTRAINT "backhaul_suggestions_candidate_trip_id_fkey" FOREIGN KEY ("candidate_trip_id") REFERENCES "trips"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "finance_records" ADD CONSTRAINT "finance_records_trip_id_fkey" FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_trip_id_fkey" FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE SET NULL ON UPDATE CASCADE;
