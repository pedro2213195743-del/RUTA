import { Router } from "express";
import multer from "multer";
import { randomUUID } from "node:crypto";
import { pool } from "../db.js";
import { env } from "../config.js";
import { APP_VERSION, MAX_REGISTERED_DRIVERS, computeApplicationDocStatus, detectImageType } from "../domain.js";
import { asyncHandler, requireUuidParams } from "../http.js";
import { getOperationalMetrics, logger } from "../logger.js";
import { getMapsProtectionStats } from "../mapsProtection.js";
import { deletePrivateObject, getStorageDiagnostics, putPrivateObject, signedDocumentUrl } from "../storage.js";

export const adminDrivers = Router();
export const driverDocuments = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_DOCUMENT_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    // MIME is checked again against file signature below; MIME alone is not trusted.
    cb(null, ["image/jpeg", "image/png", "image/heic"].includes(file.mimetype));
  }
});

// RUTA v25+: administrative reports. All date boundaries use Mexico City local time.
adminDrivers.get(
  "/reports",
  asyncHandler(async (req, res) => {
    const datePattern = /^\d{4}-\d{2}-\d{2}$/;
    const from = typeof req.query.from === "string" ? req.query.from : "";
    const to = typeof req.query.to === "string" ? req.query.to : "";
    const groupBy = typeof req.query.groupBy === "string" ? req.query.groupBy : "day";
    if (!datePattern.test(from) || !datePattern.test(to) || !["day", "week", "month"].includes(groupBy)) {
      return res
        .status(400)
        .json({ error: "Indica fechas válidas (AAAA-MM-DD) y una agrupación day, week o month" });
    }
    const start = new Date(`${from}T00:00:00Z`);
    const end = new Date(`${to}T00:00:00Z`);
    const validFrom = Number.isFinite(start.getTime()) && start.toISOString().slice(0, 10) === from;
    const validTo = Number.isFinite(end.getTime()) && end.toISOString().slice(0, 10) === to;
    const spanDays = (end.getTime() - start.getTime()) / 86400000;
    if (!validFrom || !validTo || !Number.isFinite(spanDays) || spanDays < 0 || spanDays > 366) {
      return res
        .status(400)
        .json({ error: "El periodo debe ser válido y no superar 367 días naturales" });
    }

    try {
      const [summary, timeline, drivers, cancellations] = await Promise.all([
        pool.query(
          `WITH scoped AS (
            SELECT * FROM rides
            WHERE created_at >= ($1::date::timestamp AT TIME ZONE 'America/Mexico_City')
              AND created_at < (($2::date + INTERVAL '1 day')::timestamp AT TIME ZONE 'America/Mexico_City')
          )
          SELECT count(*)::int AS requested,
            count(*) FILTER (WHERE accepted_at IS NOT NULL)::int AS accepted,
            count(*) FILTER (WHERE status='in_progress')::int AS in_progress,
            count(*) FILTER (WHERE status='completed')::int AS completed,
            count(*) FILTER (WHERE status='cancelled')::int AS cancelled,
            count(*) FILTER (WHERE status='available')::int AS awaiting_driver,
            COALESCE(sum(quoted_price_mxn) FILTER (WHERE status='completed'),0)::numeric(12,2) AS gross_driver_fare_mxn,
            round(avg(EXTRACT(EPOCH FROM (accepted_at-created_at))) FILTER (WHERE accepted_at IS NOT NULL))::int AS avg_accept_seconds,
            round(avg(EXTRACT(EPOCH FROM (driver_arrived_at-accepted_at))) FILTER (WHERE driver_arrived_at IS NOT NULL AND accepted_at IS NOT NULL))::int AS avg_arrival_seconds,
            round(avg(EXTRACT(EPOCH FROM (completed_at-started_at))) FILTER (WHERE completed_at IS NOT NULL AND started_at IS NOT NULL))::int AS avg_trip_seconds
          FROM scoped`,
          [from, to]
        ),
        pool.query(
          `WITH scoped AS (
            SELECT * FROM rides
            WHERE created_at >= ($1::date::timestamp AT TIME ZONE 'America/Mexico_City')
              AND created_at < (($2::date + INTERVAL '1 day')::timestamp AT TIME ZONE 'America/Mexico_City')
          )
          SELECT to_char(date_trunc($3, created_at AT TIME ZONE 'America/Mexico_City'),
            CASE $3 WHEN 'month' THEN 'YYYY-MM' WHEN 'week' THEN 'IYYY-"W"IW' ELSE 'YYYY-MM-DD' END) AS period,
            count(*)::int AS requested,
            count(*) FILTER (WHERE status='completed')::int AS completed,
            count(*) FILTER (WHERE status='cancelled')::int AS cancelled,
            COALESCE(sum(quoted_price_mxn) FILTER (WHERE status='completed'),0)::numeric(12,2) AS gross_driver_fare_mxn
          FROM scoped GROUP BY 1 ORDER BY 1`,
          [from, to, groupBy]
        ),
        pool.query(
          `WITH scoped AS (
            SELECT * FROM rides
            WHERE created_at >= ($1::date::timestamp AT TIME ZONE 'America/Mexico_City')
              AND created_at < (($2::date + INTERVAL '1 day')::timestamp AT TIME ZONE 'America/Mexico_City')
          )
          SELECT r.driver_id, COALESCE(u.full_name, 'Conductor') AS driver_name,
            count(*) FILTER (WHERE r.status='completed')::int AS completed_rides,
            COALESCE(sum(r.quoted_price_mxn) FILTER (WHERE r.status='completed'),0)::numeric(12,2) AS gross_fare_mxn
          FROM scoped r JOIN users u ON u.id=r.driver_id
          WHERE r.driver_id IS NOT NULL
          GROUP BY r.driver_id, u.full_name
          ORDER BY completed_rides DESC, gross_fare_mxn DESC LIMIT 20`,
          [from, to]
        ),
        pool.query(
          `WITH scoped AS (
            SELECT id FROM rides
            WHERE created_at >= ($1::date::timestamp AT TIME ZONE 'America/Mexico_City')
              AND created_at < (($2::date + INTERVAL '1 day')::timestamp AT TIME ZONE 'America/Mexico_City')
          )
          SELECT count(*)::int AS cancellation_events
          FROM ride_status_events e JOIN scoped s ON s.id=e.ride_id
          WHERE e.new_status='cancelled'
            AND e.changed_at >= ($1::date::timestamp AT TIME ZONE 'America/Mexico_City')
            AND e.changed_at < (($2::date + INTERVAL '1 day')::timestamp AT TIME ZONE 'America/Mexico_City')`,
          [from, to]
        )
      ]);
      const totals = summary.rows[0];
      const requested = Number(totals.requested);
      const cancelled = Number(totals.cancelled);
      res.setHeader("Cache-Control", "no-store");
      return res.json({
        period: { from, to, timezone: "America/Mexico_City", groupBy },
        totals: {
          ...totals,
          cancellation_rate_percent: requested ? Math.round((cancelled / requested) * 10000) / 100 : 0,
          cancellation_events: Number(cancellations.rows[0]?.cancellation_events ?? 0)
        },
        timeline: timeline.rows,
        topDrivers: drivers.rows,
        limitations: {
          municipality:
            "No disponible: los viajes guardan etiquetas y coordenadas, pero aún no un municipio validado por separado.",
          revenue:
            "Importe bruto de viajes completados; no es ingreso de RUTA. Actualmente no se descuenta comisión.",
          times: "Los promedios solo consideran viajes que tienen las marcas de tiempo necesarias."
        },
        generatedAt: new Date().toISOString()
      });
    } catch (error) {
      logger.error("admin_reports_failed", { err: error });
      return res.status(500).json({ error: "No se pudo generar el reporte" });
    }
  })
);

