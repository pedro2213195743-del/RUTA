CREATE TABLE IF NOT EXISTS otp_send_events (
    id BIGSERIAL PRIMARY KEY,
    phone_e164 VARCHAR(13) NOT NULL,
    ip_address INET,
    requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_otp_send_phone_time ON otp_send_events(phone_e164, requested_at DESC);
CREATE INDEX IF NOT EXISTS idx_otp_send_ip_time ON otp_send_events(ip_address, requested_at DESC);
