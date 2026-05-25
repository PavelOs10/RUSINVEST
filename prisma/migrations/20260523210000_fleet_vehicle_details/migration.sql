-- AlterTable
ALTER TABLE "vehicles"
ADD COLUMN "manufacture_year" INTEGER,
ADD COLUMN "make_model" TEXT,
ADD COLUMN "vin" TEXT,
ADD COLUMN "sts_number" TEXT,
ADD COLUMN "requisites" TEXT,
ADD COLUMN "garage_number" TEXT,
ADD COLUMN "odometer_km" DOUBLE PRECISION,
ADD COLUMN "fleet_status" TEXT NOT NULL DEFAULT 'active',
ADD COLUMN "body_type" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "vehicles_assigned_trailer_id_key" ON "vehicles"("assigned_trailer_id");
