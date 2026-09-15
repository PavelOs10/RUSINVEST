-- Правки 4: недостающие поля ТЗ (оригинал документа, статус счёта vs ЭДО, осмотр страховой)

ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "original_required" BOOLEAN;

ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "workflow_status" TEXT NOT NULL DEFAULT 'draft';

UPDATE "invoices"
SET "workflow_status" = CASE "edo_status"
  WHEN 'signed' THEN 'accepted'
  WHEN 'rejected' THEN 'needs_correction'
  WHEN 'delivered' THEN 'under_review'
  WHEN 'sent' THEN 'sent'
  WHEN 'send_error' THEN 'sent'
  ELSE CASE WHEN "document_kind" IS NOT NULL THEN 'formed' ELSE 'draft' END
END
WHERE "workflow_status" = 'draft';

ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "insurer_inspection_at" TIMESTAMP(3);
