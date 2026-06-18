-- AlterTable
ALTER TABLE "vehicles" ADD COLUMN IF NOT EXISTS "fuel_settings" JSONB;
