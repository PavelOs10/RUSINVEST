-- AlterTable
ALTER TABLE "trips" ADD COLUMN "assigned_driver2_id" TEXT;

-- CreateIndex
CREATE INDEX "trips_assigned_driver2_id_idx" ON "trips"("assigned_driver2_id");

-- AddForeignKey
ALTER TABLE "trips" ADD CONSTRAINT "trips_assigned_driver2_id_fkey" FOREIGN KEY ("assigned_driver2_id") REFERENCES "drivers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
