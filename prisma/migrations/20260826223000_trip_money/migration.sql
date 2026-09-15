-- CreateTable
CREATE TABLE "trip_money_settings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "reserve_statuses" TEXT[] DEFAULT ARRAY['pending_review', 'needs_data', 'to_pay']::TEXT[],
    "max_limit_percent_of_rate" DECIMAL(6,2),
    "allow_over_limit_approval" BOOLEAN NOT NULL DEFAULT false,
    "payer_legal_name" TEXT,
    "payer_inn" TEXT,
    "eligible_trip_statuses" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "updated_at" TIMESTAMP(3) NOT NULL,
    "updated_by_user_id" TEXT,

    CONSTRAINT "trip_money_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trip_money_limits" (
    "id" TEXT NOT NULL,
    "trip_id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "approved_amount" DECIMAL(14,2) NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "unavailable_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "created_by_user_id" TEXT,

    CONSTRAINT "trip_money_limits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trip_money_requests" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "trip_id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "vehicle_id" TEXT,
    "category" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "supplier_name" TEXT NOT NULL,
    "supplier_inn" TEXT,
    "payment_purpose" TEXT NOT NULL,
    "comment" TEXT,
    "related_works" TEXT,
    "basis_file_path" TEXT,
    "basis_file_name" TEXT,
    "basis_file_size" INTEGER,
    "basis_mime_type" TEXT,
    "basis_url" TEXT,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "rejection_reason" TEXT,
    "needs_data_comment" TEXT,
    "over_limit_requested" BOOLEAN NOT NULL DEFAULT false,
    "created_by_user_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "submitted_at" TIMESTAMP(3),
    "reviewed_by_user_id" TEXT,
    "reviewed_at" TIMESTAMP(3),
    "cancelled_at" TIMESTAMP(3),

    CONSTRAINT "trip_money_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trip_money_payments" (
    "id" TEXT NOT NULL,
    "request_id" TEXT NOT NULL,
    "trip_id" TEXT NOT NULL,
    "vehicle_id" TEXT,
    "company_id" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "recipient_name" TEXT NOT NULL,
    "recipient_inn" TEXT,
    "purpose" TEXT NOT NULL,
    "paid_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT NOT NULL DEFAULT 'paid',
    "payment_source" TEXT NOT NULL DEFAULT 'bank_transfer',
    "payment_doc_path" TEXT,
    "payment_doc_name" TEXT,
    "payment_doc_size" INTEGER,
    "payment_doc_mime" TEXT,
    "payment_doc_number" TEXT,
    "payer_legal_name" TEXT,
    "payer_inn" TEXT,
    "confirmed_by_user_id" TEXT NOT NULL,
    "external_id" TEXT,
    "external_sync_status" TEXT,
    "settlement_payment_id" TEXT,
    "refunded_at" TIMESTAMP(3),
    "refund_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "trip_money_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trip_money_audits" (
    "id" TEXT NOT NULL,
    "trip_id" TEXT,
    "request_id" TEXT,
    "payment_id" TEXT,
    "actor_id" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "payload" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "trip_money_audits_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "trip_money_limits_trip_id_key" ON "trip_money_limits"("trip_id");

-- CreateIndex
CREATE INDEX "trip_money_limits_company_id_idx" ON "trip_money_limits"("company_id");

-- CreateIndex
CREATE UNIQUE INDEX "trip_money_requests_number_key" ON "trip_money_requests"("number");

-- CreateIndex
CREATE INDEX "trip_money_requests_trip_id_status_idx" ON "trip_money_requests"("trip_id", "status");

-- CreateIndex
CREATE INDEX "trip_money_requests_company_id_created_at_idx" ON "trip_money_requests"("company_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "trip_money_payments_request_id_key" ON "trip_money_payments"("request_id");

-- CreateIndex
CREATE UNIQUE INDEX "trip_money_payments_settlement_payment_id_key" ON "trip_money_payments"("settlement_payment_id");

-- CreateIndex
CREATE INDEX "trip_money_payments_trip_id_status_idx" ON "trip_money_payments"("trip_id", "status");

-- CreateIndex
CREATE INDEX "trip_money_payments_vehicle_id_status_idx" ON "trip_money_payments"("vehicle_id", "status");

-- CreateIndex
CREATE INDEX "trip_money_payments_company_id_paid_at_idx" ON "trip_money_payments"("company_id", "paid_at");

-- CreateIndex
CREATE INDEX "trip_money_audits_trip_id_created_at_idx" ON "trip_money_audits"("trip_id", "created_at");

-- CreateIndex
CREATE INDEX "trip_money_audits_request_id_created_at_idx" ON "trip_money_audits"("request_id", "created_at");

-- AddForeignKey
ALTER TABLE "trip_money_settings" ADD CONSTRAINT "trip_money_settings_updated_by_user_id_fkey" FOREIGN KEY ("updated_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trip_money_limits" ADD CONSTRAINT "trip_money_limits_trip_id_fkey" FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trip_money_limits" ADD CONSTRAINT "trip_money_limits_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trip_money_limits" ADD CONSTRAINT "trip_money_limits_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trip_money_requests" ADD CONSTRAINT "trip_money_requests_trip_id_fkey" FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trip_money_requests" ADD CONSTRAINT "trip_money_requests_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trip_money_requests" ADD CONSTRAINT "trip_money_requests_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trip_money_requests" ADD CONSTRAINT "trip_money_requests_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trip_money_requests" ADD CONSTRAINT "trip_money_requests_reviewed_by_user_id_fkey" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trip_money_payments" ADD CONSTRAINT "trip_money_payments_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "trip_money_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trip_money_payments" ADD CONSTRAINT "trip_money_payments_trip_id_fkey" FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trip_money_payments" ADD CONSTRAINT "trip_money_payments_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trip_money_payments" ADD CONSTRAINT "trip_money_payments_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trip_money_payments" ADD CONSTRAINT "trip_money_payments_confirmed_by_user_id_fkey" FOREIGN KEY ("confirmed_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trip_money_payments" ADD CONSTRAINT "trip_money_payments_settlement_payment_id_fkey" FOREIGN KEY ("settlement_payment_id") REFERENCES "payments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trip_money_audits" ADD CONSTRAINT "trip_money_audits_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
