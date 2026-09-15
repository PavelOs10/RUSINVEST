-- Own-order route notes + outgoing documents / payments metadata

ALTER TABLE "order_route_points" ADD COLUMN IF NOT EXISTS "notes" TEXT;

ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "document_kind" TEXT NOT NULL DEFAULT 'invoice';
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "edo_status" TEXT NOT NULL DEFAULT 'draft';
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "comment" TEXT;
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "counterparty_name" TEXT;

ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "payer_name" TEXT;
ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "document_number" TEXT;
ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "comment" TEXT;

ALTER TABLE "finance_records" ADD COLUMN IF NOT EXISTS "auto_export_1c" BOOLEAN NOT NULL DEFAULT false;