// Endpoint protegido de monitoreo operativo e infraestructura (Fase 3)
adminDrivers.get(
  "/system/health",
  asyncHandler(async (_req, res) => {
    await pool.query("SELECT 1");
    res.setHeader("Cache-Control", "no-store");
    return res.json({
      status: "ok",
      version: APP_VERSION,
      nodeEnv: env.NODE_ENV,
      database: "connected",
      storage: getStorageDiagnostics(),
      integrations: {
        googleMapsConfigured: Boolean(env.GOOGLE_MAPS_API_KEY && env.GOOGLE_MAPS_API_KEY.trim()),
        firebasePushConfigured: Boolean(
          env.FIREBASE_SERVICE_ACCOUNT_JSON && env.FIREBASE_SERVICE_ACCOUNT_JSON.trim()
        ),
        twilioVerifyConfigured: Boolean(
          env.TWILIO_ACCOUNT_SID && env.TWILIO_VERIFY_SERVICE_SID
        )
      },
      mapsQuota: getMapsProtectionStats(env.GOOGLE_MAPS_DAILY_CAP),
      metrics: getOperationalMetrics(),
      generatedAt: new Date().toISOString()
    });
  })
);

// Administrative operational dashboard. Uses America/Mexico_City day boundaries.
adminDrivers.get(
  "/dashboard/summary",
  asyncHandler(async (_req, res) => {
    const [drivers, rides, incidents, capacity] = await Promise.all([
      pool.query(`SELECT
        count(*) FILTER (WHERE status='authorized')::int AS authorized,
        count(*) FILTER (WHERE status='suspended')::int AS suspended,
        count(*) FILTER (WHERE status IN ('pending','under_review','correction_required','documentation_incomplete'))::int AS pending,
        count(*)::int AS total_applications
        FROM driver_applications`),
      pool.query(`SELECT
        count(*) FILTER (WHERE status='available')::int AS available,
        count(*) FILTER (WHERE status IN ('accepted','in_progress'))::int AS active,
        count(*) FILTER (
          WHERE status='completed'
            AND completed_at >= (date_trunc('day', NOW() AT TIME ZONE 'America/Mexico_City') AT TIME ZONE 'America/Mexico_City')
        )::int AS completed_today,
        count(*) FILTER (
          WHERE status='cancelled'
            AND updated_at >= (date_trunc('day', NOW() AT TIME ZONE 'America/Mexico_City') AT TIME ZONE 'America/Mexico_City')
        )::int AS cancelled_today
        FROM rides`),
      pool.query(`SELECT count(*)::int AS open FROM ride_incidents WHERE status IN ('open','reviewing')`),
      pool.query(`SELECT max_authorized FROM driver_capacity_control WHERE id=1`)
    ]);
    res.setHeader("Cache-Control", "no-store");
    return res.json({
      drivers: drivers.rows[0],
      rides: rides.rows[0],
      openIncidents: incidents.rows[0].open,
      capacity: capacity.rows[0]?.max_authorized ?? MAX_REGISTERED_DRIVERS,
      generatedAt: new Date().toISOString()
    });
  })
);

