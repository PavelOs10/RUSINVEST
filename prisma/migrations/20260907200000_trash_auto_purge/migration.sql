-- Срок хранения корзины: фиксируем дату пометки у счетов, как у заявок и документов.

ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "deletion_requested_at" TIMESTAMP(3);
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "deletion_requested_by_id" TEXT;

UPDATE "invoices" AS i
SET
  "deletion_requested_at" = l.created_at,
  "deletion_requested_by_id" = COALESCE(i."deletion_requested_by_id", l.user_id)
FROM (
  SELECT DISTINCT ON (entity_id)
    entity_id,
    created_at,
    user_id
  FROM "platform_action_logs"
  WHERE action IN ('trash_mark', 'marked_for_deletion', 'mark_for_deletion')
    AND entity_type = 'invoice'
    AND entity_id IS NOT NULL
  ORDER BY entity_id, created_at DESC
) AS l
WHERE i.id = l.entity_id
  AND i.marked_for_deletion = true
  AND i.deletion_requested_at IS NULL;
