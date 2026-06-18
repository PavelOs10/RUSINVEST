-- AlterTable
ALTER TABLE "drivers" ADD COLUMN     "avatar_path" TEXT,
ADD COLUMN     "birth_date" DATE,
ADD COLUMN     "citizenship" TEXT,
ADD COLUMN     "first_name" TEXT,
ADD COLUMN     "inn" TEXT,
ADD COLUMN     "last_name" TEXT,
ADD COLUMN     "middle_name" TEXT,
ADD COLUMN     "snils" TEXT;

-- CreateTable
CREATE TABLE "driver_phones" (
    "id" TEXT NOT NULL,
    "driver_id" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "label" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "driver_phones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "driver_identity_documents" (
    "id" TEXT NOT NULL,
    "driver_id" TEXT NOT NULL,
    "document_type" TEXT NOT NULL,
    "series" TEXT,
    "number" TEXT NOT NULL,
    "division_code" TEXT,
    "issue_date" DATE,
    "issued_by" TEXT,
    "registration_address" TEXT,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "driver_identity_documents_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "driver_phones" ADD CONSTRAINT "driver_phones_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "drivers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "driver_identity_documents" ADD CONSTRAINT "driver_identity_documents_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "drivers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
