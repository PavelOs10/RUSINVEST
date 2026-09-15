-- P1 ТЗ v2.0: условия заказчиков, запросы изменения лимита, пороги полномочий.

CREATE TYPE "LimitChangeRequestType" AS ENUM ('permanent', 'temporary', 'deferment', 'one_off');
CREATE TYPE "LimitChangeRequestStatus" AS ENUM ('pending', 'approved', 'rejected', 'cancelled');

ALTER TABLE "shipper_credit_terms"
  ADD COLUMN "temporary_increase_amount" DECIMAL(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN "temporary_increase_until" TIMESTAMP(3);

CREATE TABLE "shipper_credit_policies" (
  "id" TEXT NOT NULL,
  "dispatcher_max_approve_amount" DECIMAL(12, 2),
  "updated_at" TIMESTAMP(3) NOT NULL,
  "updated_by_user_id" TEXT,

  CONSTRAINT "shipper_credit_policies_pkey" PRIMARY KEY ("id")
);

INSERT INTO "shipper_credit_policies" ("id", "dispatcher_max_approve_amount", "updated_at")
VALUES ('default', NULL, NOW());

CREATE TABLE "limit_change_requests" (
  "id" TEXT NOT NULL,
  "company_id" TEXT NOT NULL,
  "type" "LimitChangeRequestType" NOT NULL,
  "status" "LimitChangeRequestStatus" NOT NULL DEFAULT 'pending',
  "increase_amount" DECIMAL(12, 2),
  "requested_deferment_days" INTEGER,
  "valid_until" TIMESTAMP(3),
  "order_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "requester_note" TEXT,
  "decision_reason" TEXT,
  "letter_file_name" TEXT,
  "letter_file_path" TEXT,
  "letter_mime_type" TEXT,
  "letter_file_size" INTEGER,
  "requested_by_user_id" TEXT NOT NULL,
  "decided_by_user_id" TEXT,
  "decided_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "limit_change_requests_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "limit_change_requests_company_id_status_idx" ON "limit_change_requests"("company_id", "status");
CREATE INDEX "limit_change_requests_status_created_at_idx" ON "limit_change_requests"("status", "created_at");

ALTER TABLE "limit_change_requests"
  ADD CONSTRAINT "limit_change_requests_company_id_fkey"
  FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "limit_change_requests"
  ADD CONSTRAINT "limit_change_requests_requested_by_user_id_fkey"
  FOREIGN KEY ("requested_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "limit_change_requests"
  ADD CONSTRAINT "limit_change_requests_decided_by_user_id_fkey"
  FOREIGN KEY ("decided_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
