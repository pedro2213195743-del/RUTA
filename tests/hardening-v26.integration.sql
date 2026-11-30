-- RUTA v26 integration test for migration 017 (OTP verify rate-limit events, indexes and housekeeping).
-- Run after migrations 000–017 in a disposable PostgreSQL database. All fixture data is rolled back.

BEGIN;
DO $$
DECLARE
  u_passenger UUID;
  u_driver UUID;
  r_done UUID;
  purge_summary JSONB;
BEGIN
  IF to_regclass('public.otp_verify_events') IS NULL THEN
    RAISE EXCEPTION 'otp_verify_events table missing';
  END IF;
  IF to_regclass('public.idx_otp_verify_phone_failed_time') IS NULL THEN
    RAISE EXCEPTION 'idx_otp_verify_phone_failed_time index missing';
  END IF;
  IF to_regclass('public.idx_rides_passenger_active') IS NULL THEN
    RAISE EXCEPTION 'idx_rides_passenger_active index missing';
  END IF;

  INSERT INTO users(full_name) VALUES ('Pasajero Prueba v26') RETURNING id INTO u_passenger;
  INSERT INTO users(full_name) VALUES ('Conductor Prueba v26') RETURNING id INTO u_driver;

  -- Expired route quote (> 1 hour ago) and active route quote
  INSERT INTO route_quotes(user_id, origin_label, destination_label, origin_lat, origin_lng,
    destination_lat, destination_lng, route_polyline, route_meters, price_mxn, expires_at)
  VALUES
    (u_passenger, 'A', 'B', 19.0, -98.2, 19.05, -98.15, 'poly_old', 1000, 15.00, NOW() - INTERVAL '2 hours'),
    (u_passenger, 'A', 'B', 19.0, -98.2, 19.05, -98.15, 'poly_fresh', 2000, 30.00, NOW() + INTERVAL '8 minutes');

  -- Old vs recent OTP send & verify events
  INSERT INTO otp_send_events(phone_e164, ip_address, requested_at)
  VALUES
    ('+522213195743', '127.0.0.1', NOW() - INTERVAL '8 days'),
    ('+522213195743', '127.0.0.1', NOW() - INTERVAL '2 minutes');

  INSERT INTO otp_verify_events(phone_e164, ip_address, succeeded, attempted_at)
  VALUES
    ('+522213195743', '127.0.0.1', FALSE, NOW() - INTERVAL '9 days'),
    ('+522213195743', '127.0.0.1', FALSE, NOW() - INTERVAL '1 minute');

  -- Completed ride > 24h ago with a stale GPS location point
  INSERT INTO rides(passenger_id, origin_label, destination_label, origin_lat, origin_lng,
    destination_lat, destination_lng, route_polyline, route_meters, quoted_price_mxn, passenger_count)
  VALUES (u_passenger, 'Centro', 'Angelópolis', 19.04, -98.20, 19.01, -98.23, 'poly_ride', 1000, 15.00, 1)
  RETURNING id INTO r_done;

  UPDATE rides SET status='accepted', driver_id=u_driver, accepted_at=NOW() - INTERVAL '26 hours' WHERE id=r_done;
  INSERT INTO ride_location_updates(ride_id, user_id, latitude, longitude, recorded_at)
  VALUES (r_done, u_driver, 19.03, -98.21, NOW() - INTERVAL '26 hours');
  UPDATE rides SET driver_arrived_at=NOW() - INTERVAL '25 hours 50 minutes' WHERE id=r_done;
  UPDATE rides SET status='in_progress', started_at=NOW() - INTERVAL '25 hours 45 minutes' WHERE id=r_done;
  UPDATE rides SET status='completed', completed_at=NOW() - INTERVAL '25 hours' WHERE id=r_done;

  SELECT ruta_purge_expired_operational_data() INTO purge_summary;

  IF (purge_summary->>'purged_quotes')::int < 1 THEN
    RAISE EXCEPTION 'Expected expired route_quotes to be purged, got %', purge_summary;
  END IF;
  IF (purge_summary->>'purged_otp_sends')::int < 1 THEN
    RAISE EXCEPTION 'Expected old otp_send_events to be purged, got %', purge_summary;
  END IF;
  IF (purge_summary->>'purged_otp_verifies')::int < 1 THEN
    RAISE EXCEPTION 'Expected old otp_verify_events to be purged, got %', purge_summary;
  END IF;
  IF (purge_summary->>'purged_locations')::int < 1 THEN
    RAISE EXCEPTION 'Expected old ride_location_updates to be purged, got %', purge_summary;
  END IF;

  -- Ensure fresh records were preserved
  IF NOT EXISTS (SELECT 1 FROM route_quotes WHERE user_id = u_passenger AND route_polyline = 'poly_fresh') THEN
    RAISE EXCEPTION 'Fresh route quote was wrongly deleted';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM otp_verify_events WHERE phone_e164 = '+522213195743' AND attempted_at > NOW() - INTERVAL '5 minutes') THEN
    RAISE EXCEPTION 'Recent otp_verify_events row was wrongly deleted';
  END IF;

  RAISE NOTICE 'RUTA v26 hardening & housekeeping checks passed: %', purge_summary;
END $$;
ROLLBACK;
