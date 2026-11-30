-- RUTA v25 integration checklist. Run after migrations 000–016 in a disposable DB.
DO $$ BEGIN
  IF to_regclass('public.rides') IS NULL OR to_regclass('public.ride_status_events') IS NULL THEN
    RAISE EXCEPTION 'RUTA ride/reporting tables are missing';
  END IF;
  IF to_regclass('public.idx_rides_created_at_reports') IS NULL THEN
    RAISE EXCEPTION 'RUTA reporting index idx_rides_created_at_reports is missing';
  END IF;
  IF to_regclass('public.idx_ride_status_events_cancelled_reports') IS NULL THEN
    RAISE EXCEPTION 'RUTA cancellation reporting index is missing';
  END IF;
END $$;

-- Manual API scenarios (use isolated identities and fixtures; never run fixtures in production):
-- 1) Passenger and driver JWTs receive 403 for GET /api/admin/drivers/reports.
-- 2) Admin receives 200 for valid dates and each groupBy value (day/week/month).
-- 3) Invalid dates, reversed periods, >367 calendar days, and invalid groupBy receive 400.
-- 4) Requests created at midnight in America/Mexico_City fall into the expected local day.
-- 5) Cancellation rate = cancelled rides / all rides created in the selected period.
-- 6) Gross fare sums only completed rides and equals the frozen quoted_price_mxn.
-- 7) Acceptance/arrival/trip averages exclude rows missing either timestamp.
-- 8) Ranking includes only assigned drivers and completed rides; passenger identity/chat/INE are absent.
-- 9) CSV export opens correctly in Excel and preserves accented Spanish labels.
-- 10) Municipality demand remains explicitly unavailable until validated municipality fields exist.
