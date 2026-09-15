-- P5 ТЗ v2.0: диспетчер — оперкоманда, проблемы рейса, предложение маршрута.

ALTER TYPE "EventSource" ADD VALUE IF NOT EXISTS 'manual';

CREATE TYPE "DispatcherOpsStatus" AS ENUM ('on_shift', 'available', 'busy', 'absent', 'off_shift');
CREATE TYPE "TripProblemStatus" AS ENUM ('open', 'in_progress', 'waiting', 'resolved', 'closed');
CREATE TYPE "TripProblemSeverity" AS ENUM ('low', 'medium', 'high', 'critical');
CREATE TYPE "TripProblemOrigin" AS ENUM ('manual', 'carrier', 'driver', 'auto');
CREATE TYPE "RouteChangeProposalStatus" AS ENUM ('proposed', 'approved', 'rejected', 'superseded');

ALTER TABLE "users"
  ADD COLUMN "ops_status" "DispatcherOpsStatus",
  ADD COLUMN "ops_zone" TEXT,
  ADD COLUMN "auto_assign_new_orders" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "substitute_user_id" TEXT;

ALTER TABLE "users"
  ADD CONSTRAINT "users_substitute_user_id_fkey"
  FOREIGN KEY ("substitute_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

UPDATE "users"
SET "ops_status" = 'available'
WHERE "role" IN ('dispatcher', 'admin') AND "ops_status" IS NULL;

ALTER TABLE "orders"
  ADD COLUMN "ops_owner_user_id" TEXT;

CREATE INDEX "orders_ops_owner_user_id_idx" ON "orders"("ops_owner_user_id");

ALTER TABLE "orders"
  ADD CONSTRAINT "orders_ops_owner_user_id_fkey"
  FOREIGN KEY ("ops_owner_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "trip_problems" (
  "id" TEXT NOT NULL,
  "trip_id" TEXT NOT NULL,
  "order_id" TEXT NOT NULL,
  "dedup_key" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT,
  "status" "TripProblemStatus" NOT NULL DEFAULT 'open',
  "severity" "TripProblemSeverity" NOT NULL DEFAULT 'medium',
  "origin" "TripProblemOrigin" NOT NULL DEFAULT 'manual',
  "owner_user_id" TEXT,
  "created_by_user_id" TEXT NOT NULL,
  "financial_impact_amount" DECIMAL(12,2),
  "financial_impact_note" TEXT,
  "financial_impact_confirmed" BOOLEAN NOT NULL DEFAULT false,
  "close_result" TEXT,
  "closed_at" TIMESTAMP(3),
  "closed_by_user_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "trip_problems_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "trip_problems_dedup_key_key" ON "trip_problems"("dedup_key");
CREATE INDEX "trip_problems_trip_id_status_idx" ON "trip_problems"("trip_id", "status");
CREATE INDEX "trip_problems_status_severity_created_at_idx" ON "trip_problems"("status", "severity", "created_at");
CREATE INDEX "trip_problems_owner_user_id_status_idx" ON "trip_problems"("owner_user_id", "status");

ALTER TABLE "trip_problems"
  ADD CONSTRAINT "trip_problems_trip_id_fkey"
  FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "trip_problems"
  ADD CONSTRAINT "trip_problems_order_id_fkey"
  FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "trip_problems"
  ADD CONSTRAINT "trip_problems_owner_user_id_fkey"
  FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "trip_problems"
  ADD CONSTRAINT "trip_problems_created_by_user_id_fkey"
  FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON UPDATE CASCADE;
ALTER TABLE "trip_problems"
  ADD CONSTRAINT "trip_problems_closed_by_user_id_fkey"
  FOREIGN KEY ("closed_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "trip_problem_comments" (
  "id" TEXT NOT NULL,
  "problem_id" TEXT NOT NULL,
  "author_user_id" TEXT NOT NULL,
  "author_role" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "internal" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "trip_problem_comments_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "trip_problem_comments_problem_id_created_at_idx" ON "trip_problem_comments"("problem_id", "created_at");

ALTER TABLE "trip_problem_comments"
  ADD CONSTRAINT "trip_problem_comments_problem_id_fkey"
  FOREIGN KEY ("problem_id") REFERENCES "trip_problems"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "trip_problem_comments"
  ADD CONSTRAINT "trip_problem_comments_author_user_id_fkey"
  FOREIGN KEY ("author_user_id") REFERENCES "users"("id") ON UPDATE CASCADE;

CREATE TABLE "trip_problem_files" (
  "id" TEXT NOT NULL,
  "problem_id" TEXT NOT NULL,
  "file_name" TEXT NOT NULL,
  "file_path" TEXT NOT NULL,
  "file_size" INTEGER NOT NULL,
  "mime_type" TEXT NOT NULL,
  "uploaded_by_user_id" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "trip_problem_files_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "trip_problem_files_problem_id_idx" ON "trip_problem_files"("problem_id");

ALTER TABLE "trip_problem_files"
  ADD CONSTRAINT "trip_problem_files_problem_id_fkey"
  FOREIGN KEY ("problem_id") REFERENCES "trip_problems"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "trip_problem_files"
  ADD CONSTRAINT "trip_problem_files_uploaded_by_user_id_fkey"
  FOREIGN KEY ("uploaded_by_user_id") REFERENCES "users"("id") ON UPDATE CASCADE;

CREATE TABLE "work_transfers" (
  "id" TEXT NOT NULL,
  "from_user_id" TEXT NOT NULL,
  "to_user_id" TEXT NOT NULL,
  "actor_user_id" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "order_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "trip_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "problem_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "work_transfers_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "work_transfers_from_user_id_created_at_idx" ON "work_transfers"("from_user_id", "created_at");
CREATE INDEX "work_transfers_to_user_id_created_at_idx" ON "work_transfers"("to_user_id", "created_at");

ALTER TABLE "work_transfers"
  ADD CONSTRAINT "work_transfers_from_user_id_fkey"
  FOREIGN KEY ("from_user_id") REFERENCES "users"("id") ON UPDATE CASCADE;
ALTER TABLE "work_transfers"
  ADD CONSTRAINT "work_transfers_to_user_id_fkey"
  FOREIGN KEY ("to_user_id") REFERENCES "users"("id") ON UPDATE CASCADE;
ALTER TABLE "work_transfers"
  ADD CONSTRAINT "work_transfers_actor_user_id_fkey"
  FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON UPDATE CASCADE;

CREATE TABLE "route_change_proposals" (
  "id" TEXT NOT NULL,
  "trip_id" TEXT NOT NULL,
  "order_id" TEXT NOT NULL,
  "status" "RouteChangeProposalStatus" NOT NULL DEFAULT 'proposed',
  "reason" TEXT NOT NULL,
  "proposed_points" JSONB NOT NULL,
  "current_snapshot" JSONB,
  "proposed_by_user_id" TEXT NOT NULL,
  "reviewed_by_user_id" TEXT,
  "review_comment" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reviewed_at" TIMESTAMP(3),

  CONSTRAINT "route_change_proposals_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "route_change_proposals_trip_id_status_idx" ON "route_change_proposals"("trip_id", "status");
CREATE INDEX "route_change_proposals_status_created_at_idx" ON "route_change_proposals"("status", "created_at");

ALTER TABLE "route_change_proposals"
  ADD CONSTRAINT "route_change_proposals_trip_id_fkey"
  FOREIGN KEY ("trip_id") REFERENCES "trips"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "route_change_proposals"
  ADD CONSTRAINT "route_change_proposals_order_id_fkey"
  FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "route_change_proposals"
  ADD CONSTRAINT "route_change_proposals_proposed_by_user_id_fkey"
  FOREIGN KEY ("proposed_by_user_id") REFERENCES "users"("id") ON UPDATE CASCADE;
ALTER TABLE "route_change_proposals"
  ADD CONSTRAINT "route_change_proposals_reviewed_by_user_id_fkey"
  FOREIGN KEY ("reviewed_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "trip_problems" (
  "id", "trip_id", "order_id", "dedup_key", "title", "description",
  "status", "severity", "origin", "owner_user_id", "created_by_user_id", "created_at", "updated_at"
)
SELECT
  gen_random_uuid()::text,
  t.id,
  t.order_id,
  'flag:' || t.id,
  'Проблема на рейсе',
  COALESCE(NULLIF(t.issue_comment, ''), 'Рейс помечен флагом'),
  'open',
  'medium',
  'auto',
  t.dispatcher_id,
  COALESCE(
    t.dispatcher_id,
    (SELECT u.id FROM users u WHERE u.role IN ('admin', 'dispatcher') ORDER BY u.created_at ASC LIMIT 1)
  ),
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM trips t
WHERE t.issue_flag = true
  AND EXISTS (SELECT 1 FROM users u WHERE u.role IN ('admin', 'dispatcher'))
  AND NOT EXISTS (SELECT 1 FROM trip_problems p WHERE p.dedup_key = 'flag:' || t.id);