adminDrivers.get(
  "/drivers",
  asyncHandler(async (req, res) => {
    const status = typeof req.query.status === "string" && req.query.status ? req.query.status : null;
    const result = await pool.query(
      `SELECT a.id, a.user_id, u.full_name, a.status, a.submitted_at,
          a.reviewed_at, a.created_at,
          (SELECT count(*)::int FROM driver_sanctions s WHERE s.application_id=a.id AND s.lifted_at IS NULL) AS active_sanctions
       FROM driver_applications a
       JOIN users u ON u.id = a.user_id
       WHERE ($1::text IS NULL OR a.status = $1)
       ORDER BY CASE WHEN a.status='authorized' THEN 0 WHEN a.status='suspended' THEN 1 ELSE 2 END,
         a.updated_at DESC
       LIMIT 200`,
      [status]
    );
    res.setHeader("Cache-Control", "no-store");
    return res.json({ drivers: result.rows });
  })
);

adminDrivers.get(
  "/drivers/:id/sanctions",
  requireUuidParams("id"),
  asyncHandler(async (req, res) => {
    const result = await pool.query(
      `SELECT s.id, s.sanction_type, s.reason, s.created_at, s.lifted_at,
          s.lift_note, issuer.full_name AS issued_by_name, lifter.full_name AS lifted_by_name
       FROM driver_sanctions s
       JOIN driver_applications a ON a.id = s.application_id
       JOIN users issuer ON issuer.id = s.issued_by
       LEFT JOIN users lifter ON lifter.id = s.lifted_by
       WHERE a.id = $1
       ORDER BY s.created_at DESC LIMIT 100`,
      [req.params.id]
    );
    res.setHeader("Cache-Control", "no-store");
    return res.json({ sanctions: result.rows });
  })
);

adminDrivers.post(
  "/drivers/:id/sanctions",
  requireUuidParams("id"),
  asyncHandler(async (req, res) => {
    const type = req.body?.type;
    const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
    if (!["warning", "suspension"].includes(type) || reason.length < 5 || reason.length > 1000) {
      return res
        .status(400)
        .json({ error: "Indica una medida válida y un motivo de 5 a 1000 caracteres" });
    }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const app = await client.query(
        "SELECT id, user_id, status FROM driver_applications WHERE id=$1 FOR UPDATE",
        [req.params.id]
      );
      if (!app.rowCount) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Conductor no encontrado" });
      }
      if (app.rows[0].status !== "authorized" && type === "suspension") {
        await client.query("ROLLBACK");
        return res.status(409).json({ error: "Solo se puede suspender a un conductor autorizado" });
      }
      const saved = await client.query(
        `INSERT INTO driver_sanctions(application_id, sanction_type, reason, issued_by)
         VALUES($1, $2, $3, $4) RETURNING id, sanction_type, created_at`,
        [req.params.id, type, reason, req.auth!.userId]
      );
      if (type === "suspension") {
        await client.query(
          "UPDATE driver_applications SET status='suspended', updated_at=NOW() WHERE id=$1",
          [req.params.id]
        );
        await client.query(
          `INSERT INTO driver_approval_history(application_id, administrator_id, previous_status, new_status, comments)
           VALUES($1, $2, 'authorized', 'suspended', $3)`,
          [req.params.id, req.auth!.userId, reason]
        );
      }
      await client.query("COMMIT");
      return res.status(201).json({
        success: true,
        sanction: saved.rows[0],
        applicationStatus: type === "suspension" ? "suspended" : app.rows[0].status
      });
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      console.error("RUTA admin sanction failed", error);
      return res.status(500).json({ error: "No se pudo registrar la medida administrativa" });
    } finally {
      client.release();
    }
  })
);

