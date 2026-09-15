-- ТЗ 23: комплект документов по рейсам, версии, оригиналы, сроки, OCR-задел

ALTER TYPE "DocumentType" ADD VALUE IF NOT EXISTS 'bill_of_lading';

ALTER TABLE "companies"
  ADD COLUMN IF NOT EXISTS "trip_document_deadline_hours" INTEGER NOT NULL DEFAULT 72,
  ADD COLUMN IF NOT EXISTS "block_payment_until_docs_confirmed" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "orders"
  ADD COLUMN IF NOT EXISTS "optional_document_types" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

ALTER TABLE "documents"
  ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "original_status" TEXT,
  ADD COLUMN IF NOT EXISTS "courier_service" TEXT,
  ADD COLUMN IF NOT EXISTS "tracking_number" TEXT,
  ADD COLUMN IF NOT EXISTS "original_sent_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "original_received_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "ocr_payload" JSONB;

CREATE TABLE IF NOT EXISTS "document_versions" (
  "id" TEXT NOT NULL,
  "document_id" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "file_name" TEXT NOT NULL,
  "file_path" TEXT NOT NULL,
  "file_size" INTEGER NOT NULL,
  "mime_type" TEXT NOT NULL,
  "verification_status" TEXT NOT NULL,
  "review_comment" TEXT,
  "uploaded_by_user_id" TEXT NOT NULL,
  "uploaded_by_name" TEXT NOT NULL,
  "uploaded_at" TIMESTAMP(3) NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "document_versions_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "document_versions_document_id_version_idx" ON "document_versions"("document_id", "version");
CREATE INDEX IF NOT EXISTS "documents_trip_id_document_type_idx" ON "documents"("trip_id", "document_type");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'document_versions_document_id_fkey'
  ) THEN
    ALTER TABLE "document_versions"
      ADD CONSTRAINT "document_versions_document_id_fkey"
      FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
