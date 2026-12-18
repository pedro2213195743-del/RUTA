import { randomInt } from "node:crypto";
import type express from "express";
import { pool } from "./db.js";
import { authenticate } from "./auth.js";
import { isUuid } from "./domain.js";
import { logger } from "./logger.js";
import { resolveDriverVehiclePhoto, resolveUserProfilePhoto } from "./routes/authOtp.js";

function generatePinCode(): string {
  return String(randomInt(1000, 10000));
}

export async function ensureRatingsAndPinSchema(): Promise<void> {
  try {
    await pool.query(`
      ALTER TABLE rides ADD COLUMN IF NOT EXISTS start_pin VARCHAR(4);

      UPDATE rides
         SET start_pin = LPAD((1000 + floor(random() * 9000)::int)::text, 4, '0')
       WHERE start_pin IS NULL
         AND status IN ('available', 'accepted');

      ALTER TABLE ride_ratings DROP CONSTRAINT IF EXISTS ride_ratings_no_self;
      ALTER TABLE ride_ratings DROP CONSTRAINT IF EXISTS ride_ratings_one_per_user;

      ALTER TABLE ride_ratings ADD COLUMN IF NOT EXISTS rater_role VARCHAR(20);
      ALTER TABLE ride_ratings ADD COLUMN IF NOT EXISTS ratee_role VARCHAR(20);

      UPDATE ride_ratings rr
         SET rater_role = CASE
               WHEN rr.rater_id = r.driver_id AND rr.rater_id <> r.passenger_id THEN 'driver'
               ELSE 'passenger'
             END,
             ratee_role = CASE
               WHEN rr.rater_id = r.driver_id AND rr.rater_id <> r.passenger_id THEN 'passenger'
               ELSE 'driver'
             END
        FROM rides r
       WHERE r.id = rr.ride_id
         AND (rr.rater_role IS NULL OR rr.ratee_role IS NULL);

      CREATE UNIQUE INDEX IF NOT EXISTS uq_ride_ratings_ride_rater_role
        ON ride_ratings (ride_id, rater_id, COALESCE(rater_role, 'passenger'));

      CREATE TABLE IF NOT EXISTS ride_rating_dismissals (
        ride_id UUID NOT NULL REFERENCES rides(id) ON DELETE CASCADE,
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        rater_role VARCHAR(20) NOT NULL,
        dismissed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (ride_id, user_id, rater_role)
      );
    `);
    logger.info("chofi_ratings_and_pin_schema_ready");
  } catch (err) {
    logger.error("chofi_ratings_and_pin_schema_error", { err });
  }
}

