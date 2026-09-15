-- Модуль «Склад» перевозчика: справочник складов, остатки по точкам, неизменяемый журнал движений.

CREATE TABLE "warehouse_locations" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "warehouse_locations_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "warehouse_locations_company_id_name_key" ON "warehouse_locations"("company_id", "name");
CREATE INDEX "warehouse_locations_company_id_is_active_idx" ON "warehouse_locations"("company_id", "is_active");

ALTER TABLE "warehouse_locations"
  ADD CONSTRAINT "warehouse_locations_company_id_fkey"
  FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "spare_parts"
  ADD COLUMN IF NOT EXISTS "purchase_price" DECIMAL(12,2),
  ADD COLUMN IF NOT EXISTS "average_cost" DECIMAL(12,2),
  ADD COLUMN IF NOT EXISTS "min_quantity" DOUBLE PRECISION NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "storage_cell" TEXT,
  ADD COLUMN IF NOT EXISTS "supplier" TEXT,
  ADD COLUMN IF NOT EXISTS "oem" TEXT,
  ADD COLUMN IF NOT EXISTS "comment" TEXT,
  ADD COLUMN IF NOT EXISTS "received_at" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "spare_parts_company_id_category_idx" ON "spare_parts"("company_id", "category");

UPDATE "spare_parts"
SET
  "purchase_price" = COALESCE("purchase_price", "price"),
  "average_cost" = COALESCE("average_cost", "price")
WHERE "price" IS NOT NULL;

CREATE TABLE "spare_part_balances" (
    "id" TEXT NOT NULL,
    "spare_part_id" TEXT NOT NULL,
    "warehouse_id" TEXT NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "reserved_quantity" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "storage_cell" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "spare_part_balances_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "spare_part_balances_spare_part_id_warehouse_id_key" ON "spare_part_balances"("spare_part_id", "warehouse_id");
CREATE INDEX "spare_part_balances_warehouse_id_idx" ON "spare_part_balances"("warehouse_id");

ALTER TABLE "spare_part_balances"
  ADD CONSTRAINT "spare_part_balances_spare_part_id_fkey"
  FOREIGN KEY ("spare_part_id") REFERENCES "spare_parts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "spare_part_balances"
  ADD CONSTRAINT "spare_part_balances_warehouse_id_fkey"
  FOREIGN KEY ("warehouse_id") REFERENCES "warehouse_locations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "spare_part_movements" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "spare_part_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "occurred_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "quantity" DOUBLE PRECISION NOT NULL,
    "quantity_delta" DOUBLE PRECISION NOT NULL,
    "reserved_delta" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "from_warehouse_id" TEXT,
    "to_warehouse_id" TEXT,
    "actor_user_id" TEXT,
    "actor_name" TEXT NOT NULL,
    "basis" TEXT,
    "comment" TEXT,
    "reason" TEXT,
    "unit_price" DECIMAL(12,2),
    "total_cost" DECIMAL(12,2),
    "problem_id" TEXT,
    "vehicle_id" TEXT,
    "trip_id" TEXT,
    "work_order_id" TEXT,
    "document_name" TEXT,
    "document_path" TEXT,
    "quantity_after" DOUBLE PRECISION,
    "reserved_after" DOUBLE PRECISION,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "spare_part_movements_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "spare_part_movements_company_id_occurred_at_idx" ON "spare_part_movements"("company_id", "occurred_at");
CREATE INDEX "spare_part_movements_spare_part_id_occurred_at_idx" ON "spare_part_movements"("spare_part_id", "occurred_at");
CREATE INDEX "spare_part_movements_type_occurred_at_idx" ON "spare_part_movements"("type", "occurred_at");

ALTER TABLE "spare_part_movements"
  ADD CONSTRAINT "spare_part_movements_company_id_fkey"
  FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "spare_part_movements"
  ADD CONSTRAINT "spare_part_movements_spare_part_id_fkey"
  FOREIGN KEY ("spare_part_id") REFERENCES "spare_parts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "spare_part_movements"
  ADD CONSTRAINT "spare_part_movements_from_warehouse_id_fkey"
  FOREIGN KEY ("from_warehouse_id") REFERENCES "warehouse_locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "spare_part_movements"
  ADD CONSTRAINT "spare_part_movements_to_warehouse_id_fkey"
  FOREIGN KEY ("to_warehouse_id") REFERENCES "warehouse_locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "spare_part_movements"
  ADD CONSTRAINT "spare_part_movements_problem_id_fkey"
  FOREIGN KEY ("problem_id") REFERENCES "fleet_problems"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "spare_part_movements"
  ADD CONSTRAINT "spare_part_movements_vehicle_id_fkey"
  FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "spare_part_movements"
  ADD CONSTRAINT "spare_part_movements_work_order_id_fkey"
  FOREIGN KEY ("work_order_id") REFERENCES "work_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "fleet_problem_parts" ADD COLUMN IF NOT EXISTS "warehouse_id" TEXT;

ALTER TABLE "fleet_problem_parts"
  ADD CONSTRAINT "fleet_problem_parts_warehouse_id_fkey"
  FOREIGN KEY ("warehouse_id") REFERENCES "warehouse_locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
