-- DriverStatus: maintenance
ALTER TYPE "DriverStatus" ADD VALUE IF NOT EXISTS 'maintenance';

-- Driver rating
ALTER TABLE "drivers" ADD COLUMN IF NOT EXISTS "rating" DOUBLE PRECISION DEFAULT 4.5;

-- Vehicle extras
ALTER TABLE "vehicles" ADD COLUMN IF NOT EXISTS "avatar_path" TEXT;
ALTER TABLE "vehicles" ADD COLUMN IF NOT EXISTS "counter_type" TEXT DEFAULT 'odometer';
ALTER TABLE "vehicles" ADD COLUMN IF NOT EXISTS "second_counter_enabled" BOOLEAN DEFAULT false;
ALTER TABLE "vehicles" ADD COLUMN IF NOT EXISTS "gibdd_fines_enabled" BOOLEAN DEFAULT false;
