-- P4 ТЗ v2.0: администратор — доступ компании, сессии/2FA, prospects, поддержка, журнал обмена.

ALTER TABLE "companies"
  ADD COLUMN "profile_fill_allowed" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "data_request_note" TEXT,
  ADD COLUMN "data_requested_at" TIMESTAMP(3);

ALTER TABLE "users"
  ADD COLUMN "totp_secret" TEXT,
  ADD COLUMN "totp_enabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "totp_enabled_at" TIMESTAMP(3);

ALTER TABLE "callback_requests"
  ADD COLUMN "category" TEXT,
  ADD COLUMN "priority" TEXT NOT NULL DEFAULT 'normal',
  ADD COLUMN "assigned_to_user_id" TEXT,
  ADD COLUMN "related_entity_type" TEXT,
  ADD COLUMN "related_entity_id" TEXT,
  ADD COLUMN "close_result" TEXT,
  ADD COLUMN "closed_at" TIMESTAMP(3);

CREATE INDEX "callback_requests_status_priority_idx" ON "callback_requests"("status", "priority");

ALTER TABLE "callback_requests"
  ADD CONSTRAINT "callback_requests_assigned_to_user_id_fkey"
  FOREIGN KEY ("assigned_to_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "financing_applications"
  ADD COLUMN "approved_amount" DECIMAL(14,2),
  ADD COLUMN "approved_at" TIMESTAMP(3),
  ADD COLUMN "decided_by_user_id" TEXT;

ALTER TABLE "financing_applications"
  ADD CONSTRAINT "financing_applications_decided_by_user_id_fkey"
  FOREIGN KEY ("decided_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "user_sessions" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "user_agent" TEXT,
  "ip" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "last_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expires_at" TIMESTAMP(3) NOT NULL,
  "revoked_at" TIMESTAMP(3),
  "revoked_by_user_id" TEXT,

  CONSTRAINT "user_sessions_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "user_sessions_user_id_revoked_at_idx" ON "user_sessions"("user_id", "revoked_at");

ALTER TABLE "user_sessions"
  ADD CONSTRAINT "user_sessions_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "user_sessions"
  ADD CONSTRAINT "user_sessions_revoked_by_user_id_fkey"
  FOREIGN KEY ("revoked_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "prospect_customers" (
  "id" TEXT NOT NULL,
  "inn" TEXT NOT NULL,
  "company_name" TEXT NOT NULL,
  "kpp" TEXT,
  "city" TEXT,
  "funnel_stage" TEXT NOT NULL DEFAULT 'new',
  "owner_user_id" TEXT,
  "notes" TEXT,
  "linked_company_id" TEXT,
  "source" TEXT NOT NULL DEFAULT 'inn_aggregate',
  "external_order_count" INTEGER NOT NULL DEFAULT 0,
  "source_carrier_count" INTEGER NOT NULL DEFAULT 0,
  "last_signal_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "prospect_customers_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "prospect_customers_inn_key" ON "prospect_customers"("inn");
CREATE INDEX "prospect_customers_funnel_stage_last_signal_at_idx" ON "prospect_customers"("funnel_stage", "last_signal_at");

ALTER TABLE "prospect_customers"
  ADD CONSTRAINT "prospect_customers_owner_user_id_fkey"
  FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "prospect_customers"
  ADD CONSTRAINT "prospect_customers_linked_company_id_fkey"
  FOREIGN KEY ("linked_company_id") REFERENCES "companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "prospect_signals" (
  "id" TEXT NOT NULL,
  "prospect_id" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "summary" TEXT NOT NULL,
  "fact_count" INTEGER NOT NULL DEFAULT 0,
  "occurred_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "prospect_signals_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "prospect_signals_prospect_id_created_at_idx" ON "prospect_signals"("prospect_id", "created_at");

ALTER TABLE "prospect_signals"
  ADD CONSTRAINT "prospect_signals_prospect_id_fkey"
  FOREIGN KEY ("prospect_id") REFERENCES "prospect_customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "integration_exchange_logs" (
  "id" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "company_id" TEXT,
  "direction" TEXT NOT NULL DEFAULT 'outbound',
  "status" TEXT NOT NULL,
  "error_class" TEXT,
  "idempotency_key" TEXT,
  "summary" TEXT NOT NULL,
  "meta" JSONB,
  "related_ticket_id" TEXT,
  "retry_count" INTEGER NOT NULL DEFAULT 0,
  "last_retry_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "integration_exchange_logs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "integration_exchange_logs_idempotency_key_key" ON "integration_exchange_logs"("idempotency_key");
CREATE INDEX "integration_exchange_logs_provider_created_at_idx" ON "integration_exchange_logs"("provider", "created_at");
CREATE INDEX "integration_exchange_logs_status_created_at_idx" ON "integration_exchange_logs"("status", "created_at");

ALTER TABLE "integration_exchange_logs"
  ADD CONSTRAINT "integration_exchange_logs_company_id_fkey"
  FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "financing_repayments" (
  "id" TEXT NOT NULL,
  "application_id" TEXT NOT NULL,
  "company_id" TEXT,
  "amount" DECIMAL(14,2) NOT NULL,
  "occurred_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "source_type" TEXT NOT NULL,
  "source_id" TEXT,
  "trip_id" TEXT,
  "actor_user_id" TEXT NOT NULL,
  "note" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "financing_repayments_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "financing_repayments_application_id_occurred_at_idx" ON "financing_repayments"("application_id", "occurred_at");

ALTER TABLE "financing_repayments"
  ADD CONSTRAINT "financing_repayments_application_id_fkey"
  FOREIGN KEY ("application_id") REFERENCES "financing_applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "financing_repayments"
  ADD CONSTRAINT "financing_repayments_actor_user_id_fkey"
  FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "financing_repayments"
  ADD CONSTRAINT "financing_repayments_company_id_fkey"
  FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE SET NULL ON UPDATE CASCADE;
