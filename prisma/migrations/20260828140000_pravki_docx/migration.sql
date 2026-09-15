-- Правки.docx: участники ЭТрН, soft-delete документов, поставщики, тарифы маршрута.

ALTER TABLE "orders" ADD COLUMN "transport_participants" JSONB;

ALTER TABLE "documents" ADD COLUMN "marked_for_deletion" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "documents" ADD COLUMN "deletion_requested_by_id" TEXT;
ALTER TABLE "documents" ADD COLUMN "deletion_requested_at" TIMESTAMP(3);
ALTER TABLE "documents" ADD CONSTRAINT "documents_deletion_requested_by_id_fkey" FOREIGN KEY ("deletion_requested_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "invoices" ADD COLUMN "custom_title" TEXT;
ALTER TABLE "invoices" ADD COLUMN "container_number" TEXT;
ALTER TABLE "invoices" ADD COLUMN "marked_for_deletion" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "leasing_partners" ADD COLUMN "brand" TEXT;
ALTER TABLE "leasing_partners" ADD COLUMN "legal_name" TEXT;
ALTER TABLE "leasing_partners" ADD COLUMN "inn" TEXT;
ALTER TABLE "leasing_partners" ADD COLUMN "logo_url" TEXT;
ALTER TABLE "leasing_partners" ADD COLUMN "supports_trucks" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "leasing_partners" ADD COLUMN "supports_trailers" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "leasing_partners" ADD COLUMN "supports_new" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "leasing_partners" ADD COLUMN "supports_used" BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE "trip_money_suppliers" (
    "id" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "inn" TEXT,
    "payment_purpose_template" TEXT,
    "is_rusinvest_partner" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "trip_money_suppliers_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "trip_money_suppliers_category_is_active_idx" ON "trip_money_suppliers"("category", "is_active");

CREATE TABLE "route_calculations" (
    "id" TEXT NOT NULL,
    "order_id" TEXT,
    "trip_id" TEXT,
    "status" TEXT NOT NULL DEFAULT 'READY',
    "selected_route" TEXT NOT NULL DEFAULT 'FAST',
    "avoid_tolls" BOOLEAN NOT NULL DEFAULT false,
    "request_hash" TEXT,
    "snapshot" JSONB NOT NULL,
    "data_versions" JSONB,
    "created_by_user_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "route_calculations_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "route_calculations_order_id_created_at_idx" ON "route_calculations"("order_id", "created_at");
CREATE INDEX "route_calculations_trip_id_created_at_idx" ON "route_calculations"("trip_id", "created_at");
CREATE INDEX "route_calculations_request_hash_idx" ON "route_calculations"("request_hash");

ALTER TABLE "route_calculations" ADD CONSTRAINT "route_calculations_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "route_calculations" ADD CONSTRAINT "route_calculations_trip_id_fkey" FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "platon_tariffs" (
    "id" TEXT NOT NULL,
    "rate_per_km" DECIMAL(8,4) NOT NULL,
    "valid_from" DATE NOT NULL,
    "valid_to" DATE,
    "source_url" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PUBLISHED',
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "platon_tariffs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "platon_tariffs_status_valid_from_idx" ON "platon_tariffs"("status", "valid_from");

CREATE TABLE "toll_rates" (
    "id" TEXT NOT NULL,
    "operator_code" TEXT NOT NULL,
    "road_ref" TEXT NOT NULL,
    "road_name" TEXT,
    "scheme" TEXT NOT NULL DEFAULT 'CLOSED_ENTRY_EXIT',
    "direction" TEXT,
    "entry_code" TEXT NOT NULL,
    "exit_code" TEXT NOT NULL,
    "vehicle_category" TEXT NOT NULL,
    "day_type" TEXT NOT NULL DEFAULT 'ANY',
    "payment_method" TEXT NOT NULL DEFAULT 'BASE',
    "price_rub" DECIMAL(12,2) NOT NULL,
    "valid_from" DATE NOT NULL,
    "valid_to" DATE,
    "source_url" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PUBLISHED',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "toll_rates_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "toll_rates_road_ref_vehicle_category_status_idx" ON "toll_rates"("road_ref", "vehicle_category", "status");

INSERT INTO "platon_tariffs" ("id", "rate_per_km", "valid_from", "valid_to", "source_url", "status", "note")
VALUES (
  'platon-2026-03',
  5.1900,
  '2026-03-01',
  '2027-01-31',
  'https://platon.ru',
  'PUBLISHED',
  'Официальный тариф Платона на 01.03.2026–31.01.2027'
);

INSERT INTO "trip_money_suppliers" ("id", "category", "name", "inn", "payment_purpose_template", "is_rusinvest_partner", "sort_order")
VALUES
  ('sup-gsm-ppr', 'gsm', 'ППР — партнёр РУСИНВЕСТ', '7707083893', 'Оплата топлива по топливной карте, рейс {orderNumber}', true, 10),
  ('sup-gsm-rn', 'gsm', 'Роснефть — партнёр РУСИНВЕСТ', '7706107510', 'Оплата ДТ, рейс {orderNumber}', true, 20),
  ('sup-gsm-other', 'gsm', 'Другой поставщик', NULL, 'Оплата ГСМ, рейс {orderNumber}', false, 90),
  ('sup-platon', 'platon', 'Платон', '7709863680', 'Оплата проезда по системе Платон, рейс {orderNumber}', true, 10),
  ('sup-platon-other', 'platon', 'Другой поставщик', NULL, 'Оплата Платон, рейс {orderNumber}', false, 90),
  ('sup-avtodor', 'avtodor', 'Автодор', '7717155430', 'Оплата проезда по платным дорогам Автодора, рейс {orderNumber}', true, 10),
  ('sup-avtodor-other', 'avtodor', 'Другой поставщик', NULL, 'Оплата платных дорог, рейс {orderNumber}', false, 90),
  ('sup-repair-other', 'repair', 'Другой поставщик', NULL, 'Оплата ремонта, рейс {orderNumber}', false, 90),
  ('sup-parts-other', 'spare_parts', 'Другой поставщик', NULL, 'Оплата запчастей, рейс {orderNumber}', false, 90),
  ('sup-tires-other', 'tires', 'Другой поставщик', NULL, 'Оплата шин, рейс {orderNumber}', false, 90),
  ('sup-to-other', 'maintenance', 'Другой поставщик', NULL, 'Оплата ТО, рейс {orderNumber}', false, 90),
  ('sup-other', 'other', 'Другой поставщик', NULL, 'Оплата согласованных расходов, рейс {orderNumber}', false, 90);

INSERT INTO "leasing_partners" ("id", "name", "slug", "brand", "legal_name", "is_active", "supports_trucks", "supports_trailers", "supports_new", "supports_used", "updated_at")
VALUES
  ('lp-gpb', 'Газпромбанк Лизинг', 'gazprombank-leasing', 'Газпромбанк Лизинг', 'ООО «Газпромбанк Лизинг»', true, true, true, true, true, NOW()),
  ('lp-alfa', 'Альфа-Лизинг', 'alfa-leasing', 'Альфа-Лизинг', 'ООО «Альфамобиль»', true, true, true, true, true, NOW()),
  ('lp-europlan', 'Европлан', 'europlan', 'Европлан', 'ПАО «ЛК «Европлан»', true, true, true, true, true, NOW()),
  ('lp-sber', 'СберЛизинг', 'sberleasing', 'СберЛизинг', 'АО «Сбербанк Лизинг»', true, true, true, true, true, NOW()),
  ('lp-sovcom', 'Совкомбанк Лизинг', 'sovcombank-leasing', 'Совкомбанк Лизинг', 'ООО «Совкомбанк Лизинг»', true, true, true, true, true, NOW()),
  ('lp-vtb', 'ВТБ Лизинг', 'vtb-leasing', 'ВТБ Лизинг', 'АО «ВТБ Лизинг»', true, true, true, true, true, NOW()),
  ('lp-balt', 'Балтийский лизинг', 'baltlease', 'Балтийский лизинг', 'ООО «Балтийский лизинг»', true, true, true, true, true, NOW()),
  ('lp-control', 'КОНТРОЛ Лизинг', 'control-leasing', 'КОНТРОЛ Лизинг', 'ООО «КОНТРОЛ Лизинг»', true, true, true, true, true, NOW()),
  ('lp-vostok', 'Восток-Лизинг', 'vostok-leasing', 'Восток-Лизинг', 'ООО «Восток-Лизинг»', true, true, true, true, true, NOW()),
  ('lp-kamaz', 'КАМАЗ-ЛИЗИНГ', 'kamaz-leasing', 'КАМАЗ-ЛИЗИНГ', 'ООО «КАМАЗ-ЛИЗИНГ»', true, true, true, true, false, NOW()),
  ('lp-inter', 'Интерлизинг', 'interleasing', 'Интерлизинг', 'АО «ЛК «Интерлизинг»', true, true, true, true, true, NOW()),
  ('lp-reso', 'РЕСО-Лизинг', 'reso-leasing', 'РЕСО-Лизинг', 'ООО «РЕСО-Лизинг»', true, true, true, true, true, NOW())
ON CONFLICT ("slug") DO UPDATE SET
  "brand" = EXCLUDED."brand",
  "legal_name" = EXCLUDED."legal_name",
  "name" = EXCLUDED."name",
  "is_active" = true,
  "updated_at" = NOW();
