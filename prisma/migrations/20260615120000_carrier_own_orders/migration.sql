-- CreateEnum
CREATE TYPE "OrderSource" AS ENUM ('platform', 'carrier_own');

-- AlterTable
ALTER TABLE "orders" ADD COLUMN "order_source" "OrderSource" NOT NULL DEFAULT 'platform';
ALTER TABLE "orders" ADD COLUMN "owner_carrier_company_id" TEXT;
ALTER TABLE "orders" ADD COLUMN "external_customer_name" TEXT;
ALTER TABLE "orders" ADD COLUMN "external_customer_phone" TEXT;
ALTER TABLE "orders" ADD COLUMN "external_customer_inn" TEXT;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_owner_carrier_company_id_fkey" FOREIGN KEY ("owner_carrier_company_id") REFERENCES "companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;
