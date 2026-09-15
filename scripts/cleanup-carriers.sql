-- Удаляет все данные перевозчиков, сохраняя platform_operator и admin.
BEGIN;

CREATE TEMP TABLE carrier_companies AS
SELECT id FROM companies WHERE company_type = 'carrier';

CREATE TEMP TABLE carrier_vehicles AS
SELECT id FROM vehicles WHERE company_id IN (SELECT id FROM carrier_companies);

CREATE TEMP TABLE carrier_drivers AS
SELECT id FROM drivers WHERE company_id IN (SELECT id FROM carrier_companies);

CREATE TEMP TABLE carrier_trips AS
SELECT id FROM trips
WHERE carrier_company_id IN (SELECT id FROM carrier_companies)
   OR assigned_vehicle_id IN (SELECT id FROM carrier_vehicles)
   OR assigned_driver_id IN (SELECT id FROM carrier_drivers);

DELETE FROM backhaul_suggestions
WHERE base_trip_id IN (SELECT id FROM carrier_trips)
   OR candidate_trip_id IN (SELECT id FROM carrier_trips);

DELETE FROM finance_records WHERE trip_id IN (SELECT id FROM carrier_trips);

DELETE FROM invoices
WHERE company_id IN (SELECT id FROM carrier_companies)
   OR trip_id IN (SELECT id FROM carrier_trips);

DELETE FROM documents
WHERE trip_id IN (SELECT id FROM carrier_trips)
   OR (entity_type = 'company' AND entity_id IN (SELECT id::text FROM carrier_companies))
   OR (entity_type = 'vehicle' AND entity_id IN (SELECT id::text FROM carrier_vehicles));

DELETE FROM trip_events WHERE trip_id IN (SELECT id FROM carrier_trips);
DELETE FROM trips WHERE id IN (SELECT id FROM carrier_trips);

DELETE FROM orders WHERE owner_carrier_company_id IN (SELECT id FROM carrier_companies);

UPDATE vehicles SET assigned_trailer_id = NULL, driver_id = NULL
WHERE company_id IN (SELECT id FROM carrier_companies);

UPDATE drivers SET assigned_vehicle_id = NULL
WHERE company_id IN (SELECT id FROM carrier_companies);

DELETE FROM driver_phones WHERE driver_id IN (SELECT id FROM carrier_drivers);
DELETE FROM driver_identity_documents WHERE driver_id IN (SELECT id FROM carrier_drivers);
DELETE FROM drivers WHERE id IN (SELECT id FROM carrier_drivers);
DELETE FROM vehicles WHERE id IN (SELECT id FROM carrier_vehicles);

DELETE FROM empty_equipment_instructions
WHERE company_id IN (SELECT id FROM carrier_companies);

DELETE FROM users
WHERE company_id IN (SELECT id FROM carrier_companies)
   OR role IN ('carrier_owner', 'driver_light');

DELETE FROM companies WHERE id IN (SELECT id FROM carrier_companies);

COMMIT;
