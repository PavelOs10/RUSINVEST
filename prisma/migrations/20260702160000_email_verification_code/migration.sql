-- Подтверждение email через 6-значный код, отправляемый реальным письмом (Yandex SMTP).
-- Поле email_verification_token теперь хранит 6-значный код, а не длинный токен-ссылку.
ALTER TABLE "users" ADD COLUMN "email_verification_expires_at" TIMESTAMP(3);
ALTER TABLE "users" ADD COLUMN "email_verification_attempts" INTEGER NOT NULL DEFAULT 0;