export function installRatingsAndPinRoutes(app: express.Express): void {
  async function ensureRideStartPin(rideId: string): Promise<string> {
    const candidate = generatePinCode();
    const res = await pool.query(
      `UPDATE rides
          SET start_pin = COALESCE(NULLIF(BTRIM(start_pin), ''), $2)
        WHERE id = $1
        RETURNING start_pin`,
      [rideId, candidate]
    );
    return String(res.rows[0]?.start_pin || candidate);
  }

  // a) POST /api/rides: adjunta start_pin al viaje recién creado (201)
  app.post("/api/rides", authenticate, (req, res, next) => {
    const originalJson = res.json.bind(res);
    res.json = ((body: any) => {
      if (res.statusCode === 201 && body && typeof body === "object" && typeof body.id === "string" && isUuid(body.id)) {
        void ensureRideStartPin(body.id)
          .then((pin) => {
            body.start_pin = pin;
            originalJson(body);
          })
          .catch((err) => {
            logger.error("ride_create_pin_assign_failed", { err, rideId: body.id });
            originalJson(body);
          });
        return res;
      }
      return originalJson(body);
    }) as express.Response["json"];
    return next();
  });

  // b) GET /api/passenger/rides/active
  app.get("/api/passenger/rides/active", authenticate, async (req, res) => {
    try {
      if (req.auth?.role !== "passenger") {
        return res.status(403).json({ error: "Solo el pasajero puede consultar su viaje activo." });
      }
      const userId = req.auth.userId;
      const result = await pool.query(
        `SELECT r.id, r.status, r.origin_label, r.destination_label,
                r.driver_id AS _driver_id,
                r.origin_lat, r.origin_lng, r.destination_lat, r.destination_lng,
                r.route_meters, r.route_polyline,
                r.quoted_price_mxn, r.passenger_count, r.created_at, r.accepted_at, r.started_at,
                r.completed_at, r.driver_arrived_at, r.start_pin,
                CASE WHEN r.driver_id IS NOT NULL THEN COALESCE(du.full_name, 'Conductor RUTA') ELSE NULL END AS driver_name,
                COALESCE(dr.avg_stars, 0)::double precision AS driver_rating_average,
                COALESCE(dr.rating_count, 0)::int AS driver_rating_count
           FROM rides r
           LEFT JOIN users du ON du.id = r.driver_id
           LEFT JOIN LATERAL (
             SELECT ROUND(AVG(stars)::numeric, 2) AS avg_stars, COUNT(*)::int AS rating_count
               FROM ride_ratings
              WHERE r.driver_id IS NOT NULL
                AND ratee_id = r.driver_id
                AND COALESCE(ratee_role, 'driver') = 'driver'
           ) dr ON TRUE
          WHERE r.passenger_id = $1
            AND (
              r.status IN ('available', 'accepted', 'in_progress')
              OR (
                r.status = 'completed'
                AND r.completed_at >= NOW() - INTERVAL '24 hours'
                AND NOT EXISTS (
                  SELECT 1 FROM ride_ratings rr
                   WHERE rr.ride_id = r.id
                     AND rr.rater_id = $1
                     AND COALESCE(rr.rater_role, 'passenger') = 'passenger'
                )
                AND NOT EXISTS (
                  SELECT 1 FROM ride_rating_dismissals rrd
                   WHERE rrd.ride_id = r.id
                     AND rrd.user_id = $1
                     AND rrd.rater_role = 'passenger'
                )
              )
            )
          ORDER BY CASE WHEN r.status IN ('available', 'accepted', 'in_progress') THEN 0 ELSE 1 END,
                   r.created_at DESC
          LIMIT 1`,
        [userId]
      );

      let activeRideRow: any = result.rows[0] || null;
      if (activeRideRow) {
        const { _driver_id, ...restRide } = activeRideRow;
        let startPin: string | null = restRide.start_pin ? String(restRide.start_pin).trim() : null;
        if ((restRide.status === "available" || restRide.status === "accepted") && !startPin) {
          startPin = await ensureRideStartPin(restRide.id);
        }
        activeRideRow = {
          ...restRide,
          start_pin: startPin,
          driver_photo_url: _driver_id ? await resolveUserProfilePhoto(_driver_id, "driver") : null,
          driver_car_photo_url: _driver_id ? await resolveDriverVehiclePhoto(_driver_id) : null
        };
      }
      res.setHeader("Cache-Control", "no-store");
      return res.json({ ride: activeRideRow });
    } catch (err) {
      logger.error("passenger_active_ride_failed", { err });
      return res.status(500).json({ error: "No fue posible consultar tu viaje activo." });
    }
  });

  // c) GET /api/driver/rides/available (sin start_pin)
  app.get("/api/driver/rides/available", authenticate, async (req, res) => {
    try {
      if (req.auth?.role !== "driver") {
        return res.status(403).json({ error: "Acceso exclusivo para conductores" });
      }
      const dossier = await pool.query(
        "SELECT status, is_online FROM driver_applications WHERE user_id = $1",
        [req.auth.userId]
      );
      if (!dossier.rowCount || dossier.rows[0].status !== "authorized") {
        return res
          .status(403)
          .json({ error: "Tu expediente aún no está autorizado para consultar o recibir viajes." });
      }
      res.setHeader("Cache-Control", "no-store");
      if (!dossier.rows[0].is_online) {
        return res.json({ rides: [], isOnline: false });
      }
      const active = await pool.query(
        "SELECT id FROM rides WHERE driver_id = $1 AND status IN ('accepted', 'in_progress') LIMIT 1",
        [req.auth.userId]
      );
      if (active.rowCount) {
        return res.json({ rides: [], isOnline: true, hasActiveRide: true });
      }
      const result = await pool.query(
        `SELECT r.id, r.passenger_id AS _passenger_id,
                COALESCE(pu.full_name, 'Pasajero Chofí') AS passenger_name,
                COALESCE(pr.avg_stars, 0)::double precision AS passenger_rating_average,
                COALESCE(pr.rating_count, 0)::int AS passenger_rating_count,
                r.origin_label, r.destination_label, r.origin_lat, r.origin_lng,
                r.destination_lat, r.destination_lng,
                r.route_meters, r.route_polyline, r.quoted_price_mxn, r.passenger_count, r.created_at
           FROM rides r
           LEFT JOIN users pu ON pu.id = r.passenger_id
           LEFT JOIN LATERAL (
             SELECT ROUND(AVG(stars)::numeric, 2) AS avg_stars, COUNT(*)::int AS rating_count
               FROM ride_ratings
              WHERE ratee_id = r.passenger_id
                AND COALESCE(ratee_role, 'passenger') = 'passenger'
           ) pr ON TRUE
          WHERE r.status = 'available'
          ORDER BY r.created_at ASC
          LIMIT 100`
      );
      const photoCache = new Map<string, string | null>();
      const enrichedRides = [];
      for (const rRow of result.rows) {
        const { _passenger_id, ...rest } = rRow;
        let pPhoto: string | null = null;
        if (_passenger_id) {
          if (!photoCache.has(_passenger_id)) {
            photoCache.set(_passenger_id, await resolveUserProfilePhoto(_passenger_id, "passenger"));
          }
          pPhoto = photoCache.get(_passenger_id) ?? null;
        }
        enrichedRides.push({ ...rest, passenger_photo_url: pPhoto });
      }
      return res.json({ rides: enrichedRides, isOnline: true });
    } catch (err) {
      logger.error("driver_available_rides_failed", { err });
      return res.status(500).json({ error: "No fue posible consultar los viajes disponibles." });
    }
  });

  // d) GET /api/driver/rides/mine (sin exponer start_pin)
  app.get("/api/driver/rides/mine", authenticate, async (req, res) => {
    try {
      if (req.auth?.role !== "driver") {
        return res.status(403).json({ error: "Acceso exclusivo para conductores" });
      }
      const userId = req.auth.userId;
      const authorized = await pool.query(
        "SELECT 1 FROM driver_applications WHERE user_id = $1 AND status = 'authorized'",
        [userId]
      );
      if (!authorized.rowCount) {
        return res.status(403).json({ error: "Tu expediente aún no está autorizado." });
      }
      const result = await pool.query(
        `SELECT r.id, r.status, r.origin_label, r.destination_label, r.passenger_id AS _passenger_id,
                r.origin_lat, r.origin_lng, r.destination_lat, r.destination_lng,
                r.route_meters, r.route_polyline, r.quoted_price_mxn,
                r.passenger_count, r.created_at, r.accepted_at, r.started_at, r.driver_arrived_at, r.completed_at,
                COALESCE(pu.full_name, 'Pasajero RUTA') AS passenger_name,
                COALESCE(pr.avg_stars, 0)::double precision AS passenger_rating_average,
                COALESCE(pr.rating_count, 0)::int AS passenger_rating_count
           FROM rides r
           JOIN users pu ON pu.id = r.passenger_id
           LEFT JOIN LATERAL (
             SELECT ROUND(AVG(stars)::numeric, 2) AS avg_stars, COUNT(*)::int AS rating_count
               FROM ride_ratings
              WHERE ratee_id = r.passenger_id
                AND COALESCE(ratee_role, 'passenger') = 'passenger'
           ) pr ON TRUE
          WHERE r.driver_id = $1
            AND (
              r.status IN ('accepted', 'in_progress')
              OR (
                r.status = 'completed'
                AND r.completed_at >= NOW() - INTERVAL '24 hours'
                AND NOT EXISTS (
                  SELECT 1 FROM ride_ratings rr
                   WHERE rr.ride_id = r.id
                     AND rr.rater_id = $1
                     AND COALESCE(rr.rater_role, 'driver') = 'driver'
                )
                AND NOT EXISTS (
                  SELECT 1 FROM ride_rating_dismissals rrd
                   WHERE rrd.ride_id = r.id
                     AND rrd.user_id = $1
                     AND rrd.rater_role = 'driver'
                )
              )
            )
          ORDER BY CASE WHEN r.status IN ('accepted', 'in_progress') THEN 0 ELSE 1 END,
                   r.accepted_at DESC NULLS LAST,
                   r.created_at DESC
          LIMIT 1`,
        [userId]
      );
      let driverRideRow: any = result.rows[0] || null;
      if (driverRideRow) {
        const { _passenger_id, ...rest } = driverRideRow;
        driverRideRow = {
          ...rest,
          passenger_photo_url: _passenger_id ? await resolveUserProfilePhoto(_passenger_id, "passenger") : null
        };
      }
      res.setHeader("Cache-Control", "no-store");
      return res.json({ ride: driverRideRow });
    } catch (err) {
      logger.error("driver_mine_ride_failed", { err });
      return res.status(500).json({ error: "No fue posible consultar tu viaje asignado." });
    }
  });

  // e) POST /api/driver/rides/:id/start: valida PIN de 4 dígitos
  app.post("/api/driver/rides/:id/start", authenticate, async (req, res, next) => {
    try {
      const rideId = String(req.params.id || "");
      if (req.auth?.role !== "driver" || !isUuid(rideId)) {
        return next();
      }
      const q = await pool.query(
        `SELECT id, driver_id, status, driver_arrived_at, start_pin
           FROM rides
          WHERE id = $1`,
        [rideId]
      );
      if (!q.rowCount) return next();
      const ride = q.rows[0];
      if (ride.driver_id !== req.auth.userId || ride.status !== "accepted" || !ride.driver_arrived_at) {
        return next();
      }
      const expectedPin = ride.start_pin ? String(ride.start_pin).trim() : await ensureRideStartPin(ride.id);
      const rawPin = req.body?.pin === undefined || req.body?.pin === null ? "" : String(req.body.pin);
      const cleanedPin = rawPin.replace(/\D/g, "");
      if (cleanedPin.length !== 4 || cleanedPin !== expectedPin) {
        return res.status(422).json({
          error: "El código PIN es incorrecto. Solicita al pasajero su código de 4 dígitos para iniciar el viaje."
        });
      }
      return next();
    } catch (err) {
      logger.error("driver_ride_start_pin_check_failed", { err });
      return res.status(500).json({ error: "No fue posible validar el código PIN del viaje." });
    }
  });

  // f) GET /api/rides/history
  app.get("/api/rides/history", authenticate, async (req, res) => {
    try {
      if (req.auth?.role !== "passenger" && req.auth?.role !== "driver") {
        return res.status(403).json({ error: "Historial disponible únicamente para pasajeros y conductores." });
      }
      const userId = req.auth.userId;
      const currentRole = req.auth.role;
      const isPassenger = currentRole === "passenger";
      const counterpartRole = isPassenger ? "driver" : "passenger";
      const result = await pool.query(
        `SELECT r.id, r.status, r.origin_label, r.destination_label,
                r.origin_lat, r.origin_lng, r.destination_lat, r.destination_lng,
                r.route_meters, r.quoted_price_mxn, r.tariff_mxn_per_km, r.passenger_count,
                r.created_at, r.accepted_at, r.driver_arrived_at, r.started_at, r.completed_at,
                CASE WHEN $2::boolean THEN r.driver_id ELSE r.passenger_id END AS _counterpart_id,
                CASE
                  WHEN $2::boolean THEN (CASE WHEN r.driver_id IS NOT NULL THEN COALESCE(du.full_name, 'Conductor RUTA') ELSE NULL END)
                  ELSE COALESCE(pu.full_name, 'Pasajero RUTA')
                END AS counterpart_name,
                COALESCE(cr.avg_stars, 0)::double precision AS counterpart_rating_average,
                COALESCE(cr.rating_count, 0)::int AS counterpart_rating_count,
                CASE WHEN my_r.id IS NOT NULL THEN json_build_object(
                  'stars', my_r.stars,
                  'comment', my_r.comment,
                  'created_at', my_r.created_at
                ) ELSE NULL END AS my_rating,
                CASE WHEN peer_r.id IS NOT NULL THEN json_build_object(
                  'stars', peer_r.stars,
                  'comment', peer_r.comment,
                  'created_at', peer_r.created_at
                ) ELSE NULL END AS received_rating,
                (r.status = 'completed' AND r.driver_id IS NOT NULL AND my_r.id IS NULL) AS can_rate
           FROM rides r
           LEFT JOIN users du ON du.id = r.driver_id
           LEFT JOIN users pu ON pu.id = r.passenger_id
           LEFT JOIN LATERAL (
             SELECT ROUND(AVG(stars)::numeric, 2) AS avg_stars, COUNT(*)::int AS rating_count
               FROM ride_ratings
              WHERE ratee_id = (CASE WHEN $2::boolean THEN r.driver_id ELSE r.passenger_id END)
                AND COALESCE(ratee_role, $4::text) = $4::text
           ) cr ON TRUE
           LEFT JOIN ride_ratings my_r
             ON my_r.ride_id = r.id
            AND my_r.rater_id = $1
            AND COALESCE(my_r.rater_role, $3::text) = $3::text
           LEFT JOIN ride_ratings peer_r
             ON peer_r.ride_id = r.id
            AND peer_r.ratee_id = $1
            AND COALESCE(peer_r.ratee_role, $3::text) = $3::text
          WHERE (${isPassenger ? "r.passenger_id = $1" : "r.driver_id = $1"})
          ORDER BY COALESCE(r.completed_at, r.started_at, r.accepted_at, r.updated_at, r.created_at) DESC, r.created_at DESC
          LIMIT 50`,
        [userId, isPassenger, currentRole, counterpartRole]
      );
      const histPhotos = new Map<string, string | null>();
      const enrichedHistory = [];
      for (const hRow of result.rows) {
        const { _counterpart_id, ...restHist } = hRow;
        let cPhoto: string | null = null;
        if (_counterpart_id) {
          if (!histPhotos.has(_counterpart_id)) {
            histPhotos.set(_counterpart_id, await resolveUserProfilePhoto(_counterpart_id, counterpartRole));
          }
          cPhoto = histPhotos.get(_counterpart_id) ?? null;
        }
        enrichedHistory.push({ ...restHist, counterpart_photo_url: cPhoto });
      }
      res.setHeader("Cache-Control", "no-store");
      return res.json({ rides: enrichedHistory });
    } catch (err) {
      logger.error("rides_history_failed", { err });
      return res.status(500).json({ error: "No fue posible consultar el historial de viajes." });
    }
  });

  // g) GET /api/rides/:id
  app.get("/api/rides/:id", authenticate, async (req, res, next) => {
    try {
      const rideId = String(req.params.id || "");
      if (!isUuid(rideId)) return next();
      if (req.auth?.role !== "passenger") {
        return res.status(403).json({ error: "Solo el pasajero puede consultar este viaje." });
      }
      const result = await pool.query(
        `SELECT r.id, r.status, r.origin_label, r.destination_label, r.driver_id AS _driver_id,
                r.origin_lat, r.origin_lng, r.destination_lat, r.destination_lng,
                r.route_meters, r.route_polyline,
                r.quoted_price_mxn, r.passenger_count, r.created_at, r.accepted_at, r.started_at,
                r.completed_at, r.driver_arrived_at, r.start_pin,
                CASE WHEN r.driver_id IS NOT NULL THEN COALESCE(du.full_name, 'Conductor RUTA') ELSE NULL END AS driver_name,
                COALESCE(dr.avg_stars, 0)::double precision AS driver_rating_average,
                COALESCE(dr.rating_count, 0)::int AS driver_rating_count
           FROM rides r
           LEFT JOIN users du ON du.id = r.driver_id
           LEFT JOIN LATERAL (
             SELECT ROUND(AVG(stars)::numeric, 2) AS avg_stars, COUNT(*)::int AS rating_count
               FROM ride_ratings
              WHERE r.driver_id IS NOT NULL
                AND ratee_id = r.driver_id
                AND COALESCE(ratee_role, 'driver') = 'driver'
           ) dr ON TRUE
          WHERE r.id = $1 AND r.passenger_id = $2`,
        [rideId, req.auth.userId]
      );
      if (!result.rowCount) {
        return res.status(404).json({ error: "Viaje no encontrado." });
      }
      const { _driver_id, ...rest } = result.rows[0];
      let startPin: string | null = rest.start_pin ? String(rest.start_pin).trim() : null;
      if ((rest.status === "available" || rest.status === "accepted") && !startPin) {
        startPin = await ensureRideStartPin(rest.id);
      }
      res.setHeader("Cache-Control", "no-store");
      return res.json({
        ...rest,
        start_pin: startPin,
        driver_photo_url: _driver_id ? await resolveUserProfilePhoto(_driver_id, "driver") : null,
        driver_car_photo_url: _driver_id ? await resolveDriverVehiclePhoto(_driver_id) : null
      });
    } catch (err) {
      logger.error("get_ride_by_id_failed", { err });
      return res.status(500).json({ error: "No fue posible consultar el viaje." });
    }
  });

  // h) POST /api/rides/:id/ratings
  app.post("/api/rides/:id/ratings", authenticate, async (req, res) => {
    try {
      const rideId = String(req.params.id || "");
      if (!isUuid(rideId)) {
        return res.status(400).json({ error: "Identificador de viaje inválido." });
      }
      const starsRaw = Number(req.body?.stars);
      const commentRaw = req.body?.comment === undefined || req.body?.comment === null ? "" : String(req.body.comment).trim();
      if (!Number.isInteger(starsRaw) || starsRaw < 1 || starsRaw > 5 || commentRaw.length > 500) {
        return res.status(400).json({
          error: "Selecciona una calificación de 1 a 5 estrellas y un comentario de máximo 500 caracteres."
        });
      }
      const userId = req.auth!.userId;
      const ride = await pool.query(
        "SELECT id, passenger_id, driver_id, status FROM rides WHERE id = $1 AND (passenger_id = $2 OR driver_id = $2)",
        [rideId, userId]
      );
      if (!ride.rowCount) {
        return res.status(404).json({ error: "Viaje no encontrado o no tienes permiso para calificarlo." });
      }
      const r = ride.rows[0];
      if (r.status !== "completed" || !r.driver_id) {
        return res.status(409).json({ error: "Solo puedes calificar un viaje completado." });
      }
      const actingAsDriver = req.auth?.role === "driver" && r.driver_id === userId;
      const raterRole = actingAsDriver ? "driver" : "passenger";
      const rateeRole = actingAsDriver ? "passenger" : "driver";
      const rateeId = actingAsDriver ? r.passenger_id : r.driver_id;

      const existing = await pool.query(
        `SELECT 1 FROM ride_ratings
          WHERE ride_id = $1
            AND rater_id = $2
            AND COALESCE(rater_role, 'passenger') = $3`,
        [rideId, userId, raterRole]
      );
      if (existing.rowCount) {
        return res.status(409).json({ error: "Ya enviaste una calificación para este viaje." });
      }

      const saved = await pool.query(
        `INSERT INTO ride_ratings (ride_id, rater_id, ratee_id, rater_role, ratee_role, stars, comment)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id, stars, comment, rater_role, ratee_role, created_at`,
        [rideId, userId, rateeId, raterRole, rateeRole, starsRaw, commentRaw || null]
      );
      const summary = await pool.query(
        `SELECT ROUND(AVG(stars)::numeric, 2) AS average, COUNT(*)::int AS count
           FROM ride_ratings
          WHERE ratee_id = $1
            AND COALESCE(ratee_role, $2::text) = $2::text`,
        [rateeId, rateeRole]
      );
      return res.status(201).json({
        rating: saved.rows[0],
        ratedUser: {
          role: rateeRole,
          average: Number(summary.rows[0]?.average || 0),
          count: Number(summary.rows[0]?.count || 0)
        }
      });
    } catch (error: any) {
      if (error?.code === "23505") {
        return res.status(409).json({ error: "Ya enviaste una calificación para este viaje." });
      }
      logger.error("ride_rating_create_failed", { error });
      return res.status(500).json({ error: "No fue posible guardar tu calificación." });
    }
  });

  // h) GET /api/rides/:id/ratings
  app.get("/api/rides/:id/ratings", authenticate, async (req, res) => {
    try {
      const rideId = String(req.params.id || "");
      if (!isUuid(rideId)) {
        return res.status(400).json({ error: "Identificador de viaje inválido." });
      }
      const userId = req.auth!.userId;
      const ride = await pool.query(
        "SELECT id, passenger_id, driver_id, status FROM rides WHERE id = $1 AND (passenger_id = $2 OR driver_id = $2)",
        [rideId, userId]
      );
      if (!ride.rowCount) {
        return res.status(404).json({ error: "Viaje no encontrado o sin acceso." });
      }
      const r = ride.rows[0];
      const actingAsDriver = req.auth?.role === "driver" && r.driver_id === userId;
      const raterRole = actingAsDriver ? "driver" : "passenger";
      const rateeRole = actingAsDriver ? "passenger" : "driver";
      const rateeId = actingAsDriver ? r.passenger_id : r.driver_id;

      const own = await pool.query(
        `SELECT stars, comment, created_at
           FROM ride_ratings
          WHERE ride_id = $1
            AND rater_id = $2
            AND COALESCE(rater_role, 'passenger') = $3`,
        [rideId, userId, raterRole]
      );
      const summary = rateeId
        ? await pool.query(
            `SELECT ROUND(AVG(stars)::numeric, 2) AS average, COUNT(*)::int AS count
               FROM ride_ratings
              WHERE ratee_id = $1
                AND COALESCE(ratee_role, $2::text) = $2::text`,
            [rateeId, rateeRole]
          )
        : { rows: [{ average: 0, count: 0 }] };

      return res.json({
        completed: r.status === "completed",
        ratedByMe: !!own.rowCount,
        myRating: own.rows[0] || null,
        rateeAverage: Number(summary.rows[0]?.average || 0),
        rateeRatingCount: Number(summary.rows[0]?.count || 0)
      });
    } catch (err) {
      logger.error("ride_rating_get_failed", { err });
      return res.status(500).json({ error: "No fue posible consultar las calificaciones del viaje." });
    }
  });

  app.post("/api/rides/:id/ratings/dismiss", authenticate, async (req, res) => {
    const rideId = String(req.params.id || "");
    if (!isUuid(rideId)) {
      return res.status(400).json({ error: "Identificador de viaje inválido." });
    }
    const userId = req.auth!.userId;
    const raterRole = req.auth?.role === "driver" ? "driver" : "passenger";
    try {
      await pool.query(
        `INSERT INTO ride_rating_dismissals (ride_id, user_id, rater_role, dismissed_at)
         VALUES ($1, $2, $3, NOW())
         ON CONFLICT (ride_id, user_id, rater_role)
         DO UPDATE SET dismissed_at = NOW()`,
        [rideId, userId, raterRole]
      );
      return res.json({ ok: true, dismissed: true });
    } catch (err) {
      logger.error("ride_rating_dismiss_failed", { err });
      return res.status(500).json({ error: "No fue posible omitir la encuesta del viaje." });
    }
  });
}