adminDrivers.post(
  "/drivers/:id/sanctions/:sanctionId/lift",
  requireUuidParams("id", "sanctionId"),
  asyncHandler(async (req, res) => {
    const note = typeof req.body?.note === "string" ? req.body.note.trim() : "";
    if (note.length < 5 || note.length > 1000) {
      return res.status(400).json({ error: "Indica el motivo para levantar la medida (5 a 1000 caracteres)" });
    }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const app = await client.query(
        "SELECT id, status FROM driver_applications WHERE id=$1 FOR UPDATE",
        [req.params.id]
      );
      if (!app.rowCount) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Conductor no encontrado" });
      }
      const sanction = await client.query(
        `SELECT id, sanction_type FROM driver_sanctions
         WHERE id=$1 AND application_id=$2 AND lifted_at IS NULL FOR UPDATE`,
        [req.params.sanctionId, req.params.id]
      );
      if (!sanction.rowCount) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Medida activa no encontrada" });
      }
      let restored = false;
      if (sanction.rows[0].sanction_type === "suspension" && app.rows[0].status === "suspended") {
        const cap = await client.query(
          "SELECT max_authorized FROM driver_capacity_control WHERE id=1 FOR UPDATE"
        );
        const count = await client.query(
          "SELECT count(*)::int AS total FROM driver_applications WHERE status='authorized'"
        );
        if (count.rows[0].total >= cap.rows[0].max_authorized) {
          await client.query("ROLLBACK");
          return res.status(409).json({
            error:
              "El cupo de conductores autorizados está completo. La suspensión sigue activa; inténtalo cuando exista una plaza disponible."
          });
        }
        await client.query(
          "UPDATE driver_applications SET status='authorized', updated_at=NOW() WHERE id=$1",
          [req.params.id]
        );
        await client.query(
          `INSERT INTO driver_approval_history(application_id, administrator_id, previous_status, new_status, comments)
           VALUES($1, $2, 'suspended', 'authorized', $3)`,
          [req.params.id, req.auth!.userId, `Suspensión levantada: ${note}`]
        );
        restored = true;
      }
      await client.query(
        "UPDATE driver_sanctions SET lifted_at=NOW(), lifted_by=$2, lift_note=$3 WHERE id=$1",
        [req.params.sanctionId, req.auth!.userId, note]
      );
      await client.query("COMMIT");
      return res.json({
        success: true,
        restoredToAuthorized: restored,
        note: restored ? "Conductor reactivado" : "Medida levantada"
      });
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      console.error("RUTA lift sanction failed", error);
      return res.status(500).json({ error: "No se pudo levantar la medida" });
    } finally {
      client.release();
    }
  })
);

adminDrivers.get(
  "/monitor/rides",
  asyncHandler(async (_req, res) => {
    const result = await pool.query(`
      SELECT r.id, r.status, r.origin_label, r.destination_label,
        r.route_meters, r.quoted_price_mxn, r.passenger_count, r.created_at,
        r.accepted_at, r.driver_arrived_at, r.started_at, r.completed_at, r.updated_at,
        CASE WHEN r.driver_id IS NULL THEN NULL ELSE left(r.driver_id::text, 8) END AS driver_reference,
        CASE WHEN r.status IN ('accepted','in_progress') AND gps.recorded_at >= NOW() - INTERVAL '30 seconds'
          THEN gps.latitude ELSE NULL END AS gps_latitude,
        CASE WHEN r.status IN ('accepted','in_progress') AND gps.recorded_at >= NOW() - INTERVAL '30 seconds'
          THEN gps.longitude ELSE NULL END AS gps_longitude,
        gps.recorded_at AS gps_recorded_at,
        CASE WHEN r.status NOT IN ('accepted','in_progress') THEN 'not_applicable'
          WHEN gps.recorded_at IS NULL THEN 'no_location'
          WHEN gps.recorded_at < NOW() - INTERVAL '30 seconds' THEN 'stale'
          ELSE 'current' END AS gps_status,
        CASE WHEN gps.recorded_at IS NULL THEN NULL
          ELSE GREATEST(0, EXTRACT(EPOCH FROM (NOW() - gps.recorded_at)))::int END AS gps_age_seconds,
        GREATEST(0, EXTRACT(EPOCH FROM (NOW() - COALESCE(r.accepted_at, r.created_at))))::int AS elapsed_seconds
      FROM rides r
      LEFT JOIN LATERAL (
        SELECT l.latitude, l.longitude, l.recorded_at
        FROM ride_location_updates l
        WHERE l.ride_id = r.id AND l.user_id = r.driver_id
        ORDER BY l.recorded_at DESC LIMIT 1
      ) gps ON TRUE
      WHERE r.status IN ('accepted','in_progress')
         OR (r.status='cancelled' AND r.updated_at >= NOW() - INTERVAL '24 hours')
      ORDER BY CASE WHEN r.status IN ('accepted','in_progress') THEN 0 ELSE 1 END, r.updated_at DESC
      LIMIT 150`);
    res.setHeader("Cache-Control", "no-store, private, max-age=0");
    return res.json({
      rides: result.rows,
      generatedAt: new Date().toISOString(),
      gpsFreshnessSeconds: 30
    });
  })
);

