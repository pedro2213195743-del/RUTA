-- RUTA v20: close the acceptance-time quote mutation gap and make lifecycle timestamps immutable.
-- Apply after migrations/000 through 011.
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

    -- Driver assignment is only allowed during the available -> accepted transition.
    IF OLD.driver_id IS NULL AND NEW.driver_id IS NOT NULL
       AND NOT (OLD.status = 'available' AND NEW.status = 'accepted') THEN
      RAISE EXCEPTION 'Driver can only be assigned while accepting an available ride' USING ERRCODE = '23514';
    END IF;
    IF OLD.driver_id IS NOT NULL AND NEW.driver_id IS DISTINCT FROM OLD.driver_id THEN
      RAISE EXCEPTION 'Assigned driver cannot be changed' USING ERRCODE = '23514';
    END IF;

    -- A quote is frozen as soon as a ride leaves available, including the acceptance UPDATE itself.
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

    -- Lifecycle timestamps may be set once at their matching transition, never rewritten or cleared.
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

DROP TRIGGER IF EXISTS trg_ruta_ride_lifecycle ON rides;
CREATE TRIGGER trg_ruta_ride_lifecycle
BEFORE INSERT OR UPDATE ON rides
FOR EACH ROW EXECUTE FUNCTION ruta_enforce_ride_lifecycle();
