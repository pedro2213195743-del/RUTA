-- Marca explícita de llegada del conductor al punto de recogida.
ALTER TABLE rides ADD COLUMN IF NOT EXISTS driver_arrived_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_rides_driver_arrived ON rides(driver_id, driver_arrived_at)
  WHERE driver_arrived_at IS NOT NULL;
