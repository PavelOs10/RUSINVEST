-- Правки 3: схема осей ТС, снимок счёта/акта, пометка топливных операций
ALTER TABLE "vehicles" ADD COLUMN IF NOT EXISTS "axle_layout" JSONB;
ALTER TABLE "invoices" ADD COLUMN IF NOT EXISTS "payload" JSONB;
ALTER TABLE "fuel_refuels" ADD COLUMN IF NOT EXISTS "marked_for_deletion" BOOLEAN NOT NULL DEFAULT false;
