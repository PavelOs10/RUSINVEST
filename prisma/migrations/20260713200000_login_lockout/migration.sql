-- Временная блокировка входа после серии неудачных попыток пароля (P0: анти-брутфорс).
-- failed_login_count сбрасывается при успешном входе; login_locked_until выставляется
-- на текущее время + 15 минут после 5-й неудачной попытки подряд.
ALTER TABLE "users" ADD COLUMN "failed_login_count" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "users" ADD COLUMN "login_locked_until" TIMESTAMP(3);
