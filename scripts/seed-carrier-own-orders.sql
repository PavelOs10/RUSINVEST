-- Примеры заявок в собственном журнале перевозчика (вне платформы RUSINVEST)
-- Безопасно перезапускать: пропускает, если уже есть заявки СВ-

DO $$
DECLARE
  cid TEXT;
  uid TEXT;
  d_kozlov TEXT;
  d_novikov TEXT;
  v_volvo TEXT;
  v_man TEXT;
  oid1 TEXT;
  oid2 TEXT;
  oid3 TEXT;
  tid1 TEXT;
  tid2 TEXT;
  tid3 TEXT;
BEGIN
  SELECT id INTO cid FROM companies
  WHERE company_type = 'carrier' AND contact_person LIKE '%Петров%'
  LIMIT 1;

  IF cid IS NULL THEN
    RAISE EXCEPTION 'Carrier company for Petrov not found';
  END IF;

  IF EXISTS (SELECT 1 FROM orders WHERE order_number LIKE 'СВ-%' AND owner_carrier_company_id = cid LIMIT 1) THEN
    RAISE NOTICE 'Carrier own orders already exist, skipping';
    RETURN;
  END IF;

  SELECT id INTO uid FROM users
  WHERE company_id = cid AND role = 'carrier_owner'
  LIMIT 1;

  SELECT id INTO d_kozlov FROM drivers
  WHERE company_id = cid AND full_name ILIKE '%Козлов%' LIMIT 1;

  SELECT id INTO d_novikov FROM drivers
  WHERE company_id = cid AND full_name ILIKE '%Новиков%' LIMIT 1;

  SELECT id INTO v_volvo FROM vehicles
  WHERE company_id = cid AND truck_number = 'А123БВ777' LIMIT 1;

  SELECT id INTO v_man FROM vehicles
  WHERE company_id = cid AND truck_number = 'К789МН123' LIMIT 1;

  -- СВ-1: в работе
  INSERT INTO orders (
    id, order_number, shipper_company_id, created_by_user_id,
    order_source, owner_carrier_company_id,
    external_customer_name, external_customer_phone, external_customer_inn,
    cargo_name, container_type, pickup_type,
    pickup_address, pickup_city, dropoff_address, dropoff_city,
    ready_date, rate_price, currency, payment_terms, status, created_at
  ) VALUES (
    gen_random_uuid(), 'СВ-1', cid, uid,
    'carrier_own', cid,
    'ООО «РостАгро»', '+78632221100', '6163012345',
    'Зерно пшеница', 'ft40', 'warehouse',
    'ул. Транспортная, 12', 'Ростов-на-Дону', 'ул. Промышленная, 5', 'Краснодар',
    NOW() + INTERVAL '2 days', 85000, 'RUB', '14 дней', 'in_progress', NOW()
  ) RETURNING id INTO oid1;

  INSERT INTO trips (
    id, order_id, carrier_company_id, assigned_vehicle_id, assigned_driver_id,
    start_city, end_city, status, revenue, created_at
  ) VALUES (
    gen_random_uuid(), oid1, cid, v_volvo, d_kozlov,
    'Ростов-на-Дону', 'Краснодар', 'en_route', 85000, NOW()
  ) RETURNING id INTO tid1;

  INSERT INTO finance_records (id, trip_id, revenue_amount, payment_status, created_at)
  VALUES (gen_random_uuid(), tid1, 85000, 'pending', NOW());

  -- СВ-2: завершена, ожидает оплаты
  INSERT INTO orders (
    id, order_number, shipper_company_id, created_by_user_id,
    order_source, owner_carrier_company_id,
    external_customer_name, external_customer_phone, external_customer_inn,
    cargo_name, container_type, pickup_type,
    pickup_address, pickup_city, dropoff_address, dropoff_city,
    ready_date, rate_price, currency, payment_terms, status, created_at
  ) VALUES (
    gen_random_uuid(), 'СВ-2', cid, uid,
    'carrier_own', cid,
    'ИП Сидоров А.В.', '+79185556677', '616398765432',
    'Стройматериалы', 'ft40', 'warehouse',
    'порт НМТП, ул. Портовая 14', 'Новороссийск', 'ул. Заводская, 8', 'Воронеж',
    NOW() - INTERVAL '5 days', 120000, 'RUB', '10 дней', 'completed', NOW() - INTERVAL '5 days'
  ) RETURNING id INTO oid2;

  INSERT INTO trips (
    id, order_id, carrier_company_id, assigned_vehicle_id, assigned_driver_id,
    start_city, end_city, status, revenue, actual_arrival_at, created_at
  ) VALUES (
    gen_random_uuid(), oid2, cid, v_man, d_novikov,
    'Новороссийск', 'Воронеж', 'completed', 120000, NOW() - INTERVAL '1 day', NOW() - INTERVAL '5 days'
  ) RETURNING id INTO tid2;

  INSERT INTO finance_records (id, trip_id, revenue_amount, payment_status, created_at)
  VALUES (gen_random_uuid(), tid2, 120000, 'pending', NOW() - INTERVAL '1 day');

  INSERT INTO invoices (
    id, invoice_number, company_id, trip_id, amount, paid_amount, currency,
    status, due_date, description, created_at
  ) VALUES (
    gen_random_uuid(), 'СЧ-СВ-2', cid, tid2, 120000, 0, 'RUB',
    'issued', NOW() + INTERVAL '9 days',
    'Перевозка СВ-2: Новороссийск — Воронеж | Заказчик: ИП Сидоров А.В.',
    NOW() - INTERVAL '1 day'
  );

  -- СВ-3: завершена и оплачена
  INSERT INTO orders (
    id, order_number, shipper_company_id, created_by_user_id,
    order_source, owner_carrier_company_id,
    external_customer_name, external_customer_phone, external_customer_inn,
    cargo_name, container_type, pickup_type,
    pickup_address, pickup_city, dropoff_address, dropoff_city,
    ready_date, rate_price, currency, payment_terms, status, created_at
  ) VALUES (
    gen_random_uuid(), 'СВ-3', cid, uid,
    'carrier_own', cid,
    'ООО «СевЗерн»', '+78125554433', '7801123456',
    'Комбикорм', 'ft40', 'warehouse',
    'ул. Портовая, 3', 'Санкт-Петербург', 'ул. Складская, 20', 'Москва',
    NOW() - INTERVAL '12 days', 95000, 'RUB', '7 дней', 'closed', NOW() - INTERVAL '12 days'
  ) RETURNING id INTO oid3;

  INSERT INTO trips (
    id, order_id, carrier_company_id, assigned_vehicle_id, assigned_driver_id,
    start_city, end_city, status, revenue, actual_arrival_at, created_at
  ) VALUES (
    gen_random_uuid(), oid3, cid, v_volvo, d_kozlov,
    'Санкт-Петербург', 'Москва', 'completed', 95000, NOW() - INTERVAL '8 days', NOW() - INTERVAL '12 days'
  ) RETURNING id INTO tid3;

  INSERT INTO finance_records (id, trip_id, revenue_amount, payment_status, created_at)
  VALUES (gen_random_uuid(), tid3, 95000, 'paid', NOW() - INTERVAL '8 days');

  INSERT INTO invoices (
    id, invoice_number, company_id, trip_id, amount, paid_amount, currency,
    status, due_date, paid_at, description, created_at
  ) VALUES (
    gen_random_uuid(), 'СЧ-СВ-3', cid, tid3, 95000, 95000, 'RUB',
    'paid', NOW() - INTERVAL '5 days', NOW() - INTERVAL '3 days',
    'Перевозка СВ-3: Санкт-Петербург — Москва | Заказчик: ООО «СевЗерн»',
    NOW() - INTERVAL '8 days'
  );

  RAISE NOTICE 'Created 3 carrier own orders (СВ-1, СВ-2, СВ-3)';
END $$;
