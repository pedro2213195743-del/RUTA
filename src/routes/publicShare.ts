import { Router } from "express";
import { createHash } from "node:crypto";
import { pool } from "../db.js";
import { escapeHtml } from "../domain.js";
import { asyncHandler } from "../http.js";
import {
  INITIAL_OPERATING_HUB,
  PUEBLA_MUNICIPALITY_COUNT,
  TLAXCALA_MUNICIPALITY_COUNT,
  TOTAL_COVERAGE_MUNICIPALITY_COUNT,
  searchCoverageMunicipalities
} from "../municipalitiesCatalog.js";

export const publicShare = Router();

publicShare.get(
  "/coverage/municipalities",
  asyncHandler(async (req, res) => {
    const rawState = typeof req.query.state === "string" ? req.query.state.trim() : "all";
    const allowedStates = ["all", "Puebla", "Tlaxcala", "21", "29"] as const;
    if (!allowedStates.includes(rawState as any)) {
      return res.status(400).json({
        error: "Estado no válido. Cobertura autorizada únicamente en Puebla (21) y Tlaxcala (29)."
      });
    }
    const query = typeof req.query.q === "string" ? req.query.q : "";
    const rawLimit = typeof req.query.limit === "string" ? Number(req.query.limit) : 300;
    const limit = Number.isInteger(rawLimit) && rawLimit > 0 && rawLimit <= 300 ? rawLimit : 300;

    const municipalities = searchCoverageMunicipalities({
      query,
      state: rawState as (typeof allowedStates)[number],
      limit
    });

    res.setHeader("Cache-Control", "public, max-age=300");
    return res.json({
      initialHub: INITIAL_OPERATING_HUB,
      counts: {
        puebla: PUEBLA_MUNICIPALITY_COUNT,
        tlaxcala: TLAXCALA_MUNICIPALITY_COUNT,
        total: TOTAL_COVERAGE_MUNICIPALITY_COUNT
      },
      totalMatched: municipalities.length,
      municipalities
    });
  })
);

publicShare.get(
  "/public/trips/:token",
  asyncHandler(async (req, res) => {
    const token = String(req.params.token || "");
    if (!/^[a-f0-9]{64}$/.test(token)) {
      return res.status(404).type("html").send("Enlace no válido o vencido.");
    }
    const hash = createHash("sha256").update(token).digest("hex");
    const result = await pool.query(
      `SELECT s.ride_id, r.status, r.origin_label, r.destination_label, r.created_at, s.expires_at
       FROM ride_share_links s
       JOIN rides r ON r.id = s.ride_id
       WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > NOW()`,
      [hash]
    );
    if (!result.rowCount) {
      return res.status(404).type("html").send("Este enlace venció o fue revocado.");
    }
    const trip = result.rows[0];
    const location = ["accepted", "in_progress"].includes(trip.status)
      ? await pool.query(
          `SELECT latitude, longitude, recorded_at FROM ride_location_updates
           WHERE ride_id = $1
             AND user_id = (SELECT driver_id FROM rides WHERE id = $1)
             AND recorded_at > NOW() - INTERVAL '15 seconds'
           ORDER BY recorded_at DESC LIMIT 1`,
          [trip.ride_id]
        )
      : { rows: [] };
    const loc = location.rows[0];
    const status =
      (
        {
          available: "Buscando conductor",
          accepted: "Conductor asignado",
          in_progress: "Viaje en curso",
          completed: "Viaje completado",
          cancelled: "Viaje cancelado"
        } as Record<string, string>
      )[trip.status] || "Estado del viaje";

    const map = loc
      ? `<p><a href="https://www.google.com/maps?q=${encodeURIComponent(`${loc.latitude},${loc.longitude}`)}" target="_blank" rel="noopener noreferrer">Ver ubicación reciente de la unidad en Google Maps</a></p><small>Actualizada: ${escapeHtml(new Date(loc.recorded_at).toLocaleString("es-MX"))}</small>`
      : "<p>La ubicación de la unidad aparecerá cuando el conductor comparta su GPS activo.</p>";

    res.setHeader("Cache-Control", "no-store, max-age=0");
    res.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive");
    res.setHeader("Referrer-Policy", "no-referrer");
    return res
      .status(200)
      .type("html")
      .send(
        `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="20"><title>Seguimiento de viaje · RUTA</title><style>body{font-family:system-ui,-apple-system,sans-serif;background:#f3f7fc;color:#17324d;margin:0;padding:24px}.card{max-width:520px;margin:6vh auto;background:white;border-radius:18px;padding:26px;box-shadow:0 8px 30px #17324d18}h1{color:#1769aa;margin-top:0;font-size:22px}h3{margin:16px 0 4px;font-size:13px;text-transform:uppercase;color:#64748b;letter-spacing:.5px}p{margin:4px 0 12px;line-height:1.5}small{color:#64748b;display:block;line-height:1.5}hr{border:0;border-top:1px solid #e2e8f0;margin:18px 0}.pill{display:inline-block;background:#e7f2ff;color:#1769aa;border-radius:20px;padding:7px 12px;font-weight:700;font-size:13px}a{color:#1769aa;font-weight:700}</style></head><body><main class="card"><h1>RUTA · Seguimiento compartido</h1><span class="pill">${escapeHtml(status)}</span><h3>Origen</h3><p>${escapeHtml(trip.origin_label)}</p><h3>Destino</h3><p>${escapeHtml(trip.destination_label)}</p>${map}<hr><small>Este enlace es temporal y muestra únicamente el estado del viaje y la ubicación reciente de la unidad. No comparte nombres ni teléfonos. Vence: ${escapeHtml(new Date(trip.expires_at).toLocaleString("es-MX"))}. La página se actualiza cada 20 segundos.</small></main></body></html>`
      );
  })
);
