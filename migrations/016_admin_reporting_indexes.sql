-- RUTA v25: indexes supporting date-scoped administrative reporting.
CREATE INDEX IF NOT EXISTS idx_rides_created_at_reports ON rides(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_rides_driver_created_completed_reports ON rides(created_at DESC, driver_id) WHERE status='completed';
CREATE INDEX IF NOT EXISTS idx_ride_status_events_cancelled_reports ON ride_status_events(changed_at DESC, ride_id) WHERE new_status='cancelled';
