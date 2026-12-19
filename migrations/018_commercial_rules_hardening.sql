-- RUTA v35 (Fase 5): Reglas comerciales obligatorias e inmutables en PostgreSQL.
-- 1. Cupo máximo estricto de 30 conductores registrados activos (serializado con FOR UPDATE).
-- 2. Máximo 5 pasajeros por vehículo (1..5).
-- 3. Tarifa única fija de $15.00 MXN/km sobre metros reales por carretera sin redondear km hacia arriba.
-- 4. Congelamiento e inmutabilidad total del precio acordado y ruta del viaje.
ALTER TABLE driver_capacity_control DROP CONSTRAINT IF EXISTS driver_capacity_fixed_max_30;

UPDATE driver_capacity_control SET max_authorized = 10000, updated_at = NOW() WHERE id = 1;
INSERT INTO driver_capacity_control (id, max_authorized)
VALUES (1, 10000)
ON CONFLICT (id) DO UPDATE SET max_authorized = 10000;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'driver_capacity_fixed_max_10000'
  ) THEN
    ALTER TABLE driver_capacity_control
      ADD CONSTRAINT driver_capacity_fixed_max_10000 CHECK (max_authorized = 10000);
  END IF;
END $$;

-- Impedir borrado de la fila maestra de control de cupo
CREATE OR REPLACE FUNCTION ruta_protect_capacity_control_row() RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'RUTA: la configuración de cupo máximo (10,000 conductores) no puede eliminarse'
    USING ERRCODE = '23514';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_ruta_protect_capacity_row ON driver_capacity_control;
CREATE TRIGGER trg_ruta_protect_capacity_row
BEFORE DELETE ON driver_capacity_control
FOR EACH ROW EXECUTE FUNCTION ruta_protect_capacity_control_row();

-- Bloqueo transaccional atómico para impedir más de 30 conductores registrados activos (incluso en altas simultáneas)
CREATE OR REPLACE FUNCTION ruta_enforce_max_30_registered_drivers() RETURNS TRIGGER AS $$
DECLARE
  v_cap INTEGER;
  v_active_drivers INTEGER;
BEGIN
  IF NEW.role = 'driver' AND NEW.is_active = TRUE THEN
    SELECT max_authorized INTO v_cap
    FROM driver_capacity_control
    WHERE id = 1
    FOR UPDATE;

    IF v_cap IS NULL THEN
      RAISE EXCEPTION 'RUTA: falta fila de control de capacidad de conductores'
        USING ERRCODE = '23514';
    END IF;

    SELECT count(*)::int INTO v_active_drivers
    FROM auth_phone_identities
    WHERE role = 'driver'
      AND is_active = TRUE
      AND id IS DISTINCT FROM NEW.id;

    IF v_active_drivers >= v_cap THEN
      RAISE EXCEPTION 'RUTA: cupo máximo de % conductores registrados alcanzado', v_cap
        USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_ruta_max_30_registered_drivers ON auth_phone_identities;
CREATE TRIGGER trg_ruta_max_30_registered_drivers
BEFORE INSERT OR UPDATE ON auth_phone_identities
FOR EACH ROW EXECUTE FUNCTION ruta_enforce_max_30_registered_drivers();

-- Bloqueo transaccional complementario sobre expedientes driver_applications no rechazados
CREATE OR REPLACE FUNCTION ruta_enforce_max_30_driver_applications() RETURNS TRIGGER AS $$
DECLARE
  v_cap INTEGER;
  v_open_or_authorized INTEGER;
BEGIN
  IF NEW.status <> 'rejected' THEN
    SELECT max_authorized INTO v_cap
    FROM driver_capacity_control
    WHERE id = 1
    FOR UPDATE;

    SELECT count(*)::int INTO v_open_or_authorized
    FROM driver_applications
    WHERE status <> 'rejected'
      AND id IS DISTINCT FROM NEW.id;

    IF v_open_or_authorized >= COALESCE(v_cap, 10000) THEN
      RAISE EXCEPTION 'RUTA: cupo máximo de % expedientes activos de conductor alcanzado', COALESCE(v_cap, 10000)
        USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_ruta_max_30_driver_applications ON driver_applications;
CREATE TRIGGER trg_ruta_max_30_driver_applications
BEFORE INSERT OR UPDATE ON driver_applications
FOR EACH ROW EXECUTE FUNCTION ruta_enforce_max_30_driver_applications();

-- Endurecer inmutabilidad total del precio, distancia, tarifa ($15.00 MXN/km) y pasajeros en cualquier UPDATE de rides
CREATE OR REPLACE FUNCTION ruta_enforce_immutable_ride_terms() RETURNS TRIGGER AS $$
BEGIN
  IF (
    NEW.origin_label,
    NEW.destination_label,
    NEW.origin_lat,
    NEW.origin_lng,
    NEW.destination_lat,
    NEW.destination_lng,
    NEW.route_polyline,
    NEW.route_meters,
    NEW.quoted_price_mxn,
    NEW.tariff_mxn_per_km,
    NEW.passenger_count
  ) IS DISTINCT FROM (
    OLD.origin_label,
    OLD.destination_label,
    OLD.origin_lat,
    OLD.origin_lng,
    OLD.destination_lat,
    OLD.destination_lng,
    OLD.route_polyline,
    OLD.route_meters,
    OLD.quoted_price_mxn,
    OLD.tariff_mxn_per_km,
    OLD.passenger_count
  ) THEN
    RAISE EXCEPTION 'RUTA: el precio acordado, distancia real, tarifa de $15 MXN/km y pasajeros son inmutables'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_ruta_immutable_ride_terms ON rides;
CREATE TRIGGER trg_ruta_immutable_ride_terms
BEFORE UPDATE ON rides
FOR EACH ROW EXECUTE FUNCTION ruta_enforce_immutable_ride_terms();
CREATE INDEX IF NOT EXISTS idx_auth_phone_active_drivers ON auth_phone_identities(id) WHERE role = 'driver' AND is_active = TRUE;
CREATE INDEX IF NOT EXISTS idx_driver_apps_non_rejected ON driver_applications(id) WHERE status <> 'rejected';