adminDrivers.get(
  "/rides",
  asyncHandler(async (_req, res) => {
    const result = await pool.query(`SELECT r.id, r.status, r.origin_label, r.destination_label,
        r.route_meters, r.quoted_price_mxn, r.passenger_count, r.created_at, r.accepted_at,
        r.started_at, r.completed_at, r.driver_arrived_at,
        left(r.driver_id::text, 8) AS driver_reference
      FROM rides r ORDER BY r.created_at DESC LIMIT 100`);
    res.setHeader("Cache-Control", "no-store");
    return res.json({ rides: result.rows });
  })
);

adminDrivers.get(
  "/applications",
  asyncHandler(async (req, res) => {
    const status = typeof req.query.status === "string" && req.query.status ? req.query.status : null;
    const result = await pool.query(
      `SELECT a.id, a.user_id, u.full_name, a.status, a.submitted_at, a.created_at,
        (SELECT count(*)::int FROM driver_documents d WHERE d.application_id = a.id) AS document_count
       FROM driver_applications a
       JOIN users u ON u.id = a.user_id
       WHERE ($1::text IS NULL OR a.status = $1)
       ORDER BY a.submitted_at NULLS LAST, a.created_at DESC LIMIT 100`,
      [status]
    );
    res.setHeader("Cache-Control", "no-store");
    return res.json({ applications: result.rows });
  })
);

adminDrivers.get(
  "/applications/:id",
  requireUuidParams("id"),
  asyncHandler(async (req, res) => {
    const [result, history] = await Promise.all([
      pool.query(
        `SELECT a.*, u.full_name,
           COALESCE(json_agg(json_build_object(
             'id', d.id,
             'type', d.document_type,
             'verificationStatus', d.verification_status,
             'uploadedAt', d.uploaded_at
           )) FILTER (WHERE d.id IS NOT NULL), '[]') AS documents
         FROM driver_applications a
         JOIN users u ON u.id = a.user_id
         LEFT JOIN driver_documents d ON d.application_id = a.id
         WHERE a.id = $1
         GROUP BY a.id, u.full_name`,
        [req.params.id]
      ),
      pool.query(
        `SELECT h.id, h.previous_status, h.new_status, h.comments, h.created_at,
           COALESCE(adm.full_name, 'Administrador') AS administrator_name
         FROM driver_approval_history h
         LEFT JOIN users adm ON adm.id = h.administrator_id
         WHERE h.application_id = $1
         ORDER BY h.created_at DESC
         LIMIT 25`,
        [req.params.id]
      )
    ]);
    if (!result.rowCount) {
      return res.status(404).json({ error: "Solicitud no encontrada" });
    }
    res.setHeader("Cache-Control", "no-store");
    return res.json({ ...result.rows[0], history: history.rows });
  })
);

adminDrivers.get(
  "/documents/:documentId/view",
  requireUuidParams("documentId"),
  asyncHandler(async (req, res) => {
    const result = await pool.query("SELECT storage_key FROM driver_documents WHERE id=$1", [
      req.params.documentId
    ]);
    if (!result.rowCount) {
      return res.status(404).json({ error: "Documento no encontrado" });
    }
    const url = await signedDocumentUrl(result.rows[0].storage_key);
    res.setHeader("Cache-Control", "no-store, private, max-age=0");
    res.setHeader("Pragma", "no-cache");
    return res.json({ url, expiresInSeconds: 60 });
  })
);

adminDrivers.post(
  "/documents/:documentId/verify",
  requireUuidParams("documentId"),
  asyncHandler(async (req, res) => {
    const decision = req.body?.decision;
    if (!["approved", "correction_required"].includes(decision)) {
      return res.status(400).json({ error: "Decisión inválida" });
    }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const doc = await client.query(
        `SELECT d.id, d.application_id, d.document_type, d.verification_status, a.status
         FROM driver_documents d
         JOIN driver_applications a ON a.id = d.application_id
         WHERE d.id = $1 FOR UPDATE OF d, a`,
        [req.params.documentId]
      );
      if (!doc.rowCount) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Documento no encontrado" });
      }
      const appId: string = doc.rows[0].application_id;
      const previous: string = doc.rows[0].status;
      if (["authorized", "rejected", "suspended"].includes(previous)) {
        await client.query("ROLLBACK");
        return res
          .status(409)
          .json({ error: "La solicitud ya está cerrada y no admite revisión documental" });
      }
      await client.query(
        "UPDATE driver_documents SET verification_status=$2, verified_at=NOW() WHERE id=$1",
        [req.params.documentId, decision]
      );
      const allDocs = await client.query(
        "SELECT verification_status FROM driver_documents WHERE application_id=$1",
        [appId]
      );
      const newStatus = computeApplicationDocStatus(
        allDocs.rows.map((row: { verification_status: string }) => row.verification_status)
      );
      await client.query(
        "UPDATE driver_applications SET status=$2, updated_at=NOW() WHERE id=$1 AND status <> 'authorized'",
        [appId, newStatus]
      );
      await client.query(
        `INSERT INTO driver_approval_history(application_id, administrator_id, previous_status, new_status, comments)
         VALUES($1, $2, $3, $4, $5)`,
        [
          appId,
          req.auth!.userId,
          previous,
          newStatus,
          `Revisión de ${doc.rows[0].document_type}: ${decision}`
        ]
      );
      await client.query("COMMIT");
      return res.json({ success: true, documentStatus: decision, applicationStatus: newStatus });
    } catch {
      await client.query("ROLLBACK").catch(() => undefined);
      return res.status(500).json({ error: "No se pudo revisar el documento" });
    } finally {
      client.release();
    }
  })
);

