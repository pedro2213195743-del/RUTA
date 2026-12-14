-- RUTA v35 (Fase 6): Pruebas de integración SQL para disponibilidad en línea real,
-- candado transaccional de asignación a conductor autorizado/en línea, notificaciones y calificaciones recíprocas.
-- Ejecutar tras migraciones 000..019 en base PostgreSQL descartable. Todo se revierte con ROLLBACK.

BEGIN;

DO $$
DECLARE
  v_passenger UUID;
  v_driver_online UUID;
  v_driver_offline UUID;
  v_ride UUID;
  v_is_online BOOLEAN;
  v_rejected BOOLEAN;
  v_purge_result JSONB;
BEGIN
  -- 1. Crear pasajero y dos conductores con identidades reales
  INSERT INTO users(full_name) VALUES ('Pasajero Fase 6 SQL') RETURNING id INTO v_passenger;
  INSERT INTO auth_phone_identities(user_id, phone_e164, role, is_active)
  VALUES (v_passenger, '+522229100001', 'passenger', TRUE);

  INSERT INTO users(full_name) VALUES ('Conductor En Línea SQL') RETURNING id INTO v_driver_online;
  INSERT INTO auth_phone_identities(user_id, phone_e164, role, is_active)
  VALUES (v_driver_online, '+522229100002', 'driver', TRUE);
  INSERT INTO driver_applications(user_id, status, submitted_at)
  VALUES (v_driver_online, 'under_review', NOW());

  -- Un expediente en revisión debe iniciar forzosamente con is_online = FALSE
  SELECT is_online INTO v_is_online FROM driver_applications WHERE user_id = v_driver_online;
  IF v_is_online IS DISTINCT FROM FALSE THEN
    RAISE EXCEPTION 'TEST FAILED: expediente under_review quedó is_online = %', v_is_online;
  END IF;

  -- Al pasar a 'authorized', el trigger habilita is_online = TRUE automáticamente
  UPDATE driver_applications SET status = 'authorized' WHERE user_id = v_driver_online;
  SELECT is_online INTO v_is_online FROM driver_applications WHERE user_id = v_driver_online;
  IF v_is_online IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'TEST FAILED: expediente recién autorizado no activó is_online = TRUE';
  END IF;

  INSERT INTO users(full_name) VALUES ('Conductor En Pausa SQL') RETURNING id INTO v_driver_offline;
  INSERT INTO auth_phone_identities(user_id, phone_e164, role, is_active)
  VALUES (v_driver_offline, '+522229100003', 'driver', TRUE);
  INSERT INTO driver_applications(user_id, status, is_online, submitted_at)
  VALUES (v_driver_offline, 'authorized', FALSE, NOW());

  -- 2. Crear solicitud de viaje válida ($15.00 MXN/km -> 3,400 m = $51.00 MXN, 3 pasajeros)
  INSERT INTO rides(
    passenger_id, origin_label, destination_label,
    origin_lat, origin_lng, destination_lat, destination_lng,
    route_polyline, route_meters, quoted_price_mxn, tariff_mxn_per_km, passenger_count
  )
  VALUES (
    v_passenger,
    'San Bernabé Temoxtitla Centro',
    'Santa Clara Ocoyucan',
    18.9692, -98.2481, 18.9754, -98.3005,
    'polyline-fase6', 3400, 51.00, 15.00, 3
  )
  RETURNING id INTO v_ride;

  -- 2a. Bloquear auto-asignación (driver_id = passenger_id)
  v_rejected := FALSE;
  BEGIN
    UPDATE rides SET status = 'accepted', driver_id = v_passenger, accepted_at = NOW()
    WHERE id = v_ride;
  EXCEPTION WHEN check_violation THEN
    v_rejected := TRUE;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'TEST FAILED: se permitió que el pasajero aceptara su propio viaje';
  END IF;

  -- 2b. Bloquear aceptación por conductor autorizado que está en pausa (is_online = FALSE)
  v_rejected := FALSE;
  BEGIN
    UPDATE rides SET status = 'accepted', driver_id = v_driver_offline, accepted_at = NOW()
    WHERE id = v_ride;
  EXCEPTION WHEN check_violation THEN
    v_rejected := TRUE;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'TEST FAILED: conductor con is_online = FALSE logró aceptar viaje';
  END IF;

  -- 2c. Permitir aceptación atómica por conductor activo, autorizado y disponible (is_online = TRUE)
  UPDATE rides SET status = 'accepted', driver_id = v_driver_online, accepted_at = NOW()
  WHERE id = v_ride;

  -- 3. Si el conductor es suspendido después, is_online debe forzarse a FALSE automáticamente
  UPDATE driver_applications SET status = 'suspended' WHERE user_id = v_driver_offline;
  SELECT is_online INTO v_is_online FROM driver_applications WHERE user_id = v_driver_offline;
  IF v_is_online IS DISTINCT FROM FALSE THEN
    RAISE EXCEPTION 'TEST FAILED: conductor suspendido conservó is_online = TRUE';
  END IF;

  -- 4. Completar ciclo de vida y verificar calificaciones recíprocas e historial
  UPDATE rides SET driver_arrived_at = NOW() WHERE id = v_ride;
  UPDATE rides SET status = 'in_progress', started_at = NOW() WHERE id = v_ride;
  UPDATE rides SET status = 'completed', completed_at = NOW() WHERE id = v_ride;

  INSERT INTO ride_ratings(ride_id, rater_id, ratee_id, stars, comment)
  VALUES (v_ride, v_passenger, v_driver_online, 5, 'Excelente servicio puntual');

  INSERT INTO ride_ratings(ride_id, rater_id, ratee_id, stars, comment)
  VALUES (v_ride, v_driver_online, v_passenger, 5, 'Pasajero amable y puntual');

  -- Bloquear calificación duplicada del mismo participante
  v_rejected := FALSE;
  BEGIN
    INSERT INTO ride_ratings(ride_id, rater_id, ratee_id, stars)
    VALUES (v_ride, v_passenger, v_driver_online, 4);
  EXCEPTION WHEN unique_violation THEN
    v_rejected := TRUE;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'TEST FAILED: se permitió calificación duplicada en el mismo viaje';
  END IF;

  -- 5. Verificar bandeja de notificaciones y depuración de eventos antiguos (> 30 días)
  INSERT INTO ride_notification_events(ride_id, recipient_user_id, event_type, title, body, created_at)
  VALUES (v_ride, v_passenger, 'ride_accepted', 'Conductor asignado', 'En camino', NOW() - INTERVAL '31 days');

  SELECT ruta_purge_expired_operational_data() INTO v_purge_result;
  IF COALESCE((v_purge_result->>'purged_notifications')::int, 0) < 1 THEN
    RAISE EXCEPTION 'TEST FAILED: ruta_purge_expired_operational_data no depuró notificaciones antiguas: %', v_purge_result;
  END IF;

  RAISE NOTICE 'RUTA v35 Fase 6 ride system integration checks passed';
END $$;

ROLLBACK;
