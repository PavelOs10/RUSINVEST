ALTER TABLE "orders"
  ADD COLUMN "public_id" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
  ADD COLUMN "carrier_payout" DECIMAL(12,2),
  ADD COLUMN "is_public" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "public_payout_visible" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "public_weight_visible" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "public_published_at" TIMESTAMP(3),
  ADD COLUMN "public_expires_at" TIMESTAMP(3),
  ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE UNIQUE INDEX "orders_public_id_key" ON "orders"("public_id");
CREATE INDEX "orders_is_public_status_ready_date_idx"
  ON "orders"("is_public", "status", "ready_date");
