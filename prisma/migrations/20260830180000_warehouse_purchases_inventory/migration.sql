-- Закупки и инвентаризация склада. Склад не создаёт финансовые операции.

ALTER TABLE "spare_part_movements"
  ADD COLUMN IF NOT EXISTS "purchase_id" TEXT,
  ADD COLUMN IF NOT EXISTS "inventory_id" TEXT,
  ADD COLUMN IF NOT EXISTS "bank_transaction_id" TEXT;

CREATE TABLE "warehouse_purchases" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ordered',
    "warehouse_id" TEXT NOT NULL,
    "supplier" TEXT,
    "comment" TEXT,
    "actor_user_id" TEXT,
    "actor_name" TEXT NOT NULL,
    "ordered_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "received_at" TIMESTAMP(3),
    "bank_transaction_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "warehouse_purchases_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "warehouse_purchases_company_id_number_key" ON "warehouse_purchases"("company_id", "number");
CREATE INDEX "warehouse_purchases_company_id_status_idx" ON "warehouse_purchases"("company_id", "status");

ALTER TABLE "warehouse_purchases"
  ADD CONSTRAINT "warehouse_purchases_company_id_fkey"
  FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "warehouse_purchases"
  ADD CONSTRAINT "warehouse_purchases_warehouse_id_fkey"
  FOREIGN KEY ("warehouse_id") REFERENCES "warehouse_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "warehouse_purchase_items" (
    "id" TEXT NOT NULL,
    "purchase_id" TEXT NOT NULL,
    "spare_part_id" TEXT NOT NULL,
    "quantity_ordered" DOUBLE PRECISION NOT NULL,
    "quantity_received" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "unit_price" DECIMAL(12,2),

    CONSTRAINT "warehouse_purchase_items_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "warehouse_purchase_items_purchase_id_idx" ON "warehouse_purchase_items"("purchase_id");

ALTER TABLE "warehouse_purchase_items"
  ADD CONSTRAINT "warehouse_purchase_items_purchase_id_fkey"
  FOREIGN KEY ("purchase_id") REFERENCES "warehouse_purchases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "warehouse_purchase_items"
  ADD CONSTRAINT "warehouse_purchase_items_spare_part_id_fkey"
  FOREIGN KEY ("spare_part_id") REFERENCES "spare_parts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "warehouse_inventories" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "warehouse_id" TEXT NOT NULL,
    "commission" TEXT,
    "comment" TEXT,
    "actor_user_id" TEXT,
    "actor_name" TEXT NOT NULL,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "posted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "warehouse_inventories_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "warehouse_inventories_company_id_number_key" ON "warehouse_inventories"("company_id", "number");
CREATE INDEX "warehouse_inventories_company_id_status_idx" ON "warehouse_inventories"("company_id", "status");

ALTER TABLE "warehouse_inventories"
  ADD CONSTRAINT "warehouse_inventories_company_id_fkey"
  FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "warehouse_inventories"
  ADD CONSTRAINT "warehouse_inventories_warehouse_id_fkey"
  FOREIGN KEY ("warehouse_id") REFERENCES "warehouse_locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "warehouse_inventory_lines" (
    "id" TEXT NOT NULL,
    "inventory_id" TEXT NOT NULL,
    "spare_part_id" TEXT NOT NULL,
    "system_qty" DOUBLE PRECISION NOT NULL,
    "fact_qty" DOUBLE PRECISION NOT NULL,
    "reason" TEXT,

    CONSTRAINT "warehouse_inventory_lines_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "warehouse_inventory_lines_inventory_id_idx" ON "warehouse_inventory_lines"("inventory_id");

ALTER TABLE "warehouse_inventory_lines"
  ADD CONSTRAINT "warehouse_inventory_lines_inventory_id_fkey"
  FOREIGN KEY ("inventory_id") REFERENCES "warehouse_inventories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "warehouse_inventory_lines"
  ADD CONSTRAINT "warehouse_inventory_lines_spare_part_id_fkey"
  FOREIGN KEY ("spare_part_id") REFERENCES "spare_parts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "spare_part_movements"
  ADD CONSTRAINT "spare_part_movements_purchase_id_fkey"
  FOREIGN KEY ("purchase_id") REFERENCES "warehouse_purchases"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "spare_part_movements"
  ADD CONSTRAINT "spare_part_movements_inventory_id_fkey"
  FOREIGN KEY ("inventory_id") REFERENCES "warehouse_inventories"("id") ON DELETE SET NULL ON UPDATE CASCADE;