adminDrivers.post(
  "/applications/:id/approve",
  requireUuidParams("id"),
  asyncHandler(async (req, res) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const cap = await client.query(
        "SELECT max_authorized FROM driver_capacity_control WHERE id=1 FOR UPDATE"
      );
      if (!cap.rowCount) throw new Error("No existe configuración de capacidad");
      const app = await client.query("SELECT * FROM driver_applications WHERE id=$1 FOR UPDATE", [
        req.params.id
      ]);
      if (!app.rowCount) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Solicitud no encontrada" });
      }
      if (["rejected", "suspended", "authorized"].includes(app.rows[0].status)) {
        await client.query("ROLLBACK");
        return res
          .status(409)
          .json({ error: "La solicitud está cerrada y no puede autorizarse nuevamente" });
      }
      const docs = await client.query(
        "SELECT document_type, verification_status FROM driver_documents WHERE application_id=$1",
        [req.params.id]
      );
      const front = docs.rows.find((d: any) => d.document_type === "ine_front");
      const back = docs.rows.find((d: any) => d.document_type === "ine_back");
      if (
        !front ||
        !back ||
        front.verification_status !== "approved" ||
        back.verification_status !== "approved"
      ) {
        await client.query("ROLLBACK");
        return res
          .status(409)
          .json({ error: "Ambos lados de la INE deben estar cargados y aprobados" });
      }
      const count = await client.query(
        "SELECT count(*)::int AS total FROM driver_applications WHERE status='authorized'"
      );
      if (count.rows[0].total >= cap.rows[0].max_authorized) {
        await client.query("ROLLBACK");
        return res.status(409).json({
          error: "Cupo de conductores autorizados completo",
          capacity: cap.rows[0].max_authorized
        });
      }
      const previous = app.rows[0].status;
      await client.query(
        `UPDATE driver_applications
         SET status='authorized', reviewed_at=NOW(), reviewed_by=$2, rejection_reason=NULL, updated_at=NOW()
         WHERE id=$1`,
        [req.params.id, req.auth!.userId]
      );
      await client.query(
        `INSERT INTO driver_approval_history(application_id, administrator_id, previous_status, new_status, comments)
         VALUES($1, $2, $3, 'authorized', $4)`,
        [req.params.id, req.auth!.userId, previous, "Autorización administrativa"]
      );
      await client.query("COMMIT");
      return res.json({ success: true, status: "authorized" });
    } catch {
      await client.query("ROLLBACK").catch(() => undefined);
      return res.status(500).json({ error: "No se pudo autorizar la solicitud" });
    } finally {
      client.release();
    }
  })
);

adminDrivers.post(
  "/applications/:id/correction",
  requireUuidParams("id"),
  asyncHandler(async (req, res) => {
    const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
    if (!reason) return res.status(400).json({ error: "Indica qué debe corregirse" });
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const app = await client.query("SELECT user_id, status FROM driver_applications WHERE id=$1 FOR UPDATE", [
        req.params.id
      ]);
      if (!app.rowCount) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Solicitud no encontrada" });
      }
      if (["authorized", "suspended"].includes(app.rows[0].status)) {
        await client.query("ROLLBACK");
        return res.status(409).json({ error: "La solicitud no admite cambios" });
      }
      await client.query(
        "UPDATE driver_applications SET status='correction_required', updated_at=NOW() WHERE id=$1",
        [req.params.id]
      );
      await client.query(
        `INSERT INTO driver_approval_history(application_id, administrator_id, previous_status, new_status, comments)
         VALUES($1, $2, $3, 'correction_required', $4)`,
        [req.params.id, req.auth!.userId, app.rows[0].status, reason]
      );
      await client.query("COMMIT");
      return res.json({ success: true, status: "correction_required" });
    } catch {
      await client.query("ROLLBACK").catch(() => undefined);
      return res.status(500).json({ error: "No se pudo registrar la corrección" });
    } finally {
      client.release();
    }
  })
);


