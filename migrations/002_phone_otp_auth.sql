-- Requires the existing users table and user IDs used by driver_applications.
-- Provision user accounts through the trusted admin/onboarding process, then link a verified phone.
CREATE TABLE IF NOT EXISTS auth_phone_identities (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    phone_e164 VARCHAR(13) NOT NULL UNIQUE,
    role VARCHAR(20) NOT NULL CHECK (role IN ('passenger','driver','admin')),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    phone_verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT mexican_phone_e164 CHECK (phone_e164 ~ '^\+52[0-9]{10}$')
);
CREATE INDEX IF NOT EXISTS idx_auth_phone_active ON auth_phone_identities(phone_e164) WHERE is_active=TRUE;

-- Example provisioning is intentionally omitted: never grant admin role from a public signup form.
-- An authorized operator must create/link each account and assign its role.
