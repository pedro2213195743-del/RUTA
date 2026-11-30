-- RUTA v21: database-level guarantee that a driver cannot hold two active rides.
-- Apply after migrations 000 through 012.
-- Refuse to proceed if historical data already violates the invariant; reconcile it first.
DO $$
DECLARE duplicate_driver UUID;
BEGIN
  SELECT driver_id INTO duplicate_driver
  FROM rides
  WHERE driver_id IS NOT NULL AND status IN ('accepted','in_progress')
  GROUP BY driver_id
  HAVING COUNT(*) > 1
  LIMIT 1;

  IF duplicate_driver IS NOT NULL THEN
    RAISE EXCEPTION 'Cannot create active-ride uniqueness index: driver % has multiple active rides', duplicate_driver
      USING ERRCODE = '23505';
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_rides_one_active_per_driver
  ON rides(driver_id)
  WHERE driver_id IS NOT NULL AND status IN ('accepted','in_progress');
