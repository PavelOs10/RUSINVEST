-- Support tickets: messages + file attachments for callback requests
ALTER TABLE "callback_requests" ADD COLUMN IF NOT EXISTS "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- Backfill updated_at from created_at for existing rows
UPDATE "callback_requests" SET "updated_at" = "created_at" WHERE "updated_at" IS NULL OR "updated_at" < "created_at";

CREATE TABLE IF NOT EXISTS "callback_messages" (
    "id" TEXT NOT NULL,
    "request_id" TEXT NOT NULL,
    "author_user_id" TEXT,
    "author_role" TEXT NOT NULL,
    "author_name" TEXT,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "callback_messages_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "callback_attachments" (
    "id" TEXT NOT NULL,
    "request_id" TEXT NOT NULL,
    "message_id" TEXT,
    "file_name" TEXT NOT NULL,
    "file_path" TEXT NOT NULL,
    "file_size" INTEGER NOT NULL,
    "mime_type" TEXT NOT NULL,
    "uploaded_by_user_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "callback_attachments_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "callback_messages_request_id_created_at_idx" ON "callback_messages"("request_id", "created_at");
CREATE INDEX IF NOT EXISTS "callback_attachments_request_id_idx" ON "callback_attachments"("request_id");

DO $$ BEGIN
  ALTER TABLE "callback_requests" ADD CONSTRAINT "callback_requests_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "callback_requests" ADD CONSTRAINT "callback_requests_company_id_fkey"
    FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "callback_messages" ADD CONSTRAINT "callback_messages_request_id_fkey"
    FOREIGN KEY ("request_id") REFERENCES "callback_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "callback_messages" ADD CONSTRAINT "callback_messages_author_user_id_fkey"
    FOREIGN KEY ("author_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "callback_attachments" ADD CONSTRAINT "callback_attachments_request_id_fkey"
    FOREIGN KEY ("request_id") REFERENCES "callback_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "callback_attachments" ADD CONSTRAINT "callback_attachments_message_id_fkey"
    FOREIGN KEY ("message_id") REFERENCES "callback_messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "callback_attachments" ADD CONSTRAINT "callback_attachments_uploaded_by_user_id_fkey"
    FOREIGN KEY ("uploaded_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
