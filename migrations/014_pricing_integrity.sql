-- RUTA / Chofí pricing integrity in PostgreSQL:
ALTER TABLE route_quotes DROP CONSTRAINT IF EXISTS route_quotes_price_matches_meters;
ALTER TABLE rides DROP CONSTRAINT IF EXISTS rides_price_matches_meters;

ALTER TABLE route_quotes ADD CONSTRAINT route_quotes_price_matches_meters
  CHECK (
    price_mxn = ROUND(route_meters::numeric * 0.015, 2)
    OR (price_mxn >= 50 AND mod((price_mxn * 100)::bigint, 1000) = 0)
  );

ALTER TABLE rides ADD CONSTRAINT rides_price_matches_meters
  CHECK (
    quoted_price_mxn = ROUND(route_meters::numeric * 0.015, 2)
    OR (quoted_price_mxn >= 50 AND mod((quoted_price_mxn * 100)::bigint, 1000) = 0)
  );

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='rides_fixed_tariff_15_mxn_km') THEN
    ALTER TABLE rides ADD CONSTRAINT rides_fixed_tariff_15_mxn_km
      CHECK (tariff_mxn_per_km = 15.00);
  END IF;
END $$;
