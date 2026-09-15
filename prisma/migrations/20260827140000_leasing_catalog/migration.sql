-- CreateTable
CREATE TABLE "leasing_partners" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "api_key_hash" TEXT,
    "auto_publish" BOOLEAN NOT NULL DEFAULT false,
    "stale_after_hours" INTEGER NOT NULL DEFAULT 72,
    "auto_hide_stale" BOOLEAN NOT NULL DEFAULT true,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "leasing_partners_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "leasing_partners_slug_key" ON "leasing_partners"("slug");

ALTER TABLE "leasing_offers"
    ADD COLUMN "sku" TEXT,
    ADD COLUMN "vehicle_subtype" TEXT,
    ADD COLUMN "year" INTEGER,
    ADD COLUMN "condition" TEXT,
    ADD COLUMN "specs_json" JSONB,
    ADD COLUMN "photos" JSONB,
    ADD COLUMN "vat_included" BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN "advance_from_pct" DECIMAL(5,2),
    ADD COLUMN "term_min_months" INTEGER,
    ADD COLUMN "term_max_months" INTEGER,
    ADD COLUMN "availability_status" TEXT,
    ADD COLUMN "quantity" INTEGER,
    ADD COLUMN "source_type" TEXT NOT NULL DEFAULT 'manual',
    ADD COLUMN "partner_id" TEXT,
    ADD COLUMN "external_id" TEXT,
    ADD COLUMN "last_synced_at" TIMESTAMP(3),
    ADD COLUMN "sync_status" TEXT,
    ADD COLUMN "needs_review" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "publish_status" TEXT NOT NULL DEFAULT 'published',
    ADD COLUMN "calc_rate_annual_pct" DECIMAL(6,3),
    ADD COLUMN "residual_value_pct" DECIMAL(5,2),
    ADD COLUMN "warranty_notes" TEXT,
    ADD COLUMN "partner_offers_available" BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

UPDATE "leasing_offers"
SET
    "publish_status" = CASE WHEN "is_active" THEN 'published' ELSE 'paused' END,
    "availability_status" = CASE WHEN "is_active" THEN 'in_stock' ELSE 'unavailable' END,
    "source_type" = 'manual',
    "updated_at" = COALESCE("created_at", CURRENT_TIMESTAMP);

CREATE UNIQUE INDEX "leasing_offers_partner_id_external_id_key" ON "leasing_offers"("partner_id", "external_id");
CREATE INDEX "leasing_offers_publish_status_is_active_vehicle_kind_idx" ON "leasing_offers"("publish_status", "is_active", "vehicle_kind");
CREATE INDEX "leasing_offers_region_idx" ON "leasing_offers"("region");
CREATE INDEX "leasing_offers_monthly_payment_idx" ON "leasing_offers"("monthly_payment");

ALTER TABLE "leasing_offers"
    ADD CONSTRAINT "leasing_offers_partner_id_fkey"
    FOREIGN KEY ("partner_id") REFERENCES "leasing_partners"("id") ON DELETE SET NULL ON UPDATE CASCADE;
