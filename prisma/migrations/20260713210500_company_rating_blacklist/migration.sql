-- Company reliability rating + blacklist flag (P1 light)
ALTER TABLE "companies" ADD COLUMN     "rating" DOUBLE PRECISION,
ADD COLUMN     "is_blacklisted" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "blacklist_reason" TEXT;
