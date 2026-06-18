-- DriverStatus: new values
ALTER TYPE "DriverStatus" ADD VALUE IF NOT EXISTS 'on_trip';
ALTER TYPE "DriverStatus" ADD VALUE IF NOT EXISTS 'sick_leave';
ALTER TYPE "DriverStatus" ADD VALUE IF NOT EXISTS 'vacation';
ALTER TYPE "DriverStatus" ADD VALUE IF NOT EXISTS 'dismissed';

-- Document expiry for validation
ALTER TABLE "driver_identity_documents" ADD COLUMN IF NOT EXISTS "expiry_date" DATE;

-- Clear duplicate vehicle assignments (keep vehicle.driver_id owner)
UPDATE "drivers" d
SET "assigned_vehicle_id" = NULL
WHERE d."assigned_vehicle_id" IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM "vehicles" v
    WHERE v.id = d."assigned_vehicle_id" AND v."driver_id" IS NOT NULL AND v."driver_id" <> d.id
  );

UPDATE "drivers" d
SET "assigned_vehicle_id" = NULL
WHERE d."assigned_vehicle_id" IS NOT NULL
  AND d.id NOT IN (
    SELECT DISTINCT ON ("assigned_vehicle_id") id
    FROM "drivers"
    WHERE "assigned_vehicle_id" IS NOT NULL
    ORDER BY "assigned_vehicle_id", "updated_at" DESC NULLS LAST
  );

-- Unique assigned vehicle per driver
CREATE UNIQUE INDEX IF NOT EXISTS "drivers_assigned_vehicle_id_key" ON "drivers"("assigned_vehicle_id") WHERE "assigned_vehicle_id" IS NOT NULL;
