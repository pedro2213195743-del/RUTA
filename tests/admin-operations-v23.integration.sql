-- RUTA v23 integration checklist. Run after migrations 000–015 in a disposable DB.
-- This file intentionally does not create synthetic user identities in production.

DO $$ BEGIN
  IF to_regclass('public.driver_sanctions') IS NULL THEN
    RAISE EXCEPTION 'driver_sanctions migration missing';
  END IF;
  IF to_regclass('public.driver_capacity_control') IS NULL THEN
    RAISE EXCEPTION 'driver capacity control missing';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM driver_capacity_control WHERE id=1 AND max_authorized=10000) THEN
    RAISE EXCEPTION 'initial authorized-driver capacity must be 10000';
  END IF;
END $$;

-- Manual API integration scenarios (use isolated test identities):
-- 1) passenger/driver tokens receive 403 from every /admin/drivers/* endpoint.
-- 2) admin can read summary, roster and recent rides; response must not include passenger phone/name/chat/document URL.
-- 3) warning creates driver_sanctions row but leaves driver_applications.status unchanged.
-- 4) suspension creates sanction + approval history and sets status=suspended in one transaction.
-- 5) suspended driver cannot call driver ride endpoints (existing authorized-status check).
-- 6) lifting warning only closes the sanction; it does not change driver status.
-- 7) lifting suspension reauthorizes only if authorized count is below max_authorized.
-- 8) when capacity is full, lifting suspension records the lift but leaves the application suspended.
-- 9) concurrent approval/suspension/lift requests serialize on the application row and capacity row.
