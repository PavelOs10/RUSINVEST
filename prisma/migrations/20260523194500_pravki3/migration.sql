-- CreateEnum
CREATE TYPE "VehicleKind" AS ENUM ('truck', 'trailer');

-- AlterTable
ALTER TABLE "orders" ADD COLUMN "distance_km" DOUBLE PRECISION,
ADD COLUMN "dropoff_contact" TEXT;

-- AlterTable
ALTER TABLE "vehicles" ADD COLUMN "vehicle_kind" "VehicleKind" NOT NULL DEFAULT 'truck',
ADD COLUMN "display_name" TEXT,
ADD COLUMN "ownership_type" TEXT,
ADD COLUMN "vehicle_group" TEXT,
ADD COLUMN "assigned_trailer_id" TEXT;
