-- Сводка по водителям: веса рейтинга и установленная ответственность по ДТП

CREATE TABLE IF NOT EXISTS "driver_analytics_settings" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "safety_weight" DOUBLE PRECISION NOT NULL DEFAULT 0.4,
    "economy_weight" DOUBLE PRECISION NOT NULL DEFAULT 0.25,
    "discipline_weight" DOUBLE PRECISION NOT NULL DEFAULT 0.2,
    "fulfillment_weight" DOUBLE PRECISION NOT NULL DEFAULT 0.15,
    "speed_limit_kmh" DOUBLE PRECISION NOT NULL DEFAULT 90,

    CONSTRAINT "driver_analytics_settings_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "driver_analytics_settings_company_id_key" ON "driver_analytics_settings"("company_id");

ALTER TABLE "driver_analytics_settings"
  DROP CONSTRAINT IF EXISTS "driver_analytics_settings_company_id_fkey";
ALTER TABLE "driver_analytics_settings"
  ADD CONSTRAINT "driver_analytics_settings_company_id_fkey"
  FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "accidents" ADD COLUMN IF NOT EXISTS "fault_party" TEXT;
