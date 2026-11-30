-- Integration test for migration 013 and the one-active-ride-per-driver invariant.
-- Run on a disposable database after migrations 000 through 013:
-- psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f tests/ride-concurrency-v21.integration.sql
-- All fixture data is rolled back.
BEGIN;
DO $$
DECLARE
  passenger UUID;
  driver UUID;
  ride_one UUID;
  ride_two UUID;
  rejected BOOLEAN;
  active_count INTEGER;
BEGIN
  INSERT INTO users DEFAULT VALUES RETURNING id INTO passenger;
  INSERT INTO users DEFAULT VALUES RETURNING id INTO driver;

  INSERT INTO rides(passenger_id,origin_label,destination_label,origin_lat,origin_lng,
    destination_lat,destination_lng,route_polyline,route_meters,quoted_price_mxn,passenger_count)
  VALUES(passenger,'Origen 1','Destino 1',19.0,-98.0,19.1,-98.1,'test-1',1000,15.00,1)
  RETURNING id INTO ride_one;

  INSERT INTO rides(passenger_id,origin_label,destination_label,origin_lat,origin_lng,
    destination_lat,destination_lng,route_polyline,route_meters,quoted_price_mxn,passenger_count)
  VALUES(passenger,'Origen 2','Destino 2',19.0,-98.0,19.2,-98.2,'test-2',2000,30.00,1)
  RETURNING id INTO ride_two;

  UPDATE rides SET status='accepted',driver_id=driver,accepted_at=NOW() WHERE id=ride_one;

  rejected := FALSE;
  BEGIN
    UPDATE rides SET status='accepted',driver_id=driver,accepted_at=NOW() WHERE id=ride_two;
  EXCEPTION WHEN unique_violation THEN rejected := TRUE;
  END;
  IF NOT rejected THEN
    RAISE EXCEPTION 'TEST FAILED: same driver acquired a second active ride';
  END IF;

  SELECT COUNT(*) INTO active_count FROM rides
  WHERE driver_id=driver AND status IN ('accepted','in_progress');
  IF active_count <> 1 THEN
    RAISE EXCEPTION 'TEST FAILED: expected one active ride for driver, got %', active_count;
  END IF;

  -- Once the first ride is completed, the driver can accept another ride.
  UPDATE rides SET driver_arrived_at=NOW() WHERE id=ride_one;
  UPDATE rides SET status='in_progress',started_at=NOW() WHERE id=ride_one;
  UPDATE rides SET status='completed',completed_at=NOW() WHERE id=ride_one;
  UPDATE rides SET status='accepted',driver_id=driver,accepted_at=NOW() WHERE id=ride_two;

  SELECT COUNT(*) INTO active_count FROM rides
  WHERE driver_id=driver AND status IN ('accepted','in_progress');
  IF active_count <> 1 THEN
    RAISE EXCEPTION 'TEST FAILED: driver could not take a new ride after completion';
  END IF;

  RAISE NOTICE 'RUTA v21 active-ride uniqueness checks passed';
END $$;
ROLLBACK;
