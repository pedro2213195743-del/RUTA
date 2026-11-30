-- RUTA v14: índices y rutina de retención para minimizar datos de geolocalización.
-- Política: borrar puntos 24 h después de completar/cancelar; ningún punto supera 7 días.
CREATE INDEX IF NOT EXISTS idx_ride_location_owner_latest
  ON ride_location_updates(ride_id,user_id,recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_rides_terminal_retention
  ON rides(status,completed_at,updated_at)
  WHERE status IN ('completed','cancelled');

CREATE OR REPLACE FUNCTION ruta_purge_old_ride_locations()
RETURNS BIGINT
LANGUAGE plpgsql
AS $$
DECLARE deleted_count BIGINT;
BEGIN
  WITH doomed AS (
    SELECT l.id
    FROM ride_location_updates l
    JOIN rides r ON r.id=l.ride_id
    WHERE
      (r.status IN ('completed','cancelled') AND
        COALESCE(r.completed_at,r.updated_at) <= NOW()-INTERVAL '24 hours')
      OR l.recorded_at <= NOW()-INTERVAL '7 days'
    ORDER BY l.recorded_at
    LIMIT 10000
  )
  DELETE FROM ride_location_updates l USING doomed d
  WHERE l.id=d.id;
  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;
$$;
