-- RUTA v35 (Fase 8): Notificaciones Firebase Cloud Messaging (6 categorías completas)
-- y blindaje en motor PostgreSQL de la privacidad e integridad del chat por identificador de viaje.

-- 1. Soportar tokens FCM tanto de Android APK ('android') como de Web Push ('web')
ALTER TABLE push_devices
  DROP CONSTRAINT IF EXISTS push_devices_platform_check;

ALTER TABLE push_devices
  ADD CONSTRAINT push_devices_platform_check
  CHECK (platform IN ('android', 'web'));

-- 2. Ampliar catálogo de eventos de notificación de viaje para cubrir las 6 categorías FCM obligatorias
ALTER TABLE ride_notification_events
  DROP CONSTRAINT IF EXISTS ride_notification_events_event_type_check;

ALTER TABLE ride_notification_events
  ADD CONSTRAINT ride_notification_events_event_type_check
  CHECK (
    event_type IN (
      'ride_available',
      'ride_accepted',
      'driver_ride_accepted',
      'driver_arrived',
      'ride_started',
      'ride_completed',
      'ride_cancelled',
      'ride_message',
      'ride_sos'
    )
  );

-- 3. Permitir cancelación controlada antes de iniciar el recorrido (available -> cancelled y accepted -> cancelled cuando started_at IS NULL),
--    manteniendo bloqueadas las cancelaciones una vez en curso (in_progress) o completado (completed).
CREATE OR REPLACE FUNCTION ruta_enforce_ride_lifecycle() RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'available' OR NEW.driver_id IS NOT NULL OR NEW.accepted_at IS NOT NULL
       OR NEW.driver_arrived_at IS NOT NULL OR NEW.started_at IS NOT NULL OR NEW.completed_at IS NOT NULL THEN
      RAISE EXCEPTION 'A new RUTA ride must start as available without an assigned driver or lifecycle timestamps' USING ERRCODE = '23514';
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.status IS DISTINCT FROM NEW.status THEN
      IF NOT (
        (OLD.status = 'available' AND NEW.status IN ('accepted','cancelled')) OR
        (OLD.status = 'accepted' AND NEW.status = 'in_progress') OR
        (OLD.status = 'accepted' AND NEW.status = 'cancelled' AND OLD.started_at IS NULL) OR
        (OLD.status = 'in_progress' AND NEW.status = 'completed')
      ) THEN
        RAISE EXCEPTION 'Invalid RUTA ride transition: % -> %', OLD.status, NEW.status
          USING ERRCODE = '23514';
      END IF;

      IF NEW.status IN ('accepted','in_progress','completed') AND NEW.driver_id IS NULL THEN
        RAISE EXCEPTION 'A driver must be assigned before this ride transition' USING ERRCODE = '23514';
      END IF;
      IF NEW.status IN ('accepted','in_progress','completed') AND NEW.accepted_at IS NULL THEN
        RAISE EXCEPTION 'accepted_at is required for an assigned ride' USING ERRCODE = '23514';
      END IF;
      IF NEW.status IN ('in_progress','completed') AND (NEW.driver_arrived_at IS NULL OR NEW.started_at IS NULL) THEN
        RAISE EXCEPTION 'Driver arrival and start timestamps are required' USING ERRCODE = '23514';
      END IF;
      IF NEW.status = 'completed' AND NEW.completed_at IS NULL THEN
        RAISE EXCEPTION 'completed_at is required for completed rides' USING ERRCODE = '23514';
      END IF;

      INSERT INTO ride_status_events(ride_id,previous_status,new_status)
      VALUES(NEW.id,OLD.status,NEW.status);
    END IF;

    IF OLD.driver_id IS NULL AND NEW.driver_id IS NOT NULL
       AND NOT (OLD.status = 'available' AND NEW.status = 'accepted') THEN
      RAISE EXCEPTION 'Driver can only be assigned while accepting an available ride' USING ERRCODE = '23514';
    END IF;
    IF OLD.driver_id IS NOT NULL AND NEW.driver_id IS DISTINCT FROM OLD.driver_id THEN
      RAISE EXCEPTION 'Assigned driver cannot be changed' USING ERRCODE = '23514';
    END IF;

    IF (OLD.status <> 'available' OR NEW.status <> 'available') AND (
      NEW.origin_label, NEW.destination_label, NEW.origin_lat, NEW.origin_lng,
      NEW.destination_lat, NEW.destination_lng, NEW.route_polyline, NEW.route_meters,
      NEW.quoted_price_mxn, NEW.tariff_mxn_per_km, NEW.passenger_count
    ) IS DISTINCT FROM (
      OLD.origin_label, OLD.destination_label, OLD.origin_lat, OLD.origin_lng,
      OLD.destination_lat, OLD.destination_lng, OLD.route_polyline, OLD.route_meters,
      OLD.quoted_price_mxn, OLD.tariff_mxn_per_km, OLD.passenger_count
    ) THEN
      RAISE EXCEPTION 'Ride route and quoted fare are immutable once the ride is accepted or cancelled' USING ERRCODE = '23514';
    END IF;

    IF OLD.accepted_at IS NOT NULL AND NEW.accepted_at IS DISTINCT FROM OLD.accepted_at THEN
      RAISE EXCEPTION 'accepted_at is immutable' USING ERRCODE = '23514';
    END IF;
    IF OLD.driver_arrived_at IS NOT NULL AND NEW.driver_arrived_at IS DISTINCT FROM OLD.driver_arrived_at THEN
      RAISE EXCEPTION 'driver_arrived_at is immutable' USING ERRCODE = '23514';
    END IF;
    IF OLD.started_at IS NOT NULL AND NEW.started_at IS DISTINCT FROM OLD.started_at THEN
      RAISE EXCEPTION 'started_at is immutable' USING ERRCODE = '23514';
    END IF;
    IF OLD.completed_at IS NOT NULL AND NEW.completed_at IS DISTINCT FROM OLD.completed_at THEN
      RAISE EXCEPTION 'completed_at is immutable' USING ERRCODE = '23514';
    END IF;

    IF OLD.accepted_at IS NULL AND NEW.accepted_at IS NOT NULL
       AND NOT (OLD.status = 'available' AND NEW.status = 'accepted') THEN
      RAISE EXCEPTION 'accepted_at can only be set when accepting a ride' USING ERRCODE = '23514';
    END IF;
    IF OLD.driver_arrived_at IS NULL AND NEW.driver_arrived_at IS NOT NULL
       AND NOT (OLD.status = 'accepted' AND NEW.status = 'accepted') THEN
      RAISE EXCEPTION 'driver_arrived_at can only be set after acceptance and before start' USING ERRCODE = '23514';
    END IF;
    IF OLD.started_at IS NULL AND NEW.started_at IS NOT NULL
       AND NOT (OLD.status = 'accepted' AND NEW.status = 'in_progress') THEN
      RAISE EXCEPTION 'started_at can only be set when starting an accepted ride' USING ERRCODE = '23514';
    END IF;
    IF OLD.completed_at IS NULL AND NEW.completed_at IS NOT NULL
       AND NOT (OLD.status = 'in_progress' AND NEW.status = 'completed') THEN
      RAISE EXCEPTION 'completed_at can only be set when completing an in-progress ride' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 4. Candado estricto en PostgreSQL para ride_messages:
