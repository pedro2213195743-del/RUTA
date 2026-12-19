-- RUTA v35 (Fase 5): Pruebas de integración SQL para reglas comerciales obligatorias.
-- Ejecutar tras migraciones 000..018 en una base PostgreSQL descartable. Todo se revierte al final (ROLLBACK).

BEGIN;
DO $$
DECLARE
  i INTEGER;
  u_id UUID;
  u_pass UUID;
  u_drv UUID;
  r_id UUID;
  rejected BOOLEAN;
BEGIN
  -- 1. No se puede alterar el cupo máximo de 10000 conductores ni eliminar la fila maestra
  rejected := FALSE;
  BEGIN
    UPDATE driver_capacity_control SET max_authorized = 10001 WHERE id = 1;
  EXCEPTION WHEN check_violation THEN
    rejected := TRUE;
  END;
  IF NOT rejected THEN
    RAISE EXCEPTION 'TEST FAILED: max_authorized se permitió cambiar de 10000';
  END IF;

  rejected := FALSE;
  BEGIN
    DELETE FROM driver_capacity_control WHERE id = 1;
  EXCEPTION WHEN check_violation THEN
    rejected := TRUE;
  END;
  IF NOT rejected THEN
    RAISE EXCEPTION 'TEST FAILED: se permitió eliminar driver_capacity_control';
  END IF;

  -- 2. Llenar exactamente 10000 conductores activos y verificar rechazo del conductor #10001
  DELETE FROM driver_applications;
  DELETE FROM auth_phone_identities WHERE role = 'driver';

  ALTER TABLE auth_phone_identities DISABLE TRIGGER USER;
  ALTER TABLE driver_applications DISABLE TRIGGER USER;

  WITH base_drivers AS (
    INSERT INTO users(full_name)
    SELECT 'Conductor Regla ' || g
    FROM generate_series(1, 9999) AS g
    RETURNING id
  ), numbered AS (
    SELECT id, ROW_NUMBER() OVER () AS g FROM base_drivers
  ), ins_ident AS (
    INSERT INTO auth_phone_identities(user_id, phone_e164, role, is_active)
    SELECT id, '+5283' || LPAD(g::text, 8, '0'), 'driver', TRUE
    FROM numbered
  )
  INSERT INTO driver_applications(user_id, status)
  SELECT id, 'pending'
  FROM numbered;

  ALTER TABLE auth_phone_identities ENABLE TRIGGER USER;
  ALTER TABLE driver_applications ENABLE TRIGGER USER;

  INSERT INTO users(full_name) VALUES ('Conductor Regla 10000') RETURNING id INTO u_drv;
  INSERT INTO auth_phone_identities(user_id, phone_e164, role, is_active)
    VALUES (u_drv, '+528300010000', 'driver', TRUE);
  INSERT INTO driver_applications(user_id, status)
    VALUES (u_drv, 'pending');

  -- El conductor #10001 debe ser rechazado por el trigger de cupo máximo 10000
  INSERT INTO users(full_name) VALUES ('Conductor Excedente 10001') RETURNING id INTO u_id;
  rejected := FALSE;
  BEGIN
    INSERT INTO auth_phone_identities(user_id, phone_e164, role, is_active)
      VALUES (u_id, '+528300010001', 'driver', TRUE);
  EXCEPTION WHEN check_violation THEN
    rejected := TRUE;
  END;
  IF NOT rejected THEN
    RAISE EXCEPTION 'TEST FAILED: se permitió registrar un conductor #10001 superando el cupo de 10000';
  END IF;

  -- Tampoco debe permitir insertar un expediente activo #10001
  rejected := FALSE;
  BEGIN
    INSERT INTO driver_applications(user_id, status) VALUES (u_id, 'documentation_incomplete');
  EXCEPTION WHEN check_violation THEN
    rejected := TRUE;
  END;
  IF NOT rejected THEN
    RAISE EXCEPTION 'TEST FAILED: se permitió crear expediente activo #10001';
  END IF;

  -- 3. Máximo 5 pasajeros por vehículo (0 y 6 deben rechazarse)
  INSERT INTO users(full_name) VALUES ('Pasajero Reglas Fase 5') RETURNING id INTO u_pass;

  rejected := FALSE;
  BEGIN
    INSERT INTO rides(passenger_id, origin_label, destination_label, origin_lat, origin_lng,
      destination_lat, destination_lng, route_polyline, route_meters, quoted_price_mxn, passenger_count)
    VALUES (u_pass, 'San Bernabé Temoxtitla', 'Tlaxcala Centro', 18.9692, -98.2481, 19.3182, -98.2375, 'poly_6p', 38450, 576.75, 6);
  EXCEPTION WHEN check_violation THEN
    rejected := TRUE;
  END;
  IF NOT rejected THEN
    RAISE EXCEPTION 'TEST FAILED: se permitió crear un viaje con 6 pasajeros (máximo es 5)';
  END IF;

  -- 4. Tarifa única de $15.00 MXN/km dentro y fuera del municipio sin redondear km hacia arriba
  -- Ejemplo: 1,401 metros reales -> 1401 * 0.015 = $21.015 -> $21.02 MXN (si redondeara km a 2 km serían $30.00 MXN -> DEBE RECHAZARSE)
  rejected := FALSE;
  BEGIN
    INSERT INTO rides(passenger_id, origin_label, destination_label, origin_lat, origin_lng,
      destination_lat, destination_lng, route_polyline, route_meters, quoted_price_mxn, passenger_count)
    VALUES (u_pass, 'San Bernabé Temoxtitla', 'Ocoyucan', 18.9692, -98.2481, 18.9750, -98.2600, 'poly_round_km', 1401, 30.00, 2);
  EXCEPTION WHEN check_violation THEN
    rejected := TRUE;
  END;
  IF NOT rejected THEN
    RAISE EXCEPTION 'TEST FAILED: se permitió cobrar kilómetros redondeados hacia arriba ($30 en vez de $21.02)';
  END IF;

  INSERT INTO rides(passenger_id, origin_label, destination_label, origin_lat, origin_lng,
    destination_lat, destination_lng, route_polyline, route_meters, quoted_price_mxn, passenger_count)
  VALUES (u_pass, 'San Bernabé Temoxtitla', 'Tlaxcala Centro', 18.9692, -98.2481, 19.3182, -98.2375, 'poly_exact', 1401, 21.02, 5)
  RETURNING id INTO r_id;

  -- 5. Inmutabilidad absoluta del precio acordado antes, durante y después de la aceptación
  rejected := FALSE;
  BEGIN
    UPDATE rides SET quoted_price_mxn = 25.00 WHERE id = r_id;
  EXCEPTION WHEN check_violation THEN
    rejected := TRUE;
  END;
  IF NOT rejected THEN
    RAISE EXCEPTION 'TEST FAILED: se permitió modificar quoted_price_mxn mientras estaba disponible';
  END IF;

  UPDATE driver_applications SET status = 'authorized' WHERE user_id = u_drv;
  UPDATE rides SET status = 'accepted', driver_id = u_drv, accepted_at = NOW() WHERE id = r_id;

  rejected := FALSE;
  BEGIN
    UPDATE rides SET route_meters = 2000, quoted_price_mxn = 30.00 WHERE id = r_id;
  EXCEPTION WHEN check_violation THEN
    rejected := TRUE;
  END;
  IF NOT rejected THEN
    RAISE EXCEPTION 'TEST FAILED: se permitió modificar distancia y precio después de aceptar el viaje';
  END IF;

  RAISE NOTICE 'RUTA v35 Fase 5 commercial rules integration checks passed';
END $$;
ROLLBACK;
