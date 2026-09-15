-- Document categories from TZ module 3
ALTER TYPE "DocumentType" ADD VALUE IF NOT EXISTS 'ttn';
ALTER TYPE "DocumentType" ADD VALUE IF NOT EXISTS 'cmr';
ALTER TYPE "DocumentType" ADD VALUE IF NOT EXISTS 'empty_pickup_doc';
ALTER TYPE "DocumentType" ADD VALUE IF NOT EXISTS 'empty_return_doc';
ALTER TYPE "DocumentType" ADD VALUE IF NOT EXISTS 'vgm';

ALTER TYPE "VerificationStatus" ADD VALUE IF NOT EXISTS 'replacement_required';

ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "can_manage_finance" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "linked_platform_order_id" TEXT;

ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "title" TEXT;
ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "document_date" DATE;
ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "document_number" TEXT;
ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "copy_kind" TEXT;
ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "shared_with_rusinvest" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "previous_file_path" TEXT;
ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "previous_file_name" TEXT;

CREATE TABLE IF NOT EXISTS "document_actions" (
  "id" TEXT NOT NULL,
  "document_id" TEXT NOT NULL,
  "actor_id" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "comment" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "document_actions_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "document_actions_document_id_created_at_idx" ON "document_actions"("document_id", "created_at");

ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "file_path" TEXT;
ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "file_name" TEXT;
ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "file_size" INTEGER;
ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "mime_type" TEXT;
ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "updated_at" TIMESTAMP(3);
ALTER TABLE "payments" ADD COLUMN IF NOT EXISTS "updated_by_user_id" TEXT;

CREATE TABLE IF NOT EXISTS "payment_changes" (
  "id" TEXT NOT NULL,
  "trip_id" TEXT NOT NULL,
  "payment_id" TEXT,
  "actor_id" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "payload" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "payment_changes_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "payment_changes_trip_id_created_at_idx" ON "payment_changes"("trip_id", "created_at");

DO $$ BEGIN
  ALTER TABLE "document_actions" ADD CONSTRAINT "document_actions_document_id_fkey"
    FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "document_actions" ADD CONSTRAINT "document_actions_actor_id_fkey"
    FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "payment_changes" ADD CONSTRAINT "payment_changes_payment_id_fkey"
    FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "payment_changes" ADD CONSTRAINT "payment_changes_actor_id_fkey"
    FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "orders" ADD CONSTRAINT "orders_linked_platform_order_id_fkey"
    FOREIGN KEY ("linked_platform_order_id") REFERENCES "orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
