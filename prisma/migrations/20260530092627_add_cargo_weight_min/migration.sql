-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "cargo_weight_min" DOUBLE PRECISION;

-- AddForeignKey
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_assigned_trailer_id_fkey" FOREIGN KEY ("assigned_trailer_id") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
