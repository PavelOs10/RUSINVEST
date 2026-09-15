-- Driver: license categories, driving experience; rating becomes "no default" (null = "Новый" driver)
ALTER TABLE "drivers" ADD COLUMN IF NOT EXISTS "license_categories" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "drivers" ADD COLUMN IF NOT EXISTS "driving_experience_years" INTEGER;
ALTER TABLE "drivers" ALTER COLUMN "rating" DROP DEFAULT;

-- DocumentType: driver identity scans + vehicle document types
ALTER TYPE "DocumentType" ADD VALUE IF NOT EXISTS 'identity_scan';
ALTER TYPE "DocumentType" ADD VALUE IF NOT EXISTS 'vehicle_sts';
ALTER TYPE "DocumentType" ADD VALUE IF NOT EXISTS 'vehicle_pts';
ALTER TYPE "DocumentType" ADD VALUE IF NOT EXISTS 'osago';
ALTER TYPE "DocumentType" ADD VALUE IF NOT EXISTS 'diagnostic_card';

-- Document: expiry date (for OSAGO / diagnostic card / etc.)
ALTER TABLE "documents" ADD COLUMN IF NOT EXISTS "expiry_date" DATE;
