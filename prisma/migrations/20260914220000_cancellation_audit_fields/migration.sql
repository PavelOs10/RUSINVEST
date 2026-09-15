ALTER TABLE "orders"
  ADD COLUMN "cancelled_at" TIMESTAMP(3),
  ADD COLUMN "cancelled_by_user_id" TEXT,
  ADD COLUMN "cancelled_by_role" TEXT,
  ADD COLUMN "cancel_reason" TEXT;

ALTER TABLE "trips"
  ADD COLUMN "cancelled_at" TIMESTAMP(3),
  ADD COLUMN "cancelled_by_user_id" TEXT,
  ADD COLUMN "cancelled_by_role" TEXT,
  ADD COLUMN "cancel_reason" TEXT;

CREATE INDEX "orders_cancelled_at_idx" ON "orders"("cancelled_at");
CREATE INDEX "trips_cancelled_at_idx" ON "trips"("cancelled_at");
