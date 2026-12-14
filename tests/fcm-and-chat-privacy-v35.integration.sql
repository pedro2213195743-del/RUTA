-- RUTA v35 (Fase 8): Pruebas de integración SQL para dispositivos FCM (Android/Web),
-- cancelación previa al abordaje y privacidad/inmutabilidad total del chat por ride_id.

BEGIN;

DO $$
DECLARE
  v_passenger UUID;
  v_driver_assigned UUID;
  v_intruder UUID;
  v_ride UUID;
  v_cancel_ride UUID;
  v_msg_id UUID;
  v_rejected BOOLEAN;
BEGIN
  -- 1. Crear participantes y un tercero intruso
  INSERT INTO users(full_name) VALUES ('Pasajero Chat SQL') RETURNING id INTO v_passenger;
  INSERT INTO auth_phone_identities(user_id, phone_e164, role, is_active)
  VALUES (v_passenger, '+522228200001', 'passenger', TRUE);

  INSERT INTO users(full_name) VALUES ('Conductor Chat SQL') RETURNING id INTO v_driver_assigned;
  INSERT INTO auth_phone_identities(user_id, phone_e164, role, is_active)
  VALUES (v_driver_assigned, '+522228200002', 'driver', TRUE);
  INSERT INTO driver_applications(user_id, status, is_online, submitted_at)
  VALUES (v_driver_assigned, 'authorized', TRUE, NOW());

  INSERT INTO users(full_name) VALUES ('Tercero Intruso SQL') RETURNING id INTO v_intruder;
  INSERT INTO auth_phone_identities(user_id, phone_e164, role, is_active)
  VALUES (v_intruder, '+522228200003', 'driver', TRUE);
  INSERT INTO driver_applications(user_id, status, is_online, submitted_at)
  VALUES (v_intruder, 'authorized', TRUE, NOW());

  -- 2. Validar registro de tokens FCM en push_devices para 'android' y 'web'
  INSERT INTO push_devices(user_id, fcm_token, platform)
  VALUES (v_passenger, 'fcm_android_token_passenger_valid_123456789012345', 'android');

  INSERT INTO push_devices(user_id, fcm_token, platform)
  VALUES (v_driver_assigned, 'fcm_web_token_driver_valid_12345678901234567890', 'web');

  v_rejected := FALSE;
  BEGIN
    INSERT INTO push_devices(user_id, fcm_token, platform)
    VALUES (v_passenger, 'fcm_unknown_platform_token_12345678901234567890', 'sms');
  EXCEPTION WHEN check_violation THEN
    v_rejected := TRUE;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'TEST FAILED: push_devices aceptó plataforma no permitida';
  END IF;

  -- 3. Crear viaje en estado 'available' y verificar que el chat rechaza mensajes antes de asignar conductor
  INSERT INTO rides(
    passenger_id, origin_label, destination_label,
    origin_lat, origin_lng, destination_lat, destination_lng,
    origin_municipality_code, destination_municipality_code,
    route_polyline, route_meters, quoted_price_mxn, tariff_mxn_per_km, passenger_count
  )
  VALUES (
    v_passenger, 'San Bernabé Temoxtitla', 'Atlixco Centro',
    18.9692, -98.2481, 18.9088, -98.4321,
    '21106', '21019',
    'poly-chat-f8', 22400, 336.00, 15.00, 2
  )
  RETURNING id INTO v_ride;

  v_rejected := FALSE;
  BEGIN
    INSERT INTO ride_messages(ride_id, sender_id, body)
    VALUES (v_ride, v_passenger, 'Mensaje antes de asignación');
  EXCEPTION WHEN check_violation THEN
    v_rejected := TRUE;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'TEST FAILED: se permitió insertar mensaje en viaje sin conductor asignado';
  END IF;

  -- 4. Asignar conductor y verificar privacidad: solo pasajero y conductor asignado pueden escribir; intruso bloqueado
  UPDATE rides SET status = 'accepted', driver_id = v_driver_assigned, accepted_at = NOW()
  WHERE id = v_ride;

  INSERT INTO ride_messages(ride_id, sender_id, body)
  VALUES (v_ride, v_passenger, 'Hola, estoy en la entrada principal')
  RETURNING id INTO v_msg_id;

  INSERT INTO ride_messages(ride_id, sender_id, body)
  VALUES (v_ride, v_driver_assigned, 'Perfecto, voy llegando');

  v_rejected := FALSE;
  BEGIN
    INSERT INTO ride_messages(ride_id, sender_id, body)
    VALUES (v_ride, v_intruder, 'Intento de intrusión en chat ajeno');
  EXCEPTION WHEN check_violation THEN
    v_rejected := TRUE;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'TEST FAILED: un tercero ajeno al viaje logró insertar un mensaje en ride_messages';
  END IF;

  -- 5. Los mensajes del chat son inmutables
  v_rejected := FALSE;
  BEGIN
    UPDATE ride_messages SET body = 'Mensaje alterado' WHERE id = v_msg_id;
  EXCEPTION WHEN check_violation THEN
    v_rejected := TRUE;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'TEST FAILED: se permitió modificar un mensaje privado ya enviado';
  END IF;

  -- 6. Una vez finalizado el viaje, el chat se cierra para nuevos mensajes
  UPDATE rides SET driver_arrived_at = NOW() WHERE id = v_ride;
  UPDATE rides SET status = 'in_progress', started_at = NOW() WHERE id = v_ride;
  UPDATE rides SET status = 'completed', completed_at = NOW() WHERE id = v_ride;

  v_rejected := FALSE;
  BEGIN
    INSERT INTO ride_messages(ride_id, sender_id, body)
    VALUES (v_ride, v_passenger, 'Mensaje tras finalizar');
  EXCEPTION WHEN check_violation THEN
    v_rejected := TRUE;
  END;
  IF NOT v_rejected THEN
    RAISE EXCEPTION 'TEST FAILED: se permitió escribir en el chat después de finalizar el viaje';
  END IF;

  -- 7. Verificar cancelación previa al abordaje (accepted -> cancelled cuando started_at IS NULL)
  INSERT INTO rides(
    passenger_id, origin_label, destination_label,
    origin_lat, origin_lng, destination_lat, destination_lng,
    route_polyline, route_meters, quoted_price_mxn, tariff_mxn_per_km, passenger_count
  )
  VALUES (
    v_passenger, 'San Bernabé Temoxtitla', 'Ocoyucan',
    18.9692, -98.2481, 18.9754, -98.3005,
    'poly-cancel-f8', 3000, 45.00, 15.00, 1
  )
  RETURNING id INTO v_cancel_ride;

  UPDATE rides SET status = 'accepted', driver_id = v_driver_assigned, accepted_at = NOW()
  WHERE id = v_cancel_ride;

  UPDATE rides SET status = 'cancelled', updated_at = NOW()
  WHERE id = v_cancel_ride;

  RAISE NOTICE 'RUTA v35 Fase 8 FCM & chat privacy SQL checks passed';
END $$;

ROLLBACK;
