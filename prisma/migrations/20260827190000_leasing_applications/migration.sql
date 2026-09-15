-- CreateTable
CREATE TABLE "leasing_applications" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "source_kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'in_review',
    "leasing_offer_id" TEXT,
    "vehicle_title" TEXT NOT NULL,
    "vehicle_brand" TEXT,
    "vehicle_model" TEXT,
    "vehicle_year" INTEGER,
    "vehicle_kind" TEXT,
    "vehicle_sku" TEXT,
    "vehicle_image_url" TEXT,
    "vehicle_price" DECIMAL(14,2),
    "dealer_name" TEXT,
    "dealer_offer_file_name" TEXT,
    "dealer_offer_file_path" TEXT,
    "dealer_offer_mime" TEXT,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "city" TEXT,
    "advance_pct" DECIMAL(5,2),
    "term_months" INTEGER,
    "desired_payment" DECIMAL(12,2),
    "contact_name" TEXT,
    "contact_email" TEXT,
    "contact_phone" TEXT,
    "selected_quote_id" TEXT,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "leasing_applications_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "leasing_applications_number_key" ON "leasing_applications"("number");
CREATE INDEX "leasing_applications_company_id_status_created_at_idx" ON "leasing_applications"("company_id", "status", "created_at");
CREATE INDEX "leasing_applications_leasing_offer_id_idx" ON "leasing_applications"("leasing_offer_id");

ALTER TABLE "leasing_applications"
    ADD CONSTRAINT "leasing_applications_company_id_fkey"
    FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "leasing_applications"
    ADD CONSTRAINT "leasing_applications_leasing_offer_id_fkey"
    FOREIGN KEY ("leasing_offer_id") REFERENCES "leasing_offers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "leasing_quotes" (
    "id" TEXT NOT NULL,
    "application_id" TEXT NOT NULL,
    "source_type" TEXT NOT NULL DEFAULT 'manual',
    "partner_id" TEXT,
    "partner_name" TEXT NOT NULL,
    "external_id" TEXT,
    "last_synced_at" TIMESTAMP(3),
    "advance_pct" DECIMAL(5,2) NOT NULL,
    "term_months" INTEGER NOT NULL,
    "monthly_payment" DECIMAL(12,2) NOT NULL,
    "total_payments" DECIMAL(14,2),
    "appreciation_pct" DECIMAL(6,3),
    "buyout_payment" DECIMAL(12,2),
    "insurance_annual" DECIMAL(12,2),
    "commissions" DECIMAL(12,2),
    "guarantors" TEXT,
    "approval_days" INTEGER,
    "extra_conditions" TEXT,
    "valid_until" TIMESTAMP(3),
    "is_selected" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "leasing_quotes_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "leasing_quotes_application_id_idx" ON "leasing_quotes"("application_id");
CREATE INDEX "leasing_quotes_partner_id_external_id_idx" ON "leasing_quotes"("partner_id", "external_id");

ALTER TABLE "leasing_quotes"
    ADD CONSTRAINT "leasing_quotes_application_id_fkey"
    FOREIGN KEY ("application_id") REFERENCES "leasing_applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "leasing_quotes"
    ADD CONSTRAINT "leasing_quotes_partner_id_fkey"
    FOREIGN KEY ("partner_id") REFERENCES "leasing_partners"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "leasing_app_documents" (
    "id" TEXT NOT NULL,
    "application_id" TEXT NOT NULL,
    "doc_type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'required',
    "file_name" TEXT,
    "file_path" TEXT,
    "mime_type" TEXT,
    "file_size" INTEGER,
    "origin" TEXT NOT NULL DEFAULT 'uploaded',
    "source_document_id" TEXT,
    "required_by_partner" BOOLEAN NOT NULL DEFAULT false,
    "requested_note" TEXT,
    "uploaded_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "leasing_app_documents_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "leasing_app_documents_application_id_idx" ON "leasing_app_documents"("application_id");

ALTER TABLE "leasing_app_documents"
    ADD CONSTRAINT "leasing_app_documents_application_id_fkey"
    FOREIGN KEY ("application_id") REFERENCES "leasing_applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "leasing_app_messages" (
    "id" TEXT NOT NULL,
    "application_id" TEXT NOT NULL,
    "author_role" TEXT NOT NULL,
    "author_name" TEXT NOT NULL,
    "author_user_id" TEXT,
    "body" TEXT NOT NULL,
    "file_name" TEXT,
    "file_path" TEXT,
    "mime_type" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "leasing_app_messages_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "leasing_app_messages_application_id_created_at_idx" ON "leasing_app_messages"("application_id", "created_at");

ALTER TABLE "leasing_app_messages"
    ADD CONSTRAINT "leasing_app_messages_application_id_fkey"
    FOREIGN KEY ("application_id") REFERENCES "leasing_applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "leasing_app_events" (
    "id" TEXT NOT NULL,
    "application_id" TEXT NOT NULL,
    "stage" TEXT NOT NULL,
    "occurred_at" TIMESTAMP(3) NOT NULL,
    "note" TEXT,

    CONSTRAINT "leasing_app_events_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "leasing_app_events_application_id_stage_key" ON "leasing_app_events"("application_id", "stage");
CREATE INDEX "leasing_app_events_application_id_idx" ON "leasing_app_events"("application_id");

ALTER TABLE "leasing_app_events"
    ADD CONSTRAINT "leasing_app_events_application_id_fkey"
    FOREIGN KEY ("application_id") REFERENCES "leasing_applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;
