-- RUTA v23: administrative operational overview and auditable driver sanctions.
CREATE TABLE IF NOT EXISTS driver_sanctions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id UUID NOT NULL REFERENCES driver_applications(id) ON DELETE RESTRICT,
  sanction_type VARCHAR(20) NOT NULL CHECK (sanction_type IN ('warning','suspension')),
  reason TEXT NOT NULL CHECK (length(trim(reason)) BETWEEN 5 AND 1000),
  issued_by UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  lifted_at TIMESTAMPTZ,
  lifted_by UUID REFERENCES users(id),
  lift_note TEXT,
  CHECK ((lifted_at IS NULL AND lifted_by IS NULL) OR (lifted_at IS NOT NULL AND lifted_by IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS idx_driver_sanctions_application_time
  ON driver_sanctions(application_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_driver_sanctions_active
  ON driver_sanctions(application_id) WHERE lifted_at IS NULL AND sanction_type='suspension';
CREATE INDEX IF NOT EXISTS idx_rides_status_updated ON rides(status, updated_at DESC);
