-- Акт осмотра / повреждения контейнера — тип документа из списка заказчика
-- для модалки «Добавить документы по заявке».
ALTER TYPE "DocumentType" ADD VALUE IF NOT EXISTS 'container_inspection_act';
