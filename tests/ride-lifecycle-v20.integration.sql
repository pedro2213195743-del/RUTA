-- Integration test for migrations 011 and 012.
-- Run against a disposable PostgreSQL database after all migrations:
-- psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f tests/ride-lifecycle-v20.integration.sql
-- All fixture data is rolled back at the end.
BEGIN;
DO $$
DECLARE
  passenger UUID;
  driver UUID;
  v_ride_id UUID;
  v_cancel_ride_id UUID;
  rejected BOOLEAN;
  event_count INTEGER;
BEGIN
  INSERT INTO users DEFAULT VALUES RETURNING id INTO passenger;
  INSERT INTO users DEFAULT VALUES RETURNING id INTO driver;

  INSERT INTO rides(passenger_id,origin_label,destination_label,origin_lat,origin_lng,
    destination_lat,destination_lng,route_polyline,route_meters,quoted_price_mxn,passenger_count)
  VALUES(passenger,'Origen de prueba','Destino de prueba',19.0,-98.0,19.1,-98.1,'test-polyline',1000,15.00,1)
  RETURNING id INTO v_ride_id;

  -- New rides cannot be inserted directly into a later lifecycle state.
  rejected := FALSE;
  BEGIN
    INSERT INTO rides(passenger_id,driver_id,status,origin_label,destination_label,origin_lat,origin_lng,
      destination_lat,destination_lng,route_polyline,route_meters,quoted_price_mxn,passenger_count,accepted_at)
    VALUES(passenger,driver,'accepted','Origen inválido','Destino inválido',19.0,-98.0,19.1,-98.1,'bad-polyline',1000,15.00,1,NOW());
  EXCEPTION WHEN check_violation THEN rejected := TRUE;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'TEST FAILED: ride was inserted directly as accepted'; END IF;

  -- Invalid transition must be rejected.
  rejected := FALSE;
  BEGIN
    UPDATE rides SET status='in_progress',driver_id=driver,accepted_at=NOW(),
      driver_arrived_at=NOW(),started_at=NOW() WHERE id=v_ride_id;
  EXCEPTION WHEN check_violation THEN rejected := TRUE;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'TEST FAILED: available -> in_progress was accepted'; END IF;

  -- Changing the quote in the same UPDATE that accepts the ride must be rejected.
  rejected := FALSE;
  BEGIN
    UPDATE rides SET status='accepted',driver_id=driver,accepted_at=NOW(),quoted_price_mxn=99.00
      WHERE id=v_ride_id;
  EXCEPTION WHEN check_violation THEN rejected := TRUE;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'TEST FAILED: quote changed during acceptance'; END IF;

  UPDATE rides SET status='accepted',driver_id=driver,accepted_at=NOW() WHERE id=v_ride_id;

  rejected := FALSE;
  BEGIN
    UPDATE rides SET driver_id=passenger WHERE id=v_ride_id;
  EXCEPTION WHEN check_violation THEN rejected := TRUE;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'TEST FAILED: assigned driver was changed'; END IF;

  rejected := FALSE;
  BEGIN
    UPDATE rides SET accepted_at=accepted_at + INTERVAL '1 minute' WHERE id=v_ride_id;
  EXCEPTION WHEN check_violation THEN rejected := TRUE;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'TEST FAILED: accepted_at was rewritten'; END IF;

  UPDATE rides SET driver_arrived_at=NOW() WHERE id=v_ride_id;
  rejected := FALSE;
  BEGIN
    UPDATE rides SET driver_arrived_at=driver_arrived_at + INTERVAL '1 minute' WHERE id=v_ride_id;
  EXCEPTION WHEN check_violation THEN rejected := TRUE;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'TEST FAILED: driver_arrived_at was rewritten'; END IF;

  UPDATE rides SET status='in_progress',started_at=NOW() WHERE id=v_ride_id;
  rejected := FALSE;
  BEGIN
    UPDATE rides SET started_at=started_at + INTERVAL '1 minute' WHERE id=v_ride_id;
  EXCEPTION WHEN check_violation THEN rejected := TRUE;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'TEST FAILED: started_at was rewritten'; END IF;

  UPDATE rides SET status='completed',completed_at=NOW() WHERE id=v_ride_id;
  rejected := FALSE;
  BEGIN
    UPDATE rides SET status='cancelled' WHERE id=v_ride_id;
  EXCEPTION WHEN check_violation THEN rejected := TRUE;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'TEST FAILED: completed ride was cancelled'; END IF;

  SELECT COUNT(*) INTO event_count FROM ride_status_events e WHERE e.ride_id=v_ride_id;
  IF event_count <> 3 THEN RAISE EXCEPTION 'TEST FAILED: expected 3 lifecycle events, got %', event_count; END IF;

  INSERT INTO rides(passenger_id,origin_label,destination_label,origin_lat,origin_lng,
    destination_lat,destination_lng,route_polyline,route_meters,quoted_price_mxn,passenger_count)
  VALUES(passenger,'Origen cancelación','Destino cancelación',19.0,-98.0,19.1,-98.1,'test-polyline-2',2000,30.00,1)
  RETURNING id INTO v_cancel_ride_id;
  UPDATE rides SET status='cancelled' WHERE id=v_cancel_ride_id;
  SELECT COUNT(*) INTO event_count FROM ride_status_events e WHERE e.ride_id=v_cancel_ride_id;
  IF event_count <> 1 THEN RAISE EXCEPTION 'TEST FAILED: cancellation audit event missing'; END IF;

  RAISE NOTICE 'RUTA v20 lifecycle integration checks passed';
END $$;
ROLLBACK;
