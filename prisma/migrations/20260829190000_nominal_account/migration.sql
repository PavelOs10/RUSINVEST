-- AlterTable: users
ALTER TABLE "users" ADD COLUMN "can_view_finance" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable: bank_accounts
ALTER TABLE "bank_accounts" ADD COLUMN "reserved_amount" DECIMAL(14,2) NOT NULL DEFAULT 0;
ALTER TABLE "bank_accounts" ADD COLUMN "financing_debt" DECIMAL(14,2) NOT NULL DEFAULT 0;
ALTER TABLE "bank_accounts" ADD COLUMN "working_capital_limit" DECIMAL(14,2) NOT NULL DEFAULT 0;
ALTER TABLE "bank_accounts" ADD COLUMN "working_capital_used" DECIMAL(14,2) NOT NULL DEFAULT 0;
ALTER TABLE "bank_accounts" ADD COLUMN "notify_on_operations" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "bank_accounts" ADD COLUMN "notify_on_withdrawals" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "bank_accounts" ADD COLUMN "notify_email" TEXT;
ALTER TABLE "bank_accounts" ADD COLUMN "daily_withdrawal_limit" DECIMAL(14,2);
ALTER TABLE "bank_accounts" ADD COLUMN "single_operation_limit" DECIMAL(14,2);
ALTER TABLE "bank_accounts" ADD COLUMN "large_operation_threshold" DECIMAL(14,2) NOT NULL DEFAULT 500000;
ALTER TABLE "bank_accounts" ADD COLUMN "require_large_op_confirmation" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable: bank_transactions — expand ledger
ALTER TABLE "bank_transactions" ADD COLUMN "operation_number" TEXT;
ALTER TABLE "bank_transactions" ADD COLUMN "type" TEXT;
ALTER TABLE "bank_transactions" ADD COLUMN "counterparty" TEXT;
ALTER TABLE "bank_transactions" ADD COLUMN "trip_id" TEXT;
ALTER TABLE "bank_transactions" ADD COLUMN "trip_number" TEXT;
ALTER TABLE "bank_transactions" ADD COLUMN "vehicle_label" TEXT;
ALTER TABLE "bank_transactions" ADD COLUMN "purpose" TEXT NOT NULL DEFAULT '';
ALTER TABLE "bank_transactions" ADD COLUMN "status" TEXT NOT NULL DEFAULT 'executed';
ALTER TABLE "bank_transactions" ADD COLUMN "error_reason" TEXT;
ALTER TABLE "bank_transactions" ADD COLUMN "source" TEXT;
ALTER TABLE "bank_transactions" ADD COLUMN "source_id" TEXT;
ALTER TABLE "bank_transactions" ADD COLUMN "source_url" TEXT;
ALTER TABLE "bank_transactions" ADD COLUMN "balance_before" DECIMAL(14,2) NOT NULL DEFAULT 0;
ALTER TABLE "bank_transactions" ADD COLUMN "balance_after" DECIMAL(14,2) NOT NULL DEFAULT 0;
ALTER TABLE "bank_transactions" ADD COLUMN "document_path" TEXT;
ALTER TABLE "bank_transactions" ADD COLUMN "document_name" TEXT;
ALTER TABLE "bank_transactions" ADD COLUMN "is_reversal" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "bank_transactions" ADD COLUMN "reverses_id" TEXT;

-- Backfill legacy rows: signed amount, type, source, purpose, operation number
UPDATE "bank_transactions"
SET
  "amount" = CASE
    WHEN "kind" IN ('payout', 'fee', 'transfer') THEN -ABS("amount")
    ELSE ABS("amount")
  END,
  "type" = CASE "kind"
    WHEN 'topup' THEN 'topup'
    WHEN 'payout' THEN 'withdrawal'
    WHEN 'transfer' THEN 'withdrawal'
    WHEN 'fee' THEN 'commission'
    ELSE 'other'
  END,
  "purpose" = COALESCE(NULLIF("purpose", ''), "title"),
  "source" = 'legacy',
  "source_id" = "id",
  "operation_number" = 'NS-LEGACY-' || substr("id", 1, 8),
  "status" = 'executed'
WHERE "type" IS NULL OR "source" IS NULL OR "operation_number" IS NULL;

ALTER TABLE "bank_transactions" ALTER COLUMN "operation_number" SET NOT NULL;
ALTER TABLE "bank_transactions" ALTER COLUMN "type" SET NOT NULL;
ALTER TABLE "bank_transactions" ALTER COLUMN "source" SET NOT NULL;
ALTER TABLE "bank_transactions" ALTER COLUMN "source_id" SET NOT NULL;

CREATE UNIQUE INDEX "bank_transactions_account_id_source_source_id_key" ON "bank_transactions"("account_id", "source", "source_id");
CREATE UNIQUE INDEX "bank_transactions_account_id_operation_number_key" ON "bank_transactions"("account_id", "operation_number");
CREATE INDEX "bank_transactions_account_id_type_status_idx" ON "bank_transactions"("account_id", "type", "status");

-- CreateTable: bank_settlement_accounts
CREATE TABLE "bank_settlement_accounts" (
    "id" TEXT NOT NULL,
    "bank_account_id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "company_name" TEXT NOT NULL,
    "bank_name" TEXT NOT NULL,
    "bik" TEXT NOT NULL,
    "account_number" TEXT NOT NULL,
    "correspondent_account" TEXT,
    "inn" TEXT,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bank_settlement_accounts_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "bank_settlement_accounts_bank_account_id_idx" ON "bank_settlement_accounts"("bank_account_id");

ALTER TABLE "bank_settlement_accounts"
  ADD CONSTRAINT "bank_settlement_accounts_bank_account_id_fkey"
  FOREIGN KEY ("bank_account_id") REFERENCES "bank_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable: platform_action_logs
CREATE TABLE "platform_action_logs" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "user_id" TEXT,
    "action" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT,
    "summary" TEXT NOT NULL,
    "payload" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "platform_action_logs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "platform_action_logs_company_id_created_at_idx" ON "platform_action_logs"("company_id", "created_at");

ALTER TABLE "platform_action_logs"
  ADD CONSTRAINT "platform_action_logs_company_id_fkey"
  FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "platform_action_logs"
  ADD CONSTRAINT "platform_action_logs_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
