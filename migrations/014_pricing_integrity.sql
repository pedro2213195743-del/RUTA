-- RUTA v22: enforce the single tariff and exact meter-based fare in PostgreSQL.
-- Apply after migrations 000 through 013. Refuse migration if existing records do not match the rule.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM route_quotes
    WHERE price_mxn <> ROUND(route_meters::numeric * 0.015, 2)
  ) THEN
    RAISE EXCEPTION 'RUTA pricing migration blocked: route_quotes contains prices inconsistent with $15 MXN/km';
  END IF;

  IF EXISTS (
    SELECT 1 FROM rides
    WHERE quoted_price_mxn <> ROUND(route_meters::numeric * 0.015, 2)
       OR tariff_mxn_per_km <> 15.00
  ) THEN
    RAISE EXCEPTION 'RUTA pricing migration blocked: rides contains prices or tariffs inconsistent with $15 MXN/km';
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='route_quotes_price_matches_meters') THEN
    ALTER TABLE route_quotes ADD CONSTRAINT route_quotes_price_matches_meters
      CHECK (price_mxn = ROUND(route_meters::numeric * 0.015, 2));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='rides_price_matches_meters') THEN
    ALTER TABLE rides ADD CONSTRAINT rides_price_matches_meters
      CHECK (quoted_price_mxn = ROUND(route_meters::numeric * 0.015, 2));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='rides_fixed_tariff_15_mxn_km') THEN
    ALTER TABLE rides ADD CONSTRAINT rides_fixed_tariff_15_mxn_km
      CHECK (tariff_mxn_per_km = 15.00);
  END IF;
END $$;

COMMENT ON CONSTRAINT route_quotes_price_matches_meters ON route_quotes IS
  'RUTA: quote must equal ROUND(real Google Routes meters * 0.015, 2) MXN';
COMMENT ON CONSTRAINT rides_price_matches_meters ON rides IS
  'RUTA: persisted ride fare must equal the accepted quote calculated from real route meters';
COMMENT ON CONSTRAINT rides_fixed_tariff_15_mxn_km ON rides IS
  'RUTA: fixed tariff is 15 MXN per kilometer';
