-- RUTA v26: OTP verification brute-force rate limiting, passenger active-ride index,
-- approval-history index, and unified operational housekeeping routine.

CREATE TABLE IF NOT EXISTS otp_verify_events (
  id BIGSERIAL PRIMARY KEY,
  phone_e164 VARCHAR(13) NOT NULL,
  ip_address INET,
  succeeded BOOLEAN NOT NULL DEFAULT FALSE,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_otp_verify_phone_failed_time
  ON otp_verify_events(phone_e164, attempted_at DESC)
  WHERE succeeded = FALSE;

CREATE INDEX IF NOT EXISTS idx_otp_verify_ip_failed_time
  ON otp_verify_events(ip_address, attempted_at DESC)
  WHERE succeeded = FALSE;

CREATE INDEX IF NOT EXISTS idx_rides_passenger_active
  ON rides(passenger_id, created_at DESC)
  WHERE status IN ('available', 'accepted', 'in_progress');

CREATE INDEX IF NOT EXISTS idx_driver_approval_history_app_time
  ON driver_approval_history(application_id, created_at DESC);

CREATE OR REPLACE FUNCTION ruta_purge_expired_operational_data()
RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
  purged_locations BIGINT;
  purged_quotes BIGINT;
  purged_otp_sends BIGINT;
  purged_otp_verifies BIGINT;
  purged_shares BIGINT;
BEGIN
  SELECT ruta_purge_old_ride_locations() INTO purged_locations;

  DELETE FROM route_quotes
  WHERE expires_at <= NOW() - INTERVAL '1 hour';
  GET DIAGNOSTICS purged_quotes = ROW_COUNT;

  DELETE FROM otp_send_events
  WHERE requested_at <= NOW() - INTERVAL '7 days';
  GET DIAGNOSTICS purged_otp_sends = ROW_COUNT;

  DELETE FROM otp_verify_events
  WHERE attempted_at <= NOW() - INTERVAL '7 days';
  GET DIAGNOSTICS purged_otp_verifies = ROW_COUNT;

  DELETE FROM ride_share_links
  WHERE expires_at <= NOW() - INTERVAL '7 days'
     OR (revoked_at IS NOT NULL AND revoked_at <= NOW() - INTERVAL '7 days');
  GET DIAGNOSTICS purged_shares = ROW_COUNT;

  RETURN jsonb_build_object(
    'purged_locations', purged_locations,
    'purged_quotes', purged_quotes,
    'purged_otp_sends', purged_otp_sends,
    'purged_otp_verifies', purged_otp_verifies,
    'purged_shares', purged_shares
  );
END;
$$;
