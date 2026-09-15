-- P3 ТЗ v2.0: контур заказчика — шаблоны, внешний ID, бухгалтер, профиль.

ALTER TYPE "CompanyStaffRole" ADD VALUE IF NOT EXISTS 'accountant';

ALTER TABLE "users"
  ADD COLUMN "can_create_orders" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "companies"
  ADD COLUMN "edo_operator" TEXT,
  ADD COLUMN "edo_id" TEXT,
  ADD COLUMN "logistics_profile" TEXT,
  ADD COLUMN "standard_requirements" TEXT,
  ADD COLUMN "sites_json" JSONB,
  ADD COLUMN "signers_json" JSONB,
  ADD COLUMN "profile_updated_at" TIMESTAMP(3);

ALTER TABLE "orders"
  ADD COLUMN "external_id" TEXT,
  ADD COLUMN "idempotency_key" TEXT;

CREATE UNIQUE INDEX "orders_idempotency_key_key" ON "orders"("idempotency_key");
CREATE UNIQUE INDEX "orders_shipper_company_id_external_id_key" ON "orders"("shipper_company_id", "external_id");

CREATE TABLE "order_templates" (
  "id" TEXT NOT NULL,
  "company_id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "created_by_user_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "order_templates_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "order_templates_company_id_created_at_idx" ON "order_templates"("company_id", "created_at");

ALTER TABLE "order_templates"
  ADD CONSTRAINT "order_templates_company_id_fkey"
  FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "order_templates"
  ADD CONSTRAINT "order_templates_created_by_user_id_fkey"
  FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