// Liberación controlada de cupos retenidos por expedientes abandonados sin documentos (>72h por defecto)
adminDrivers.post(
  "/applications/release-stale",
  asyncHandler(async (req, res) => {
    const rawHours = Number(req.body?.inactiveHours ?? 72);
    const inactiveHours =
      Number.isInteger(rawHours) && rawHours >= 24 && rawHours <= 720 ? rawHours : 72;

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const stale = await client.query(
        `SELECT a.id, a.user_id, a.status
         FROM driver_applications a
         WHERE a.status IN ('incomplete', 'documentation_incomplete')
           AND a.updated_at < NOW() - ($1::int * INTERVAL '1 hour')
           AND NOT EXISTS (
             SELECT 1 FROM driver_documents d WHERE d.application_id = a.id
           )
         FOR UPDATE OF a`,
        [inactiveHours]
      );

      for (const row of stale.rows) {
        await client.query(
          `UPDATE driver_applications
           SET status = 'rejected',
               reviewed_at = NOW(),
               reviewed_by = $2,
               rejection_reason = $3,
               updated_at = NOW()
           WHERE id = $1`,
          [
            row.id,
            req.auth!.userId,
            `Liberación automática de cupo por expediente sin documentos tras ${inactiveHours} horas`
          ]
        );
        await client.query(
          "UPDATE auth_phone_identities SET is_active = FALSE WHERE user_id = $1 AND role = 'driver'",
          [row.user_id]
        );
        await client.query(
          `INSERT INTO driver_approval_history(application_id, administrator_id, previous_status, new_status, comments)
           VALUES($1, $2, $3, 'rejected', $4)`,
          [
            row.id,
            req.auth!.userId,
            row.status,
            `Liberación de cupo por inactividad documental mayor a ${inactiveHours} horas`
          ]
        );
      }

      await client.query("COMMIT");
      return res.json({
        success: true,
        inactiveHours,
        releasedSlots: stale.rowCount || 0
      });
    } catch (err) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  })
);

adminDrivers.post(
  "/applications/:id/reject",
  requireUuidParams("id"),
  asyncHandler(async (req, res) => {
    const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
    if (!reason) return res.status(400).json({ error: "El motivo de rechazo es obligatorio" });
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const app = await client.query("SELECT user_id, status FROM driver_applications WHERE id=$1 FOR UPDATE", [
        req.params.id
      ]);
      if (!app.rowCount) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Solicitud no encontrada" });
      }
      if (["authorized", "suspended"].includes(app.rows[0].status)) {
        await client.query("ROLLBACK");
        return res.status(409).json({ error: "La solicitud no admite cambios" });
      }
      await client.query(
        `UPDATE driver_applications
         SET status='rejected', reviewed_at=NOW(), reviewed_by=$2, rejection_reason=$3, updated_at=NOW()
         WHERE id=$1`,
        [req.params.id, req.auth!.userId, reason]
      );
      await client.query(
        `UPDATE auth_phone_identities
         SET is_active = FALSE
         WHERE user_id = $1 AND role = 'driver'`,
        [app.rows[0].user_id]
      );
      await client.query(
        `INSERT INTO driver_approval_history(application_id, administrator_id, previous_status, new_status, comments)
         VALUES($1, $2, $3, 'rejected', $4)`,
        [req.params.id, req.auth!.userId, app.rows[0].status, reason]
      );
      await client.query("COMMIT");
      return res.json({ success: true, status: "rejected" });
    } catch {
      await client.query("ROLLBACK").catch(() => undefined);
      return res.status(500).json({ error: "No se pudo rechazar la solicitud" });
    } finally {
      client.release();
    }
  })
);

driverDocuments.post(
  "/applications",
  asyncHandler(async (req, res) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const created = await client.query(
        `INSERT INTO driver_applications(user_id, status, submitted_at)
         VALUES($1, 'documentation_incomplete', NOW())
         ON CONFLICT (user_id) DO UPDATE SET user_id = EXCLUDED.user_id
         RETURNING id, status, (xmax = 0) AS inserted`,
        [req.auth!.userId]
      );
      await client.query("COMMIT");
      return res.status(created.rows[0].inserted ? 201 : 200).json({
        applicationId: created.rows[0].id,
        status: created.rows[0].status
      });
    } catch (e: any) {
      await client.query("ROLLBACK").catch(() => undefined);
      if (e?.code === "23514") {
        return res.status(409).json({
          error: `Cupo máximo de ${MAX_REGISTERED_DRIVERS} conductores alcanzado.`,
          capacity: MAX_REGISTERED_DRIVERS
        });
      }
      return res.status(500).json({ error: "No se pudo crear la solicitud" });
    } finally {
      client.release();
    }
  })
);

