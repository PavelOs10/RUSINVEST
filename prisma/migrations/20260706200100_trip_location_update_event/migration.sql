-- Новое значение enum для геопозиции рейса (пинги от водителя / Локатора Яндекса)
ALTER TYPE "TripEventType" ADD VALUE IF NOT EXISTS 'location_update';
