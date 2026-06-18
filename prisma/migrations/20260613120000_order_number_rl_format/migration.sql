-- Renumber all orders to short РЛ-N format ordered by creation date
WITH numbered AS (
  SELECT id, ROW_NUMBER() OVER (ORDER BY created_at ASC) AS rn
  FROM orders
)
UPDATE orders
SET order_number = 'РЛ-' || numbered.rn
FROM numbered
WHERE orders.id = numbered.id;
