-- AlterEnum
ALTER TYPE "UserRole" ADD VALUE 'shipping_line';
ALTER TYPE "CompanyType" ADD VALUE 'shipping_line';

-- AlterTable
ALTER TABLE "companies" ADD COLUMN "shipping_line_name" TEXT;

-- AlterTable
ALTER TABLE "orders" ADD COLUMN "adr_classes" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
ADD COLUMN "dropoff_radius_km" INTEGER,
ADD COLUMN "container_carry_mode" TEXT,
ADD COLUMN "pickup_contact" TEXT,
ADD COLUMN "delivery_time" TEXT;

-- CreateTable
CREATE TABLE "empty_equipment_instructions" (
    "id" TEXT NOT NULL,
    "shipping_line" TEXT NOT NULL,
    "company_id" TEXT NOT NULL,
    "file_name" TEXT NOT NULL,
    "file_path" TEXT NOT NULL,
    "file_size" INTEGER NOT NULL,
    "mime_type" TEXT NOT NULL,
    "uploaded_by_user_id" TEXT NOT NULL,
    "uploaded_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "empty_equipment_instructions_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "empty_equipment_instructions" ADD CONSTRAINT "empty_equipment_instructions_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "empty_equipment_instructions" ADD CONSTRAINT "empty_equipment_instructions_uploaded_by_user_id_fkey" FOREIGN KEY ("uploaded_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
