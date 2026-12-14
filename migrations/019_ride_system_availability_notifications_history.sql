-- RUTA v35 (Fase 6): Sistema de Viajes — Disponibilidad en línea real en PostgreSQL,
-- bandeja auditable de notificaciones por evento, validación atómica de asignación e historial.

-- 1. Estado disponible en línea real para conductores autorizados
ALTER TABLE driver_applications
  ADD COLUMN IF NOT EXISTS is_online BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS availability_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- Normalizar filas existentes: solo expedientes 'authorized' pueden permanecer en línea
UPDATE driver_applications
SET is_online = FALSE,
    availability_updated_at = NOW()
WHERE status <> 'authorized' AND is_online = TRUE;

CREATE OR REPLACE FUNCTION ruta_enforce_driver_online_requires_authorized()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.status <> 'authorized' THEN
    NEW.is_online := FALSE;
  ELSIF TG_OP = 'UPDATE' AND OLD.status <> 'authorized' AND NEW.status = 'authorized' THEN
    NEW.is_online := TRUE;
    NEW.availability_updated_at := NOW();
  END IF;

  IF TG_OP = 'UPDATE' AND (NEW.is_online IS DISTINCT FROM OLD.is_online) THEN
    NEW.availability_updated_at := NOW();
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_ruta_driver_online_requires_authorized ON driver_applications;
CREATE TRIGGER trg_ruta_driver_online_requires_authorized
BEFORE INSERT OR UPDATE ON driver_applications
FOR EACH ROW EXECUTE FUNCTION ruta_enforce_driver_online_requires_authorized();

CREATE INDEX IF NOT EXISTS idx_driver_applications_authorized_online
  ON driver_applications(user_id)
  WHERE status = 'authorized' AND is_online = TRUE;

-- 2. Candado transaccional en PostgreSQL al aceptar un viaje:
--    impide auto-asignación (driver_id = passenger_id) y exige que toda cuenta registrada
--    posea identidad activa, expediente 'authorized' y disponibilidad en línea (is_online = TRUE).
CREATE OR REPLACE FUNCTION ruta_enforce_accept_requires_online_authorized_driver()
RETURNS TRIGGER AS $$
DECLARE
  v_has_identity_or_app BOOLEAN;
  v_is_eligible BOOLEAN;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.status = 'available' AND NEW.status = 'accepted' THEN
    IF NEW.driver_id IS NULL THEN
      RAISE EXCEPTION 'RUTA: falta driver_id al aceptar el viaje'
        USING ERRCODE = '23514';
    END IF;

    IF NEW.driver_id = NEW.passenger_id THEN
      RAISE EXCEPTION 'RUTA: un usuario no puede aceptar su propio viaje'
        USING ERRCODE = '23514';
    END IF;

    SELECT (
      EXISTS (SELECT 1 FROM auth_phone_identities WHERE user_id = NEW.driver_id)
      OR EXISTS (SELECT 1 FROM driver_applications WHERE user_id = NEW.driver_id)
    ) INTO v_has_identity_or_app;

    IF v_has_identity_or_app THEN
      SELECT EXISTS (
        SELECT 1
        FROM driver_applications a
        JOIN auth_phone_identities p
          ON p.user_id = a.user_id
         AND p.role = 'driver'
         AND p.is_active = TRUE
        WHERE a.user_id = NEW.driver_id
          AND a.status = 'authorized'
          AND a.is_online = TRUE
      ) INTO v_is_eligible;

      IF NOT COALESCE(v_is_eligible, FALSE) THEN
        RAISE EXCEPTION 'RUTA: solo un conductor activo, autorizado y disponible en línea puede aceptar el viaje'
          USING ERRCODE = '23514';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_ruta_accept_requires_authorized_online_driver ON rides;
CREATE TRIGGER trg_ruta_accept_requires_authorized_online_driver
BEFORE UPDATE ON rides
FOR EACH ROW EXECUTE FUNCTION ruta_enforce_accept_requires_online_authorized_driver();

-- 3. Bandeja persistente de notificaciones vinculadas al ciclo de vida del viaje
CREATE TABLE IF NOT EXISTS ride_notification_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ride_id UUID NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
  recipient_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_type VARCHAR(40) NOT NULL CHECK (
    event_type IN (
      'ride_available',
      'ride_accepted',
      'driver_arrived',
      'ride_started',
      'ride_completed',
      'ride_cancelled',
      'ride_message',
      'ride_sos'
    )
  ),
  title VARCHAR(140) NOT NULL,
  body VARCHAR(500) NOT NULL,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ride_notifications_recipient_created
  ON ride_notification_events(recipient_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ride_notifications_ride_event
  ON ride_notification_events(ride_id, event_type);

-- Extender rutina de mantenimiento operativo para depurar notificaciones > 30 días conservando firma JSONB previa
CREATE OR REPLACE FUNCTION ruta_purge_expired_operational_data()
RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
  purged_locations BIGINT;
  purged_quotes BIGINT;
  purged_otp_sends BIGINT;
  purged_otp_verifies BIGINT;
  purged_shares BIGINT;
  purged_notifications BIGINT;
BEGIN
  SELECT ruta_purge_old_ride_locations() INTO purged_locations;

  DELETE FROM route_quotes
  WHERE expires_at <= NOW() - INTERVAL '1 hour';
  GET DIAGNOSTICS purged_quotes = ROW_COUNT;

  DELETE FROM otp_send_events
  WHERE requested_at <= NOW() - INTERVAL '7 days';
  GET DIAGNOSTICS purged_otp_sends = ROW_COUNT;

  DELETE FROM otp_verify_events
  WHERE attempted_at <= NOW() - INTERVAL '7 days';
  GET DIAGNOSTICS purged_otp_verifies = ROW_COUNT;

  DELETE FROM ride_share_links
  WHERE expires_at <= NOW() - INTERVAL '7 days'
     OR (revoked_at IS NOT NULL AND revoked_at <= NOW() - INTERVAL '7 days');
  GET DIAGNOSTICS purged_shares = ROW_COUNT;

  DELETE FROM ride_notification_events
  WHERE created_at <= NOW() - INTERVAL '30 days';
  GET DIAGNOSTICS purged_notifications = ROW_COUNT;

  RETURN jsonb_build_object(
    'purged_locations', purged_locations,
    'purged_quotes', purged_quotes,
    'purged_otp_sends', purged_otp_sends,
    'purged_otp_verifies', purged_otp_verifies,
    'purged_shares', purged_shares,
    'purged_notifications', purged_notifications
  );
END;
$$;