--    - Vinculado obligatoriamente a un ride_id con conductor asignado y estado activo ('accepted' o 'in_progress').
--    - Solamente el pasajero (passenger_id) o el conductor asignado (driver_id) de ESE viaje pueden insertar mensajes.
--    - Los mensajes enviados son inmutables (no se puede alterar remitente, viaje ni contenido).
CREATE OR REPLACE FUNCTION ruta_enforce_ride_chat_privacy_and_integrity()
RETURNS TRIGGER AS $$
DECLARE
  v_passenger_id UUID;
  v_driver_id UUID;
  v_status VARCHAR(24);
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT passenger_id, driver_id, status
      INTO v_passenger_id, v_driver_id, v_status
    FROM rides
    WHERE id = NEW.ride_id;

    IF v_passenger_id IS NULL THEN
      RAISE EXCEPTION 'RUTA Chat: el viaje especificado no existe'
        USING ERRCODE = '23503';
    END IF;

    IF v_driver_id IS NULL OR v_status NOT IN ('accepted', 'in_progress') THEN
      RAISE EXCEPTION 'RUTA Chat: el chat solo admite mensajes cuando el viaje está aceptado o en curso'
        USING ERRCODE = '23514';
    END IF;

    IF NEW.sender_id <> v_passenger_id AND NEW.sender_id <> v_driver_id THEN
      RAISE EXCEPTION 'RUTA Chat: solamente el pasajero y el conductor asignado pueden participar en el chat de este viaje'
        USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'RUTA Chat: los mensajes privados del viaje son inmutables'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_ruta_ride_chat_privacy_and_integrity ON ride_messages;
CREATE TRIGGER trg_ruta_ride_chat_privacy_and_integrity
BEFORE INSERT OR UPDATE ON ride_messages
FOR EACH ROW EXECUTE FUNCTION ruta_enforce_ride_chat_privacy_and_integrity();
