-- Requires migrations/000_core_identity.sql to run first.

CREATE TABLE IF NOT EXISTS driver_applications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL UNIQUE REFERENCES users(id),
    status VARCHAR(30) NOT NULL DEFAULT 'incomplete',
    submitted_at TIMESTAMPTZ,
    reviewed_at TIMESTAMPTZ,
    reviewed_by UUID REFERENCES users(id),
    rejection_reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT valid_driver_status CHECK (status IN (
      'incomplete','pending','documentation_incomplete','under_review',
      'correction_required','authorized','rejected','suspended'
    ))
);

CREATE TABLE IF NOT EXISTS driver_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    application_id UUID NOT NULL REFERENCES driver_applications(id) ON DELETE CASCADE,
    document_type VARCHAR(20) NOT NULL CHECK (document_type IN ('ine_front','ine_back')),
    storage_key TEXT NOT NULL,
    mime_type VARCHAR(50) NOT NULL,
    file_size_bytes BIGINT NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes <= 10485760),
    verification_status VARCHAR(20) NOT NULL DEFAULT 'pending'
      CHECK (verification_status IN ('pending','approved','correction_required')),
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    verified_at TIMESTAMPTZ,
    UNIQUE(application_id, document_type)
);

CREATE TABLE IF NOT EXISTS driver_approval_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    application_id UUID NOT NULL REFERENCES driver_applications(id) ON DELETE CASCADE,
    administrator_id UUID NOT NULL REFERENCES users(id),
    previous_status VARCHAR(30),
    new_status VARCHAR(30) NOT NULL,
    comments TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS driver_capacity_control (
    id SMALLINT PRIMARY KEY CHECK (id = 1),
    max_authorized INTEGER NOT NULL DEFAULT 10000 CHECK (max_authorized > 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
INSERT INTO driver_capacity_control (id, max_authorized)
VALUES (1, 10000) ON CONFLICT (id) DO NOTHING;

CREATE INDEX IF NOT EXISTS idx_driver_applications_status ON driver_applications(status);
CREATE INDEX IF NOT EXISTS idx_driver_documents_application ON driver_documents(application_id);
