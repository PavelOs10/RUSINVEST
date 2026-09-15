-- Trip: новый статус "ждёт документы" перед оплатой (п.2 ТЗ) — рейс не может
-- стать "completed" (и уйти в оплату), пока закрывающие документы не загружены.
ALTER TYPE "TripStatus" ADD VALUE 'awaiting_documents' BEFORE 'completed';

-- PaymentStatus: переименовываем "pending" -> "unpaid" (яснее по смыслу) и
-- добавляем "overdue" (просрочен) — используется для истории платежей (п.3 ТЗ).
ALTER TYPE "PaymentStatus" RENAME VALUE 'pending' TO 'unpaid';
ALTER TYPE "PaymentStatus" ADD VALUE 'overdue';

-- Payments: история платежей по рейсу. Суммы хранятся в копейках (amount_kopecks),
-- в отличие от остальных денежных полей проекта (Decimal в рублях) — см. комментарий
-- у модели FinanceRecord в schema.prisma.
CREATE TABLE "payments" (
  "id" TEXT NOT NULL,
  "finance_record_id" TEXT NOT NULL,
  "trip_id" TEXT NOT NULL,
  "amount_kopecks" INTEGER NOT NULL,
  "method" TEXT NOT NULL DEFAULT 'bank_transfer',
  "paid_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_by_user_id" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "payments" ADD CONSTRAINT "payments_finance_record_id_fkey" FOREIGN KEY ("finance_record_id") REFERENCES "finance_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "payments" ADD CONSTRAINT "payments_trip_id_fkey" FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "payments" ADD CONSTRAINT "payments_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
