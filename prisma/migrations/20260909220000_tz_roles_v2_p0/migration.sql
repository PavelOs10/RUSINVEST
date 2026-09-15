-- P0 ТЗ v2.0: назначение, финансовый допуск, ограничение компании, уникальный ИНН.

CREATE TYPE "CompanyAccessState" AS ENUM ('operational', 'restricted_new_ops', 'emergency_blocked');
CREATE TYPE "FinancialAdmissionStatus" AS ENUM ('none', 'awaiting_decision', 'admitted', 'rejected');
CREATE TYPE "OrderAssignmentStatus" AS ENUM ('proposed', 'confirmed', 'rejected', 'superseded');
CREATE TYPE "AssignmentConfirmationMethod" AS ENUM ('self_take', 'carrier_staff', 'rusinvest_platform', 'rusinvest_phone');
CREATE TYPE "LimitReservationStatus" AS ENUM ('reserved', 'released', 'consumed');

ALTER TYPE "OrderStatus" ADD VALUE IF NOT EXISTS 'awaiting_financial_decision';

ALTER TABLE "companies"
  ADD COLUMN "access_state" "CompanyAccessState" NOT NULL DEFAULT 'operational',
  ADD COLUMN "access_reason" TEXT,
  ADD COLUMN "access_changed_at" TIMESTAMP(3),
  ADD COLUMN "access_changed_by_id" TEXT;

ALTER TABLE "companies"
  ADD CONSTRAINT "companies_access_changed_by_id_fkey"
  FOREIGN KEY ("access_changed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

UPDATE "companies"
SET
  "access_state" = 'emergency_blocked',
  "access_reason" = COALESCE(NULLIF(BTRIM("blacklist_reason"), ''), 'Экстренная блокировка (чёрный список)'),
  "access_changed_at" = NOW()
WHERE "is_blacklisted" = true;

ALTER TABLE "users"
  ADD COLUMN "can_override_trip_resources" BOOLEAN NOT NULL DEFAULT false;

UPDATE "users"
SET "can_override_trip_resources" = true
WHERE "role" = 'admin';

ALTER TABLE "orders"
  ADD COLUMN "financial_admission" "FinancialAdmissionStatus" NOT NULL DEFAULT 'none';

UPDATE "orders"
SET "financial_admission" = 'admitted'
WHERE "order_source" = 'platform'
  AND "status" NOT IN ('draft');

CREATE TABLE "shipper_credit_terms" (
  "id" TEXT NOT NULL,
  "company_id" TEXT NOT NULL,
  "limit_amount" DECIMAL(12,2) NOT NULL,
  "deferment_days" INTEGER NOT NULL DEFAULT 0,
  "used_amount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "status" TEXT NOT NULL DEFAULT 'active',
  "valid_from" TIMESTAMP(3),
  "valid_to" TIMESTAMP(3),
  "note" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "shipper_credit_terms_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "shipper_credit_terms_company_id_key" ON "shipper_credit_terms"("company_id");

ALTER TABLE "shipper_credit_terms"
  ADD CONSTRAINT "shipper_credit_terms_company_id_fkey"
  FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "limit_reservations" (
  "id" TEXT NOT NULL,
  "order_id" TEXT NOT NULL,
  "company_id" TEXT NOT NULL,
  "terms_id" TEXT,
  "amount" DECIMAL(12,2) NOT NULL,
  "status" "LimitReservationStatus" NOT NULL DEFAULT 'reserved',
  "idempotency_key" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "released_at" TIMESTAMP(3),
  "consumed_at" TIMESTAMP(3),

  CONSTRAINT "limit_reservations_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "limit_reservations_order_id_key" ON "limit_reservations"("order_id");
CREATE UNIQUE INDEX "limit_reservations_idempotency_key_key" ON "limit_reservations"("idempotency_key");
CREATE INDEX "limit_reservations_company_id_status_idx" ON "limit_reservations"("company_id", "status");

ALTER TABLE "limit_reservations"
  ADD CONSTRAINT "limit_reservations_order_id_fkey"
  FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "limit_reservations"
  ADD CONSTRAINT "limit_reservations_company_id_fkey"
  FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "limit_reservations"
  ADD CONSTRAINT "limit_reservations_terms_id_fkey"
  FOREIGN KEY ("terms_id") REFERENCES "shipper_credit_terms"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "order_assignments" (
  "id" TEXT NOT NULL,
  "order_id" TEXT NOT NULL,
  "carrier_company_id" TEXT NOT NULL,
  "trip_id" TEXT,
  "status" "OrderAssignmentStatus" NOT NULL DEFAULT 'proposed',
  "confirmation_method" "AssignmentConfirmationMethod",
  "confirmation_basis" TEXT,
  "reject_reason" TEXT,
  "proposed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "proposed_by_user_id" TEXT,
  "confirmed_at" TIMESTAMP(3),
  "confirmed_by_user_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "order_assignments_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "order_assignments_trip_id_key" ON "order_assignments"("trip_id");
CREATE UNIQUE INDEX "order_assignments_one_confirmed" ON "order_assignments"("order_id") WHERE "status" = 'confirmed';
CREATE INDEX "order_assignments_order_id_status_idx" ON "order_assignments"("order_id", "status");
CREATE INDEX "order_assignments_carrier_company_id_status_idx" ON "order_assignments"("carrier_company_id", "status");

ALTER TABLE "order_assignments"
  ADD CONSTRAINT "order_assignments_order_id_fkey"
  FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "order_assignments"
  ADD CONSTRAINT "order_assignments_carrier_company_id_fkey"
  FOREIGN KEY ("carrier_company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "order_assignments"
  ADD CONSTRAINT "order_assignments_trip_id_fkey"
  FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "order_assignments"
  ADD CONSTRAINT "order_assignments_confirmed_by_user_id_fkey"
  FOREIGN KEY ("confirmed_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "order_assignments" (
  "id",
  "order_id",
  "carrier_company_id",
  "trip_id",
  "status",
  "confirmation_method",
  "confirmation_basis",
  "proposed_at",
  "confirmed_at",
  "created_at",
  "updated_at"
)
SELECT
  gen_random_uuid()::text,
  ranked.order_id,
  ranked.carrier_company_id,
  ranked.id,
  'confirmed',
  'self_take',
  'Миграция P0: подтверждённое назначение по существующему рейсу',
  ranked.created_at,
  ranked.created_at,
  NOW(),
  NOW()
FROM (
  SELECT
    t.*,
    ROW_NUMBER() OVER (PARTITION BY t.order_id ORDER BY t.created_at ASC) AS rn
  FROM "trips" t
  WHERE t.carrier_company_id IS NOT NULL
) ranked
WHERE ranked.rn = 1;

UPDATE "companies"
SET "inn" = NULL
WHERE "inn" IS NULL OR BTRIM("inn") = '';

UPDATE "companies" AS newer
SET "inn" = NULL
FROM "companies" AS older
WHERE newer.inn IS NOT NULL
  AND older.inn IS NOT NULL
  AND newer.inn = older.inn
  AND newer.id <> older.id
  AND (
    older.created_at < newer.created_at
    OR (older.created_at = newer.created_at AND older.id < newer.id)
  );

CREATE UNIQUE INDEX "companies_inn_key" ON "companies"("inn");
