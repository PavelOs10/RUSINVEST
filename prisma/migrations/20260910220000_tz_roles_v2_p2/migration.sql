-- P2 ТЗ v2.0: источники заявки, приоритет диспетчера, журнал изменений,
-- одно confirmed-назначение, связь proposedBy.

CREATE TYPE "OrderIntakeChannel" AS ENUM ('cabinet', 'api', 'rusinvest_manual');

ALTER TABLE "orders"
  ADD COLUMN "intake_channel" "OrderIntakeChannel" NOT NULL DEFAULT 'cabinet',
  ADD COLUMN "dispatch_priority" TEXT NOT NULL DEFAULT 'normal';

CREATE INDEX "orders_intake_channel_idx" ON "orders"("intake_channel");
CREATE INDEX "orders_dispatch_priority_idx" ON "orders"("dispatch_priority");

UPDATE "orders" AS o
SET "intake_channel" = 'rusinvest_manual'
FROM "users" AS u
WHERE o."created_by_user_id" = u.id
  AND o."order_source" = 'platform'
  AND u.role IN ('dispatcher', 'admin');

-- Один confirmed на заявку: оставляем самое раннее, если вдруг есть дубли.
DELETE FROM "order_assignments" a
USING "order_assignments" b
WHERE a.status = 'confirmed'
  AND b.status = 'confirmed'
  AND a."order_id" = b."order_id"
AND (
    a."created_at" > b."created_at"
    OR (a."created_at" = b."created_at" AND a.id > b.id)
  );

ALTER TABLE "order_assignments"
  ADD CONSTRAINT "order_assignments_proposed_by_user_id_fkey"
  FOREIGN KEY ("proposed_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE UNIQUE INDEX "order_assignments_one_confirmed_per_order"
  ON "order_assignments"("order_id")
  WHERE "status" = 'confirmed';

CREATE TABLE "order_change_logs" (
  "id" TEXT NOT NULL,
  "order_id" TEXT NOT NULL,
  "user_id" TEXT,
  "field" TEXT NOT NULL,
  "old_value" TEXT,
  "new_value" TEXT,
  "reason" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "order_change_logs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "order_change_logs_order_id_created_at_idx" ON "order_change_logs"("order_id", "created_at");

ALTER TABLE "order_change_logs"
  ADD CONSTRAINT "order_change_logs_order_id_fkey"
  FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "order_change_logs"
  ADD CONSTRAINT "order_change_logs_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Рейсы без перевозчика не являются исполнением: убираем пустые leftover.
DELETE FROM "trip_events"
WHERE "trip_id" IN (
  SELECT t.id FROM "trips" t
  WHERE t."carrier_company_id" IS NULL
    AND t."actual_departure_at" IS NULL
    AND t.status IN ('assigned', 'accepted')
    AND NOT EXISTS (SELECT 1 FROM "finance_records" f WHERE f."trip_id" = t.id)
    AND NOT EXISTS (SELECT 1 FROM "order_assignments" a WHERE a."trip_id" = t.id)
    AND NOT EXISTS (SELECT 1 FROM "documents" d WHERE d."trip_id" = t.id)
);

DELETE FROM "trips" t
WHERE t."carrier_company_id" IS NULL
  AND t."actual_departure_at" IS NULL
  AND t.status IN ('assigned', 'accepted')
  AND NOT EXISTS (SELECT 1 FROM "finance_records" f WHERE f."trip_id" = t.id)
  AND NOT EXISTS (SELECT 1 FROM "order_assignments" a WHERE a."trip_id" = t.id)
  AND NOT EXISTS (SELECT 1 FROM "documents" d WHERE d."trip_id" = t.id);
