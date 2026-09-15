CREATE TYPE "JoinRequestStatus" AS ENUM ('pending', 'approved', 'rejected');

CREATE TABLE "company_join_requests" (
  "id" TEXT NOT NULL,
  "company_id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "status" "JoinRequestStatus" NOT NULL DEFAULT 'pending',
  "rejection_reason" TEXT,
  "reviewed_at" TIMESTAMP(3),
  "reviewed_by_user_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "company_join_requests_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "company_join_requests_company_id_fkey"
    FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "company_join_requests_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "company_join_requests_reviewed_by_user_id_fkey"
    FOREIGN KEY ("reviewed_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "company_join_requests_user_id_key" ON "company_join_requests"("user_id");
CREATE INDEX "company_join_requests_company_id_status_idx"
  ON "company_join_requests"("company_id", "status");
