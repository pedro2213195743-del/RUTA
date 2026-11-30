-- RUTA v18: enforce valid lifecycle transitions and retain a database audit trail.
CREATE TABLE IF NOT EXISTS ride_status_events (
  id BIGSERIAL PRIMARY KEY,
  ride_id UUID NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
  previous_status VARCHAR(24),
  new_status VARCHAR(24) NOT NULL,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  database_user TEXT NOT NULL DEFAULT CURRENT_USER
);
CREATE INDEX IF NOT EXISTS idx_ride_status_events_ride_time
  ON ride_status_events(ride_id, changed_at DESC);

CREATE OR REPLACE FUNCTION ruta_enforce_ride_lifecycle() RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.status IS DISTINCT FROM NEW.status THEN
      IF NOT (
        (OLD.status = 'available' AND NEW.status IN ('accepted','cancelled')) OR
        (OLD.status = 'accepted' AND NEW.status = 'in_progress') OR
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

    IF OLD.driver_id IS NOT NULL AND NEW.driver_id IS DISTINCT FROM OLD.driver_id THEN
      RAISE EXCEPTION 'Assigned driver cannot be changed' USING ERRCODE = '23514';
    END IF;

    IF OLD.status <> 'available' AND (
      NEW.origin_label, NEW.destination_label, NEW.origin_lat, NEW.origin_lng,
      NEW.destination_lat, NEW.destination_lng, NEW.route_polyline, NEW.route_meters,
      NEW.quoted_price_mxn, NEW.tariff_mxn_per_km, NEW.passenger_count
    ) IS DISTINCT FROM (
      OLD.origin_label, OLD.destination_label, OLD.origin_lat, OLD.origin_lng,
      OLD.destination_lat, OLD.destination_lng, OLD.route_polyline, OLD.route_meters,
      OLD.quoted_price_mxn, OLD.tariff_mxn_per_km, OLD.passenger_count
    ) THEN
      RAISE EXCEPTION 'Ride route and quoted fare are immutable after acceptance' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_ruta_ride_lifecycle ON rides;
CREATE TRIGGER trg_ruta_ride_lifecycle
BEFORE UPDATE ON rides
FOR EACH ROW EXECUTE FUNCTION ruta_enforce_ride_lifecycle();

-- Backfill the audit trail for rides that already exist when this migration runs.
INSERT INTO ride_status_events(ride_id,previous_status,new_status,changed_at)
SELECT id,NULL,status,COALESCE(updated_at,created_at,NOW())
FROM rides
WHERE NOT EXISTS (SELECT 1 FROM ride_status_events e WHERE e.ride_id=rides.id);
