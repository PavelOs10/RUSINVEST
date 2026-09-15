-- Восстановление пароля («Забыли пароль?»): длинный случайный токен-ссылка
-- (crypto.randomBytes), отправляемый письмом. Токен одноразовый и действителен
-- 1 час (password_reset_expires_at); после сброса пароля очищается.
ALTER TABLE "users" ADD COLUMN "password_reset_token" TEXT;
ALTER TABLE "users" ADD COLUMN "password_reset_sent_at" TIMESTAMP(3);
ALTER TABLE "users" ADD COLUMN "password_reset_expires_at" TIMESTAMP(3);

CREATE UNIQUE INDEX "users_password_reset_token_key" ON "users"("password_reset_token");