driverDocuments.get(
  "/applications/mine",
  asyncHandler(async (req, res) => {
    const result = await pool.query(
      `SELECT a.id, a.status, a.is_online, a.availability_updated_at, a.operating_municipality_code,
         cm.name AS operating_municipality_name, cm.state_name AS operating_state_name,
         a.submitted_at, a.rejection_reason,
         COALESCE(json_agg(json_build_object(
           'id', d.id,
           'type', d.document_type,
           'verificationStatus', d.verification_status,
           'uploadedAt', d.uploaded_at
         )) FILTER (WHERE d.id IS NOT NULL), '[]') AS documents
       FROM driver_applications a
       LEFT JOIN coverage_municipalities cm ON cm.inegi_code = a.operating_municipality_code
       LEFT JOIN driver_documents d ON d.application_id = a.id
       WHERE a.user_id = $1
       GROUP BY a.id, cm.name, cm.state_name`,
      [req.auth!.userId]
    );
    if (!result.rowCount) {
      return res.status(404).json({ error: "Aún no tienes una solicitud de conductor" });
    }
    res.setHeader("Cache-Control", "no-store");
    return res.json(result.rows[0]);
  })
);

driverDocuments.post(
  "/applications/:id/documents/:side",
  requireUuidParams("id"),
  upload.single("file"),
  asyncHandler(async (req, res) => {
    const side = req.params.side;
    if (!["front", "back"].includes(side)) {
      return res.status(400).json({ error: "Lado de INE inválido" });
    }
    if (!req.file) {
      return res.status(400).json({ error: "Adjunta una imagen JPG, PNG o HEIC" });
    }
    const actualType = detectImageType(req.file.buffer);
    if (!actualType || actualType !== req.file.mimetype) {
      return res.status(400).json({ error: "El archivo no coincide con un formato de imagen permitido" });
    }

    const app = await pool.query(
      "SELECT id, status FROM driver_applications WHERE id=$1 AND user_id=$2",
      [req.params.id, req.auth!.userId]
    );
    if (!app.rowCount) {
      return res.status(404).json({ error: "Solicitud no encontrada" });
    }
    if (["authorized", "rejected", "suspended"].includes(app.rows[0].status)) {
      return res.status(409).json({ error: "La solicitud no admite cambios" });
    }

    const key = `driver-documents/${req.auth!.userId}/${req.params.id}/${side}/${randomUUID()}`;
    const type = side === "front" ? "ine_front" : "ine_back";
    let uploadedToStorage = false;
    let previousKey: string | null = null;
    const client = await pool.connect();
    try {
      await putPrivateObject(key, req.file.buffer, actualType);
      uploadedToStorage = true;
      await client.query("BEGIN");
      const locked = await client.query(
        "SELECT status FROM driver_applications WHERE id=$1 AND user_id=$2 FOR UPDATE",
        [req.params.id, req.auth!.userId]
      );
      if (!locked.rowCount || ["authorized", "rejected", "suspended"].includes(locked.rows[0].status)) {
        await client.query("ROLLBACK");
        await deletePrivateObject(key).catch(() => undefined);
        return res.status(409).json({ error: "La solicitud ya no admite cambios" });
      }
      const existing = await client.query(
        "SELECT storage_key FROM driver_documents WHERE application_id=$1 AND document_type=$2 FOR UPDATE",
        [req.params.id, type]
      );
      previousKey = existing.rows[0]?.storage_key ?? null;
      await client.query(
        `INSERT INTO driver_documents(application_id, document_type, storage_key, mime_type, file_size_bytes, verification_status)
         VALUES($1, $2, $3, $4, $5, 'pending')
         ON CONFLICT(application_id, document_type) DO UPDATE SET
           storage_key = EXCLUDED.storage_key,
           mime_type = EXCLUDED.mime_type,
           file_size_bytes = EXCLUDED.file_size_bytes,
           verification_status = 'pending',
           uploaded_at = NOW(),
           verified_at = NULL`,
        [req.params.id, type, key, actualType, req.file.size]
      );
      const uploaded = await client.query(
        "SELECT count(*)::int AS total FROM driver_documents WHERE application_id=$1",
        [req.params.id]
      );
      const nextStatus = uploaded.rows[0].total >= 2 ? "pending" : "documentation_incomplete";
      await client.query("UPDATE driver_applications SET status=$2, updated_at=NOW() WHERE id=$1", [
        req.params.id,
        nextStatus
      ]);
      await client.query("COMMIT");
      uploadedToStorage = false;
      if (previousKey && previousKey !== key) {
        await deletePrivateObject(previousKey).catch((error) =>
          logger.error("replaced_ine_cleanup_failed", { err: error })
        );
      }
      return res.status(201).json({
        success: true,
        documentType: type,
        verificationStatus: "pending",
        applicationStatus: nextStatus
      });
    } catch {
      await client.query("ROLLBACK").catch(() => undefined);
      if (uploadedToStorage) {
        await deletePrivateObject(key).catch((error) =>
          logger.error("unregistered_ine_cleanup_failed", { err: error })
        );
      }
      return res.status(500).json({ error: "No se pudo guardar la fotografía" });
    } finally {
      client.release();
    }
  })
);
