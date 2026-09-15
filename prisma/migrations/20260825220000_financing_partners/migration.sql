CREATE TABLE IF NOT EXISTS "financing_partners" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "logo_path" TEXT,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "financing_partners_pkey" PRIMARY KEY ("id")
);
