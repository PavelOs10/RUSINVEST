-- CreateEnum
CREATE TYPE "CompanyStaffRole" AS ENUM ('director', 'dispatcher', 'driver', 'administrator');

-- AlterTable
ALTER TABLE "companies"
  ADD COLUMN "tax_regime" TEXT,
  ADD COLUMN "bank_name" TEXT,
  ADD COLUMN "bank_bik" TEXT,
  ADD COLUMN "settlement_account" TEXT,
  ADD COLUMN "correspondent_account" TEXT;

-- AlterTable
ALTER TABLE "users" ADD COLUMN "staff_role" "CompanyStaffRole";

-- CreateTable
CREATE TABLE "company_api_keys" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "key_prefix" TEXT NOT NULL,
    "key_hash" TEXT NOT NULL,
    "scopes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "last_used_at" TIMESTAMP(3),
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by_id" TEXT,

    CONSTRAINT "company_api_keys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "company_integrations" (
    "id" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'available',
    "config" JSONB,
    "connected_at" TIMESTAMP(3),
    "last_sync_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "company_integrations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "company_api_keys_key_hash_key" ON "company_api_keys"("key_hash");

-- CreateIndex
CREATE INDEX "company_api_keys_company_id_created_at_idx" ON "company_api_keys"("company_id", "created_at");

-- CreateIndex
CREATE INDEX "company_integrations_company_id_idx" ON "company_integrations"("company_id");

-- CreateIndex
CREATE UNIQUE INDEX "company_integrations_company_id_provider_key" ON "company_integrations"("company_id", "provider");

-- AddForeignKey
ALTER TABLE "company_api_keys" ADD CONSTRAINT "company_api_keys_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "company_integrations" ADD CONSTRAINT "company_integrations_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
