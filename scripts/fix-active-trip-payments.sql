-- Исправление: активные рейсы не должны иметь статус оплаты «Оплачен»
UPDATE finance_records fr
SET payment_status = 'pending'
FROM trips t
WHERE fr.trip_id = t.id
  AND t.status NOT IN ('completed')
  AND fr.payment_status = 'paid';

UPDATE invoices i
SET status = 'issued', paid_amount = 0, paid_at = NULL
FROM trips t
WHERE i.trip_id = t.id
  AND t.status NOT IN ('completed')
  AND i.status = 'paid';
