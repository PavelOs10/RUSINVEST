-- AlterTable
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "dropoff_contact_name" TEXT;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "accepted_vat_modes" TEXT[] DEFAULT ARRAY[]::TEXT[];
