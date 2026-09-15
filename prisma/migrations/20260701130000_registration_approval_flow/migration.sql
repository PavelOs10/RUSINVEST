-- Самостоятельная регистрация перевозчиков/заказчиков + одобрение админом + заглушка подтверждения email

-- Новые статусы компании: заявка на проверке / отклонена
ALTER TYPE "CompanyStatus" ADD VALUE 'pending_approval';
ALTER TYPE "CompanyStatus" ADD VALUE 'rejected';

-- Новый статус пользователя: ожидает одобрения администратором
ALTER TYPE "UserStatus" ADD VALUE 'pending_approval';

-- Companies: кто и когда одобрил регистрацию, источник регистрации
ALTER TABLE "companies" ADD COLUMN "self_registered" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "companies" ADD COLUMN "approved_at" TIMESTAMP(3);
ALTER TABLE "companies" ADD COLUMN "approved_by_user_id" TEXT;
ALTER TABLE "companies" ADD COLUMN "rejection_reason" TEXT;
ALTER TABLE "companies" ADD CONSTRAINT "companies_approved_by_user_id_fkey"
  FOREIGN KEY ("approved_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Users: заглушка подтверждения почты (существующие учётки считаются подтверждёнными)
ALTER TABLE "users" ADD COLUMN "email_verified" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "users" ADD COLUMN "email_verified_at" TIMESTAMP(3);
ALTER TABLE "users" ADD COLUMN "email_verification_token" TEXT;
ALTER TABLE "users" ADD COLUMN "email_verification_sent_at" TIMESTAMP(3);
CREATE UNIQUE INDEX "users_email_verification_token_key" ON "users"("email_verification_token");
