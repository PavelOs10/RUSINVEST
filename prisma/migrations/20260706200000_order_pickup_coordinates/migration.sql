-- AlterTable: координаты точки погрузки (заполняются геокодером Яндекса)
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "pickup_coordinates" TEXT;
