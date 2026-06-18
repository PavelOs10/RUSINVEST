-- Populate driver profiles for ООО «ТрансКонтейнер Плюс» (Петров)
-- Safe to re-run: clears phones/docs per driver before insert

DO $$
DECLARE
  cid TEXT;
  d_kozlov TEXT;
  d_novikov TEXT;
  d_sobolev TEXT;
BEGIN
  SELECT id INTO cid FROM companies
  WHERE company_type = 'carrier' AND contact_person LIKE '%Петров%'
  LIMIT 1;

  IF cid IS NULL THEN
    RAISE EXCEPTION 'Carrier company for Petrov not found';
  END IF;

  SELECT id INTO d_kozlov FROM drivers
  WHERE company_id = cid AND full_name ILIKE '%Козлов%' LIMIT 1;

  SELECT id INTO d_novikov FROM drivers
  WHERE company_id = cid AND full_name ILIKE '%Новиков%' LIMIT 1;

  SELECT id INTO d_sobolev FROM drivers
  WHERE company_id = cid AND full_name ILIKE '%Соболев%' LIMIT 1;

  IF d_kozlov IS NOT NULL THEN
    UPDATE drivers SET
      last_name = 'Козлов',
      first_name = 'Дмитрий',
      middle_name = 'Сергеевич',
      full_name = 'Козлов Дмитрий Сергеевич',
      phone = '+79001234571',
      birth_date = '1985-03-12',
      inn = '770123456789',
      citizenship = 'Россия',
      snils = '123-456-789 00',
      license_number = '77 12 345678',
      current_location = 'Москва'
    WHERE id = d_kozlov;

    DELETE FROM driver_phones WHERE driver_id = d_kozlov;
    DELETE FROM driver_identity_documents WHERE driver_id = d_kozlov;

    INSERT INTO driver_phones (id, driver_id, phone, label, sort_order) VALUES
      (gen_random_uuid()::text, d_kozlov, '+79001234571', 'основной', 0),
      (gen_random_uuid()::text, d_kozlov, '+79007654321', 'рабочий', 1);

    INSERT INTO driver_identity_documents (id, driver_id, document_type, series, number, division_code, issue_date, issued_by, registration_address, is_primary, sort_order) VALUES
      (gen_random_uuid()::text, d_kozlov, 'passport_rf', '4510', '123456', '770-001', '2010-05-20', 'ОУФМС по г. Москве', 'г. Москва, ул. Примерная, д. 1', true, 0),
      (gen_random_uuid()::text, d_kozlov, 'driver_license', '77 12', '345678', NULL, '2018-06-15', 'ГИБДД г. Москвы', NULL, false, 1);
  END IF;

  IF d_novikov IS NOT NULL THEN
    UPDATE drivers SET
      last_name = 'Новиков',
      first_name = 'Игорь',
      middle_name = 'Петрович',
      full_name = 'Новиков Игорь Петрович',
      phone = '+79001234573',
      birth_date = '1990-11-08',
      citizenship = 'Россия',
      snils = '987-654-321 11',
      license_number = '23 98 765432',
      current_location = 'Новороссийск'
    WHERE id = d_novikov;

    DELETE FROM driver_phones WHERE driver_id = d_novikov;
    DELETE FROM driver_identity_documents WHERE driver_id = d_novikov;

    INSERT INTO driver_phones (id, driver_id, phone, sort_order) VALUES
      (gen_random_uuid()::text, d_novikov, '+79001234573', 0);

    INSERT INTO driver_identity_documents (id, driver_id, document_type, series, number, issue_date, issued_by, is_primary, sort_order) VALUES
      (gen_random_uuid()::text, d_novikov, 'driver_license', '23 98', '765432', '2020-02-10', 'ГИБДД Краснодарского края', true, 0);
  END IF;

  IF d_sobolev IS NOT NULL THEN
    UPDATE drivers SET
      last_name = 'Соболев',
      first_name = 'Дмитрий',
      middle_name = 'Игоревич',
      full_name = 'Соболев Дмитрий Игоревич',
      phone = '+79883666699',
      birth_date = '1988-07-22',
      citizenship = 'Россия',
      snils = '112-233-445 56',
      license_number = '23 45 112233',
      current_location = 'Краснодар'
    WHERE id = d_sobolev;

    DELETE FROM driver_phones WHERE driver_id = d_sobolev;
    DELETE FROM driver_identity_documents WHERE driver_id = d_sobolev;

    INSERT INTO driver_phones (id, driver_id, phone, label, sort_order) VALUES
      (gen_random_uuid()::text, d_sobolev, '+79883666699', 'основной', 0);

    INSERT INTO driver_identity_documents (id, driver_id, document_type, series, number, issue_date, issued_by, is_primary, sort_order) VALUES
      (gen_random_uuid()::text, d_sobolev, 'driver_license', '23 45', '112233', '2019-04-01', 'ГИБДД Краснодарского края', true, 0);
  END IF;

  IF d_kozlov IS NULL AND d_novikov IS NULL THEN
    RAISE NOTICE 'No Kozlov/Novikov drivers found; skipping inserts for missing rows only';
  END IF;
END $$;
