-- Companies: manager / contact
ALTER TABLE "companies" ADD COLUMN "manager" TEXT;
ALTER TABLE "companies" ADD COLUMN "manager_contact" TEXT;

-- Users: password rotation
ALTER TABLE "users" ADD COLUMN "password_changed_at" TIMESTAMP(3);
ALTER TABLE "users" ADD COLUMN "must_change_password" BOOLEAN NOT NULL DEFAULT false;

-- Vehicles: split make/model, STS series
ALTER TABLE "vehicles" ADD COLUMN "make" TEXT;
ALTER TABLE "vehicles" ADD COLUMN "model" TEXT;
ALTER TABLE "vehicles" ADD COLUMN "sts_series" TEXT;

-- Orders: rate unit, terminal, multi-container, container numbers
ALTER TABLE "orders" ADD COLUMN "rate_unit" TEXT NOT NULL DEFAULT 'total';
ALTER TABLE "orders" ADD COLUMN "terminal" TEXT;
ALTER TABLE "orders" ADD COLUMN "container_types_list" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "orders" ADD COLUMN "container_numbers" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- Trips: ETA
ALTER TABLE "trips" ADD COLUMN "eta_at" TIMESTAMP(3);

-- Fines
CREATE TABLE "fines" (
  "id" TEXT NOT NULL,
  "company_id" TEXT NOT NULL,
  "vehicle_id" TEXT,
  "driver_id" TEXT,
  "fine_number" TEXT NOT NULL,
  "article" TEXT,
  "violation_date" TIMESTAMP(3),
  "location" TEXT,
  "amount" DECIMAL(12,2) NOT NULL,
  "discount_amount" DECIMAL(12,2),
  "due_date" TIMESTAMP(3),
  "status" TEXT NOT NULL DEFAULT 'unpaid',
  "paid_at" TIMESTAMP(3),
  "source" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "fines_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "fines" ADD CONSTRAINT "fines_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "fines" ADD CONSTRAINT "fines_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "fines" ADD CONSTRAINT "fines_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "drivers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Notifications
CREATE TABLE "notifications" (
  "id" TEXT NOT NULL,
  "user_id" TEXT,
  "company_id" TEXT,
  "role" TEXT,
  "type" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "body" TEXT,
  "link" TEXT,
  "is_read" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Callback requests
CREATE TABLE "callback_requests" (
  "id" TEXT NOT NULL,
  "topic" TEXT,
  "name" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "user_id" TEXT,
  "company_id" TEXT,
  "status" TEXT NOT NULL DEFAULT 'new',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "callback_requests_pkey" PRIMARY KEY ("id")
);
