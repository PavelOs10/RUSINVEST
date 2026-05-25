-- CreateEnum
CREATE TYPE "OrderDirection" AS ENUM ('import_route', 'export_backhaul');

-- CreateEnum
CREATE TYPE "CustomsRegime" AS ENUM ('GTD', 'TT');

-- CreateEnum
CREATE TYPE "VatMode" AS ENUM ('no_vat', 'vat_0', 'vat_5', 'vat_7', 'vat_10', 'vat_22');

-- AlterTable
ALTER TABLE "companies" ADD COLUMN     "vat_mode" "VatMode" NOT NULL DEFAULT 'no_vat';

-- AlterTable
ALTER TABLE "invoices" ADD COLUMN     "edo_deadline" TIMESTAMP(3),
ADD COLUMN     "upd_number" TEXT;

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "cargo_weight" DOUBLE PRECISION,
ADD COLUMN     "container_type_detailed" TEXT,
ADD COLUMN     "customs_address" TEXT,
ADD COLUMN     "customs_regime" "CustomsRegime",
ADD COLUMN     "delivery_date" TIMESTAMP(3),
ADD COLUMN     "dropoff_coordinates" TEXT,
ADD COLUMN     "is_dangerous_cargo" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "order_direction" "OrderDirection",
ADD COLUMN     "packaging" TEXT,
ADD COLUMN     "port_code" TEXT,
ADD COLUMN     "shipping_line" TEXT,
ADD COLUMN     "total_weight_estimate" DOUBLE PRECISION,
ADD COLUMN     "vat_mode" "VatMode";
