-- Integration test for migration 014. Use a disposable PostgreSQL DB after migrations 000-014.
-- psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f tests/pricing-integrity-v22.integration.sql
-- Fixture rows are rolled back.
BEGIN;
DO $$
DECLARE
  passenger UUID;
  valid_ride UUID;
  rejected BOOLEAN;
BEGIN
  INSERT INTO users DEFAULT VALUES RETURNING id INTO passenger;

  -- Half-cent boundaries are rounded half-up exactly as the agreed MXN rule.
  INSERT INTO rides(passenger_id,origin_label,destination_label,origin_lat,origin_lng,
    destination_lat,destination_lng,route_polyline,route_meters,quoted_price_mxn,tariff_mxn_per_km,passenger_count)
  VALUES(passenger,'Origen','Destino',19.0,-98.0,19.1,-98.1,'fare-1001',1001,15.02,15.00,1)
  RETURNING id INTO valid_ride;

  rejected := FALSE;
  BEGIN
    INSERT INTO rides(passenger_id,origin_label,destination_label,origin_lat,origin_lng,
      destination_lat,destination_lng,route_polyline,route_meters,quoted_price_mxn,tariff_mxn_per_km,passenger_count)
    VALUES(passenger,'Origen','Destino',19.0,-98.0,19.1,-98.1,'bad-fare',1001,15.01,15.00,1);
  EXCEPTION WHEN check_violation THEN rejected := TRUE;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'TEST FAILED: ride with incorrect fare was accepted'; END IF;

  rejected := FALSE;
  BEGIN
    UPDATE rides SET tariff_mxn_per_km=20.00 WHERE id=valid_ride;
  EXCEPTION WHEN check_violation THEN rejected := TRUE;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'TEST FAILED: non-standard tariff was accepted'; END IF;

  rejected := FALSE;
  BEGIN
    UPDATE rides SET route_meters=1002 WHERE id=valid_ride;
  EXCEPTION WHEN check_violation THEN rejected := TRUE;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'TEST FAILED: fare/distance mismatch was accepted'; END IF;

  rejected := FALSE;
  BEGIN
    INSERT INTO route_quotes(user_id,origin_label,destination_label,origin_lat,origin_lng,
      destination_lat,destination_lng,route_polyline,route_meters,price_mxn,expires_at)
    VALUES(passenger,'Origen','Destino',19.0,-98.0,19.1,-98.1,'bad-quote',1001,15.01,NOW()+INTERVAL '10 minutes');
  EXCEPTION WHEN check_violation THEN rejected := TRUE;
  END;
  IF NOT rejected THEN RAISE EXCEPTION 'TEST FAILED: route quote with incorrect fare was accepted'; END IF;

  RAISE NOTICE 'RUTA v22 pricing integrity checks passed';
END $$;
ROLLBACK;
