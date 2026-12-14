import { createHash, randomBytes } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { pool } from "../db.js";
import { env } from "../config.js";
import {
  MAX_PASSENGERS_PER_VEHICLE,
  SAN_BERNABE_TEMOXTITLA_CENTER,
  TARIFF_MXN_PER_KM,
  isValidMexicoCoordinate,
  priceForMeters,
  separationMetersBetweenPoints
} from "../domain.js";
import { asyncHandler, requireUuidParams } from "../http.js";
import { logger } from "../logger.js";
import { notifyUser } from "../notifications.js";

export const mobility = Router();

const GOOGLE_TIMEOUT_MS = 10_000;
const PUEBLA_TLAXCALA_BIAS_RADIUS_METERS = 45_000.0;

const mexicoPointSchema = z
  .object({
    latitude: z.number().finite(),
    longitude: z.number().finite()
  })
  .refine((pt) => isValidMexicoCoordinate(pt.latitude, pt.longitude), {
    message: "Las coordenadas deben ser válidas y ubicarse dentro de México"
  });

const quoteSchema = z.object({
  origin: mexicoPointSchema,
  destination: mexicoPointSchema,
  originLabel: z.string().trim().min(2).max(250),
  destinationLabel: z.string().trim().min(2).max(250)
});

function resolveBiasCenter(bias?: { latitude: number; longitude: number }) {
  if (bias && isValidMexicoCoordinate(bias.latitude, bias.longitude)) {
    return { latitude: bias.latitude, longitude: bias.longitude };
  }
  return SAN_BERNABE_TEMOXTITLA_CENTER;
}

function parseDurationSeconds(rawDuration: unknown): number | null {
  if (typeof rawDuration !== "string") return null;
  const match = /^(\d+(?:\.\d+)?)s$/.exec(rawDuration.trim());
  if (!match) return null;
  const secs = Math.round(Number(match[1]));
  return Number.isFinite(secs) && secs >= 0 ? secs : null;
}

async function googleFetch(
  url: string,
  options: { method?: "GET" | "POST"; body?: unknown; fieldMask?: string } = {}
) {
  if (!env.GOOGLE_MAPS_API_KEY || !env.GOOGLE_MAPS_API_KEY.trim()) {
    throw new Error("GOOGLE_MAPS_API_KEY_NOT_CONFIGURED");
  }
  const method = options.method || "POST";
  const headers: Record<string, string> = {
    "X-Goog-Api-Key": env.GOOGLE_MAPS_API_KEY.trim()
  };
  if (options.fieldMask) {
    headers["X-Goog-FieldMask"] = options.fieldMask;
  }
  if (method === "POST") {
    headers["Content-Type"] = "application/json";
  }
  const response = await fetch(url, {
    method,
    headers,
    body: method === "POST" ? JSON.stringify(options.body ?? {}) : undefined,
    signal: AbortSignal.timeout(GOOGLE_TIMEOUT_MS)
  });
  const data = (await response.json().catch(() => ({}))) as any;
  if (!response.ok) {
    throw new Error(data?.error?.message || "Google Maps Platform rechazó la consulta");
  }
  return data;
}

// 1. Google Places API (New) — Autocompletado de direcciones, calles con número y establecimientos
const autocompleteSchema = z.object({
  input: z.string().trim().min(2).max(180),
  sessionToken: z.string().uuid().optional(),
  bias: mexicoPointSchema.optional()
});

mobility.post(
  "/places/autocomplete",
  asyncHandler(async (req, res) => {
    const parsed = autocompleteSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Ingresa al menos 2 caracteres para autocompletar." });
    }
    const center = resolveBiasCenter(parsed.data.bias);
    try {
      const base = env.GOOGLE_PLACES_BASE_URL.replace(/\/$/, "");
      const payload: Record<string, unknown> = {
        input: parsed.data.input,
        languageCode: "es",
        regionCode: "MX",
        includedRegionCodes: ["mx"],
        locationBias: {
          circle: {
            center,
            radius: PUEBLA_TLAXCALA_BIAS_RADIUS_METERS
          }
        }
      };
      if (parsed.data.sessionToken) {
        payload.sessionToken = parsed.data.sessionToken;
      }

      const data = await googleFetch(`${base}/v1/places:autocomplete`, {
        method: "POST",
        body: payload,
        fieldMask:
          "suggestions.placePrediction.placeId,suggestions.placePrediction.text,suggestions.placePrediction.structuredFormat,suggestions.placePrediction.types,suggestions.placePrediction.distanceMeters"
      });

      const suggestions = (data.suggestions || [])
        .map((item: any) => item?.placePrediction)
        .filter((pred: any) => typeof pred?.placeId === "string" && pred.placeId.length >= 4)
        .map((pred: any) => {
          const mainText =
            pred.structuredFormat?.mainText?.text ||
            pred.text?.text?.split(",")[0]?.trim() ||
            "Ubicación";
          const secondaryText =
            pred.structuredFormat?.secondaryText?.text ||
            pred.text?.text ||
            "";
          const fullText =
            pred.text?.text ||
            [mainText, secondaryText].filter(Boolean).join(", ");
          return {
            placeId: pred.placeId,
            mainText,
            secondaryText,
            fullText,
            types: Array.isArray(pred.types) ? pred.types : [],
            distanceMeters:
              typeof pred.distanceMeters === "number" ? pred.distanceMeters : null
          };
        });

      return res.json({ suggestions });
    } catch (e: any) {
      const missingKey = e?.message === "GOOGLE_MAPS_API_KEY_NOT_CONFIGURED";
      if (!missingKey) {
        logger.error("google_places_autocomplete_failed", { err: e });
      }
      return res.status(missingKey ? 503 : 502).json({
        error: missingKey
          ? "Falta configurar GOOGLE_MAPS_API_KEY en el servidor."
          : "No fue posible obtener sugerencias de direcciones."
      });
    }
  })
);

// 2. Google Places API (New) — Selección precisa de ubicación por placeId (coordenadas exactas de calle/número o comercio)
mobility.get(
  "/places/:placeId",
  asyncHandler(async (req, res) => {
    const placeId = String(req.params.placeId || "").trim();
    if (!/^[A-Za-z0-9_-]{4,240}$/.test(placeId)) {
      return res.status(400).json({ error: "Identificador de lugar inválido." });
    }
    const sessionToken =
      typeof req.query.sessionToken === "string" &&
      /^[0-9a-f-]{36}$/i.test(req.query.sessionToken)
        ? req.query.sessionToken
        : "";

    try {
      const base = env.GOOGLE_PLACES_BASE_URL.replace(/\/$/, "");
      const qs = new URLSearchParams({
        languageCode: "es",
        regionCode: "MX"
      });
      if (sessionToken) qs.set("sessionToken", sessionToken);

      const data = await googleFetch(
        `${base}/v1/places/${encodeURIComponent(placeId)}?${qs.toString()}`,
        {
          method: "GET",
          fieldMask:
            "id,displayName,formattedAddress,shortFormattedAddress,location,types"
        }
      );

      const lat = data?.location?.latitude;
      const lng = data?.location?.longitude;
      if (!isValidMexicoCoordinate(lat, lng)) {
        return res.status(422).json({
          error: "La ubicación seleccionada no cuenta con coordenadas válidas en México."
        });
      }

      const name = data.displayName?.text || data.shortFormattedAddress || data.formattedAddress || "";
      const address = data.formattedAddress || data.shortFormattedAddress || name;

      return res.json({
        place: {
          placeId: data.id || placeId,
          name,
          address,
          location: { latitude: lat, longitude: lng },
          types: Array.isArray(data.types) ? data.types : []
        }
      });
    } catch (e: any) {
      const missingKey = e?.message === "GOOGLE_MAPS_API_KEY_NOT_CONFIGURED";
      if (!missingKey) {
        logger.error("google_place_details_failed", { err: e });
      }
      return res.status(missingKey ? 503 : 502).json({
        error: missingKey
          ? "Falta configurar GOOGLE_MAPS_API_KEY en el servidor."
          : "No se pudieron obtener las coordenadas exactas del lugar."
      });
    }
  })
);

// 3. Google Places API (New) — Búsqueda directa de establecimientos y calle + número
const searchPlacesSchema = z.object({
  query: z.string().trim().min(2).max(180),
  bias: mexicoPointSchema.optional()
});

mobility.post(
  "/places/search",
  asyncHandler(async (req, res) => {
    const q = searchPlacesSchema.safeParse(req.body);
    if (!q.success) return res.status(400).json({ error: "Escribe una calle, número o establecimiento válido." });
    const center = resolveBiasCenter(q.data.bias);
    try {
      const base = env.GOOGLE_PLACES_BASE_URL.replace(/\/$/, "");
      const data = await googleFetch(`${base}/v1/places:searchText`, {
        method: "POST",
        body: {
          textQuery: q.data.query,
          languageCode: "es",
          regionCode: "MX",
          locationBias: {
            circle: {
              center,
              radius: PUEBLA_TLAXCALA_BIAS_RADIUS_METERS
            }
          }
        },
        fieldMask:
          "places.id,places.displayName,places.formattedAddress,places.shortFormattedAddress,places.location,places.types"
      });
      return res.json({
        places: (data.places || [])
          .filter((p: any) =>
            isValidMexicoCoordinate(p.location?.latitude, p.location?.longitude)
          )
          .map((p: any) => ({
            placeId: p.id,
            name: p.displayName?.text || p.shortFormattedAddress || p.formattedAddress || "",
            address: p.formattedAddress || p.shortFormattedAddress || "",
            location: {
              latitude: p.location.latitude,
              longitude: p.location.longitude
            },
            types: p.types || []
          }))
      });
    } catch (e: any) {
      const missingKey = e?.message === "GOOGLE_MAPS_API_KEY_NOT_CONFIGURED";
      if (!missingKey) {
        logger.error("google_places_search_failed", { err: e });
      }
      return res.status(missingKey ? 503 : 502).json({
        error: missingKey
          ? "Falta configurar GOOGLE_MAPS_API_KEY en el servidor."
          : "No se pudo buscar la dirección o establecimiento."
      });
    }
  })
);

// 4. Geocodificación inversa para ubicación GPS y selección manual en mapa
mobility.post(
  "/places/reverse",
  asyncHandler(async (req, res) => {
    const parsed = mexicoPointSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Coordenadas fuera de cobertura en México." });
    }
    const { latitude, longitude } = parsed.data;
    const fallbackLabel = `Ubicación seleccionada (${latitude.toFixed(5)}, ${longitude.toFixed(5)})`;

    if (!env.GOOGLE_MAPS_API_KEY || !env.GOOGLE_MAPS_API_KEY.trim()) {
      return res.json({
        label: fallbackLabel,
        formattedAddress: fallbackLabel,
        location: { latitude, longitude },
        source: "coordinates"
      });
    }

    try {
      const base = env.GOOGLE_GEOCODE_BASE_URL.replace(/\/$/, "");
      const qs = new URLSearchParams({
        latlng: `${latitude},${longitude}`,
        language: "es",
        region: "mx",
        key: env.GOOGLE_MAPS_API_KEY.trim()
      });
      const response = await fetch(`${base}/maps/api/geocode/json?${qs.toString()}`, {
        method: "GET",
        signal: AbortSignal.timeout(GOOGLE_TIMEOUT_MS)
      });
      const data = (await response.json().catch(() => ({}))) as any;
      const first = Array.isArray(data?.results) ? data.results[0] : null;
      const formatted = typeof first?.formatted_address === "string" ? first.formatted_address.trim() : "";
      if (response.ok && formatted) {
        return res.json({
          label: formatted,
          formattedAddress: formatted,
          location: { latitude, longitude },
          source: "google_geocoding"
        });
      }
      return res.json({
        label: fallbackLabel,
        formattedAddress: fallbackLabel,
        location: { latitude, longitude },
        source: "coordinates"
      });
    } catch {
      return res.json({
        label: fallbackLabel,
        formattedAddress: fallbackLabel,
        location: { latitude, longitude },
        source: "coordinates"
      });
    }
  })
);

// 5. Google Routes API — Distancia real en metros por carretera, tiempo, rutas alternativas y validación estricta
mobility.post(
  "/routes/quote",
  asyncHandler(async (req, res) => {
    if (req.auth?.role !== "passenger") {
      return res.status(403).json({ error: "Solo una cuenta de pasajero puede cotizar viajes." });
    }
    const parsed = quoteSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || "Selecciona un origen y destino válidos en México."
      });
    }

    const separationMeters = separationMetersBetweenPoints(
      parsed.data.origin.latitude,
      parsed.data.origin.longitude,
      parsed.data.destination.latitude,
      parsed.data.destination.longitude
    );
    if (separationMeters < 25) {
      return res.status(400).json({
        error: "El punto de partida y el destino son demasiado cercanos (mínimo 25 metros)."
      });
    }

    try {
      const base = env.GOOGLE_ROUTES_BASE_URL.replace(/\/$/, "");
      const data = await googleFetch(`${base}/directions/v2:computeRoutes`, {
        method: "POST",
        body: {
          origin: {
            location: {
              latLng: {
                latitude: parsed.data.origin.latitude,
                longitude: parsed.data.origin.longitude
              }
            }
          },
          destination: {
            location: {
              latLng: {
                latitude: parsed.data.destination.latitude,
                longitude: parsed.data.destination.longitude
              }
            }
          },
          travelMode: "DRIVE",
          routingPreference: "TRAFFIC_AWARE",
          computeAlternativeRoutes: true,
          languageCode: "es",
          units: "METRIC"
        },
        fieldMask:
          "routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline,routes.routeLabels,routes.description"
      });

      const validRoutes = (data.routes || []).filter(
        (r: any) =>
          Number.isInteger(r.distanceMeters) &&
          r.distanceMeters > 0 &&
          typeof r.polyline?.encodedPolyline === "string" &&
          r.polyline.encodedPolyline.trim().length > 0
      );
      if (!validRoutes.length) {
        return res.status(422).json({
          error:
            "Google Routes no devolvió una ruta válida por carretera entre origen y destino. No se generó cotización."
        });
      }

      const routes = [];
      for (let index = 0; index < validRoutes.length; index++) {
        const r = validRoutes[index];
        const quotedPrice = priceForMeters(r.distanceMeters);
        const saved = await pool.query(
          `INSERT INTO route_quotes(user_id, origin_label, destination_label, origin_lat, origin_lng,
             destination_lat, destination_lng, route_polyline, route_meters, price_mxn, expires_at)
           VALUES($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW() + INTERVAL '10 minutes')
           RETURNING id, expires_at`,
          [
            req.auth!.userId,
            parsed.data.originLabel,
            parsed.data.destinationLabel,
            parsed.data.origin.latitude,
            parsed.data.origin.longitude,
            parsed.data.destination.latitude,
            parsed.data.destination.longitude,
            r.polyline.encodedPolyline,
            r.distanceMeters,
            quotedPrice
          ]
        );
        routes.push({
          quoteId: saved.rows[0].id,
          expiresAt: saved.rows[0].expires_at,
          routeIndex: index,
          routeLabels: Array.isArray(r.routeLabels) ? r.routeLabels : [],
          description: typeof r.description === "string" ? r.description : null,
          distanceMeters: r.distanceMeters,
          distanceKm: r.distanceMeters / 1000,
          duration: r.duration || null,
          durationSeconds: parseDurationSeconds(r.duration),
          encodedPolyline: r.polyline.encodedPolyline,
          priceMxn: quotedPrice,
          tariffMxnPerKm: TARIFF_MXN_PER_KM
        });
      }
      return res.json({
        routes,
        tariffMxnPerKm: TARIFF_MXN_PER_KM,
        pricingRule: "round(metros * 0.015, 2)",
        priceFrozenAfterAcceptance: true
      });
    } catch (e: any) {
      const missingKey = e?.message === "GOOGLE_MAPS_API_KEY_NOT_CONFIGURED";
      if (!missingKey) {
        logger.error("google_routes_quote_failed", { err: e });
      }
      return res.status(missingKey ? 503 : 502).json({
        error: missingKey
          ? "Falta configurar GOOGLE_MAPS_API_KEY en el servidor."
          : "No se pudo calcular la ruta real por carretera."
      });
    }
  })
);

async function notifyUserSafely(
  userId: string,
  title: string,
  body: string,
  data: Record<string, string>
) {
  try {
    await notifyUser(userId, title, body, data);
  } catch (error) {
    logger.error("ride_notification_failed", { err: error, event: data.event });
  }
}

async function notifyRidePassengerSafely(
  rideId: string,
  title: string,
  body: string,
  event: string
) {
  try {
    const passenger = await pool.query("SELECT passenger_id FROM rides WHERE id=$1", [rideId]);
    if (passenger.rowCount) {
      await notifyUserSafely(passenger.rows[0].passenger_id, title, body, { rideId, event });
    }
  } catch (error) {
    logger.error("passenger_notification_lookup_failed", { err: error, rideId, event });
  }
}

async function notifyDrivers(title: string, body: string, data: Record<string, string>) {
  try {
    const drivers = await pool.query(
      "SELECT user_id FROM driver_applications WHERE status='authorized'"
    );
    await Promise.all(drivers.rows.map((r: any) => notifyUser(r.user_id, title, body, data)));
  } catch (error) {
    logger.error("driver_broadcast_failed", { err: error });
  }
}

const rideSchema = z.object({
  quoteId: z.string().uuid(),
  passengerCount: z.number().int().min(1).max(MAX_PASSENGERS_PER_VEHICLE)
});

mobility.post(
  "/rides",
  asyncHandler(async (req, res) => {
    if (req.auth?.role !== "passenger") {
      return res.status(403).json({ error: "Solo una cuenta de pasajero puede solicitar viajes." });
    }
    const parsed = rideSchema.safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json({ error: "Cotización o cantidad de pasajeros inválida. Máximo 5 pasajeros." });
    }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1)::bigint)", [
        `${req.auth!.userId}:passenger_ride`
      ]);
      const existingActive = await client.query(
        `SELECT id, status FROM rides
         WHERE passenger_id=$1 AND status IN ('available','accepted','in_progress')
         ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
        [req.auth!.userId]
      );
      if (existingActive.rowCount) {
        await client.query("ROLLBACK");
        return res.status(409).json({
          error: "Ya tienes un viaje activo o en espera de conductor.",
          activeRideId: existingActive.rows[0].id
        });
      }

      const quote = await client.query(
        "SELECT * FROM route_quotes WHERE id=$1 AND user_id=$2 AND expires_at>NOW() FOR UPDATE",
        [parsed.data.quoteId, req.auth!.userId]
      );
      if (!quote.rowCount) {
        await client.query("ROLLBACK");
        return res.status(409).json({
          error: "La cotización venció o no corresponde a tu cuenta. Calcula una nueva ruta."
        });
      }
      const q = quote.rows[0];
      const result = await client.query(
        `INSERT INTO rides(passenger_id, origin_label, destination_label, origin_lat, origin_lng,
           destination_lat, destination_lng, route_polyline, route_meters, quoted_price_mxn, passenger_count)
         VALUES($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         RETURNING id, status, origin_label, destination_label, origin_lat, origin_lng, destination_lat, destination_lng, route_polyline, route_meters, quoted_price_mxn, passenger_count, quoted_at`,
        [
          req.auth!.userId,
          q.origin_label,
          q.destination_label,
          q.origin_lat,
          q.origin_lng,
          q.destination_lat,
          q.destination_lng,
          q.route_polyline,
          q.route_meters,
          q.price_mxn,
          parsed.data.passengerCount
        ]
      );
      // Limpia la cotización consumida y cualquier alternativa vencida del mismo usuario.
      await client.query(
        "DELETE FROM route_quotes WHERE user_id=$1 AND (id=$2 OR expires_at<=NOW())",
        [req.auth!.userId, parsed.data.quoteId]
      );
      await client.query("COMMIT");
      const ride = result.rows[0];
      void notifyDrivers("Nuevo viaje disponible", `Servicio hacia ${q.destination_label}`, {
        rideId: String(ride.id),
        event: "ride_available"
      });
      return res.status(201).json(ride);
    } catch {
      await client.query("ROLLBACK").catch(() => undefined);
      return res.status(500).json({ error: "No se pudo crear el viaje" });
    } finally {
      client.release();
    }
  })
);

// Recuperación del viaje activo del pasajero desde servidor (incluso en otro dispositivo o tras limpiar sesión).
mobility.get(
  "/passenger/rides/active",
  asyncHandler(async (req, res) => {
    if (req.auth?.role !== "passenger") {
      return res.status(403).json({ error: "Solo el pasajero puede consultar su viaje activo." });
    }
    const result = await pool.query(
      `SELECT r.id, r.status, r.origin_label, r.destination_label,
         r.origin_lat, r.origin_lng, r.destination_lat, r.destination_lng,
         r.route_meters, r.route_polyline,
         r.quoted_price_mxn, r.passenger_count, r.created_at, r.accepted_at, r.started_at,
         r.completed_at, r.driver_arrived_at
       FROM rides r
       WHERE r.passenger_id = $1 AND (
         r.status IN ('available', 'accepted', 'in_progress') OR
         (r.status = 'completed'
           AND r.completed_at > NOW() - INTERVAL '2 hours'
           AND NOT EXISTS (
             SELECT 1 FROM ride_ratings rr WHERE rr.ride_id = r.id AND rr.rater_id = $1
           ))
       )
       ORDER BY CASE WHEN r.status IN ('available', 'accepted', 'in_progress') THEN 0 ELSE 1 END,
                r.created_at DESC
       LIMIT 1`,
      [req.auth.userId]
    );
    res.setHeader("Cache-Control", "no-store");
    return res.json({ ride: result.rows[0] || null });
  })
);

mobility.get(
  "/driver/rides/available",
  asyncHandler(async (req, res) => {
    if (req.auth?.role !== "driver") {
      return res.status(403).json({ error: "Acceso exclusivo para conductores" });
    }
    const authorized = await pool.query(
      "SELECT 1 FROM driver_applications WHERE user_id=$1 AND status='authorized'",
      [req.auth!.userId]
    );
    if (!authorized.rowCount) {
      return res
        .status(403)
        .json({ error: "Tu expediente aún no está autorizado para consultar o recibir viajes." });
    }
    const result = await pool.query(
      `SELECT id, origin_label, destination_label, origin_lat, origin_lng, destination_lat, destination_lng,
         route_meters, route_polyline, quoted_price_mxn, passenger_count, created_at
       FROM rides WHERE status='available' ORDER BY created_at ASC LIMIT 100`
    );
    res.setHeader("Cache-Control", "no-store");
    return res.json({ rides: result.rows });
  })
);

mobility.get(
  "/driver/rides/mine",
  asyncHandler(async (req, res) => {
    if (req.auth?.role !== "driver") {
      return res.status(403).json({ error: "Acceso exclusivo para conductores" });
    }
    const authorized = await pool.query(
      "SELECT 1 FROM driver_applications WHERE user_id=$1 AND status='authorized'",
      [req.auth!.userId]
    );
    if (!authorized.rowCount) {
      return res.status(403).json({ error: "Tu expediente aún no está autorizado." });
    }
    const result = await pool.query(
      `SELECT r.id, r.status, r.origin_label, r.destination_label,
         r.origin_lat, r.origin_lng, r.destination_lat, r.destination_lng,
         r.route_meters, r.route_polyline, r.quoted_price_mxn,
         r.passenger_count, r.created_at, r.accepted_at, r.started_at, r.driver_arrived_at, r.completed_at
       FROM rides r
       WHERE r.driver_id=$1 AND (
         r.status IN ('accepted','in_progress') OR
         (r.status='completed' AND NOT EXISTS (
           SELECT 1 FROM ride_ratings rr WHERE rr.ride_id=r.id AND rr.rater_id=$1
         ))
       )
       ORDER BY CASE WHEN r.status IN ('accepted','in_progress') THEN 0 ELSE 1 END,
                r.accepted_at DESC
       LIMIT 1`,
      [req.auth!.userId]
    );
    res.setHeader("Cache-Control", "no-store");
    return res.json({ ride: result.rows[0] || null });
  })
);

mobility.post(
  "/driver/rides/:id/accept",
  requireUuidParams("id"),
  asyncHandler(async (req, res) => {
    if (req.auth?.role !== "driver") {
      return res.status(403).json({ error: "Acceso exclusivo para conductores" });
    }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const driver = await client.query(
        "SELECT status FROM driver_applications WHERE user_id=$1 FOR UPDATE",
        [req.auth!.userId]
      );
      if (!driver.rowCount || driver.rows[0].status !== "authorized") {
        await client.query("ROLLBACK");
        return res
          .status(403)
          .json({ error: "Tu cuenta todavía no está autorizada para recibir viajes." });
      }
      const active = await client.query(
        "SELECT id FROM rides WHERE driver_id=$1 AND status IN ('accepted','in_progress') LIMIT 1 FOR UPDATE",
        [req.auth!.userId]
      );
      if (active.rowCount) {
        await client.query("ROLLBACK");
        return res
          .status(409)
          .json({ error: "Ya tienes un viaje activo. Finalízalo antes de aceptar otro." });
      }
      const accepted = await client.query(
        `UPDATE rides
         SET status='accepted', driver_id=$2, accepted_at=NOW(), updated_at=NOW()
         WHERE id=$1 AND status='available'
         RETURNING id, status, origin_label, destination_label, origin_lat, origin_lng, destination_lat, destination_lng, route_polyline, route_meters, quoted_price_mxn, passenger_count, accepted_at`,
        [req.params.id, req.auth!.userId]
      );
      if (!accepted.rowCount) {
        await client.query("ROLLBACK");
        return res
          .status(409)
          .json({ error: "Este viaje ya fue aceptado por otro conductor o ya no está disponible." });
      }
      await client.query("COMMIT");
      await notifyRidePassengerSafely(
        String(req.params.id),
        "Conductor asignado",
        "Un conductor aceptó tu solicitud.",
        "ride_accepted"
      );
      return res.json({ success: true, ride: accepted.rows[0], priceFrozen: true });
    } catch (error: any) {
      await client.query("ROLLBACK").catch(() => undefined);
      if (error?.code === "23505" && error?.constraint === "uq_rides_one_active_per_driver") {
        return res
          .status(409)
          .json({ error: "Ya tienes otro viaje activo. Finalízalo antes de aceptar uno nuevo." });
      }
      return res.status(500).json({ error: "No se pudo aceptar el viaje" });
    } finally {
      client.release();
    }
  })
);

mobility.post(
  "/driver/rides/:id/arrived",
  requireUuidParams("id"),
  asyncHandler(async (req, res) => {
    if (req.auth?.role !== "driver") {
      return res.status(403).json({ error: "Acceso exclusivo para conductores" });
    }
    const result = await pool.query(
      `UPDATE rides SET driver_arrived_at=NOW(), updated_at=NOW()
       WHERE id=$1 AND driver_id=$2 AND status='accepted' AND driver_arrived_at IS NULL
       RETURNING id, status, driver_arrived_at`,
      [req.params.id, req.auth!.userId]
    );
    if (!result.rowCount) {
      const existing = await pool.query(
        `SELECT id, status, driver_arrived_at FROM rides
         WHERE id=$1 AND driver_id=$2 AND status='accepted' AND driver_arrived_at IS NOT NULL`,
        [req.params.id, req.auth!.userId]
      );
      if (existing.rowCount) return res.json({ ...existing.rows[0], alreadyRegistered: true });
      return res
        .status(409)
        .json({ error: "El viaje no está asignado a ti o ya inició/cambió de estado." });
    }
    await notifyRidePassengerSafely(
      String(req.params.id),
      "Tu conductor ha llegado",
      "Tu conductor indicó que ya está en el punto de recogida.",
      "driver_arrived"
    );
    return res.json(result.rows[0]);
  })
);

mobility.post(
  "/driver/rides/:id/start",
  requireUuidParams("id"),
  asyncHandler(async (req, res) => {
    if (req.auth?.role !== "driver") {
      return res.status(403).json({ error: "Acceso exclusivo para conductores" });
    }
    const result = await pool.query(
      `UPDATE rides SET status='in_progress', started_at=NOW(), updated_at=NOW()
       WHERE id=$1 AND driver_id=$2 AND status='accepted' AND driver_arrived_at IS NOT NULL
       RETURNING id, status, started_at`,
      [req.params.id, req.auth!.userId]
    );
    if (!result.rowCount) {
      const existing = await pool.query(
        "SELECT id, status, started_at FROM rides WHERE id=$1 AND driver_id=$2 AND status='in_progress'",
        [req.params.id, req.auth!.userId]
      );
      if (existing.rowCount) return res.json({ ...existing.rows[0], alreadyStarted: true });
      return res
        .status(409)
        .json({ error: "Registra primero tu llegada al punto de recogida antes de iniciar el viaje." });
    }
    await notifyRidePassengerSafely(
      String(req.params.id),
      "Tu viaje ha comenzado",
      "Tu conductor inició el viaje.",
      "ride_started"
    );
    return res.json(result.rows[0]);
  })
);

mobility.post(
  "/driver/rides/:id/complete",
  requireUuidParams("id"),
  asyncHandler(async (req, res) => {
    if (req.auth?.role !== "driver") {
      return res.status(403).json({ error: "Acceso exclusivo para conductores" });
    }
    const result = await pool.query(
      `UPDATE rides SET status='completed', completed_at=NOW(), updated_at=NOW()
       WHERE id=$1 AND driver_id=$2 AND status='in_progress'
       RETURNING id, status, completed_at`,
      [req.params.id, req.auth!.userId]
    );
    if (!result.rowCount) {
      const existing = await pool.query(
        "SELECT id, status, completed_at FROM rides WHERE id=$1 AND driver_id=$2 AND status='completed'",
        [req.params.id, req.auth!.userId]
      );
      if (existing.rowCount) return res.json({ ...existing.rows[0], alreadyCompleted: true });
      return res.status(409).json({ error: "El viaje no está en curso o no está asignado a ti." });
    }
    await notifyRidePassengerSafely(
      String(req.params.id),
      "Viaje finalizado",
      "Tu servicio RUTA ha concluido.",
      "ride_completed"
    );
    return res.json(result.rows[0]);
  })
);

mobility.get(
  "/rides/:id",
  requireUuidParams("id"),
  asyncHandler(async (req, res) => {
    if (req.auth?.role !== "passenger") {
      return res.status(403).json({ error: "Solo el pasajero puede consultar este viaje." });
    }
    const result = await pool.query(
      `SELECT id, status, origin_label, destination_label,
         origin_lat, origin_lng, destination_lat, destination_lng,
         route_meters, route_polyline,
         quoted_price_mxn, passenger_count, created_at, accepted_at, started_at, completed_at, driver_arrived_at
       FROM rides WHERE id=$1 AND passenger_id=$2`,
      [req.params.id, req.auth!.userId]
    );
    if (!result.rowCount) return res.status(404).json({ error: "Viaje no encontrado." });
    res.setHeader("Cache-Control", "no-store");
    return res.json(result.rows[0]);
  })
);

mobility.post(
  "/rides/:id/cancel",
  requireUuidParams("id"),
  asyncHandler(async (req, res) => {
    if (req.auth?.role !== "passenger") {
      return res.status(403).json({ error: "Solo el pasajero puede cancelar desde este endpoint." });
    }
    const result = await pool.query(
      `UPDATE rides SET status='cancelled', updated_at=NOW()
       WHERE id=$1 AND passenger_id=$2 AND status='available'
       RETURNING id, status`,
      [req.params.id, req.auth!.userId]
    );
    if (!result.rowCount) {
      const existing = await pool.query(
        "SELECT id, status FROM rides WHERE id=$1 AND passenger_id=$2 AND status='cancelled'",
        [req.params.id, req.auth!.userId]
      );
      if (existing.rowCount) return res.json({ ...existing.rows[0], alreadyCancelled: true });
      return res.status(409).json({
        error: "El viaje ya fue aceptado o no te pertenece. Contacta al conductor/soporte."
      });
    }
    await notifyDrivers("Viaje cancelado", "Un pasajero canceló un servicio disponible.", {
      rideId: String(req.params.id),
      event: "ride_cancelled"
    });
    return res.json(result.rows[0]);
  })
);

const rideRatingSchema = z.object({
  stars: z.number().int().min(1).max(5),
  comment: z.string().trim().max(500).optional().default("")
});

mobility.post(
  "/rides/:id/ratings",
  requireUuidParams("id"),
  asyncHandler(async (req, res) => {
    const parsed = rideRatingSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: "Selecciona una calificación de 1 a 5 estrellas y un comentario de máximo 500 caracteres."
      });
    }
    const ride = await pool.query(
      "SELECT id, passenger_id, driver_id, status FROM rides WHERE id=$1 AND (passenger_id=$2 OR driver_id=$2)",
      [req.params.id, req.auth!.userId]
    );
    if (!ride.rowCount) {
      return res.status(404).json({ error: "Viaje no encontrado o no tienes permiso para calificarlo." });
    }
    const r = ride.rows[0];
    if (r.status !== "completed" || !r.driver_id) {
      return res.status(409).json({ error: "Solo puedes calificar un viaje completado." });
    }
    const isPassenger = req.auth!.userId === r.passenger_id;
    const rateeId = isPassenger ? r.driver_id : r.passenger_id;
    try {
      const saved = await pool.query(
        `INSERT INTO ride_ratings(ride_id, rater_id, ratee_id, stars, comment)
         VALUES($1, $2, $3, $4, $5) RETURNING id, stars, comment, created_at`,
        [req.params.id, req.auth!.userId, rateeId, parsed.data.stars, parsed.data.comment || null]
      );
      const summary = await pool.query(
        "SELECT ROUND(AVG(stars)::numeric, 2) AS average, COUNT(*)::int AS count FROM ride_ratings WHERE ratee_id=$1",
        [rateeId]
      );
      return res.status(201).json({
        rating: saved.rows[0],
        ratedUser: {
          average: Number(summary.rows[0].average || 0),
          count: summary.rows[0].count
        }
      });
    } catch (error: any) {
      if (error?.code === "23505") {
        return res.status(409).json({ error: "Ya enviaste una calificación para este viaje." });
      }
      throw error;
    }
  })
);

mobility.get(
  "/rides/:id/ratings",
  requireUuidParams("id"),
  asyncHandler(async (req, res) => {
    const ride = await pool.query(
      "SELECT id, passenger_id, driver_id, status FROM rides WHERE id=$1 AND (passenger_id=$2 OR driver_id=$2)",
      [req.params.id, req.auth!.userId]
    );
    if (!ride.rowCount) return res.status(404).json({ error: "Viaje no encontrado o sin acceso." });
    const r = ride.rows[0];
    const rateeId = req.auth!.userId === r.passenger_id ? r.driver_id : r.passenger_id;
    const own = await pool.query(
      "SELECT stars, comment, created_at FROM ride_ratings WHERE ride_id=$1 AND rater_id=$2",
      [req.params.id, req.auth!.userId]
    );
    const summary = rateeId
      ? await pool.query(
          "SELECT ROUND(AVG(stars)::numeric, 2) AS average, COUNT(*)::int AS count FROM ride_ratings WHERE ratee_id=$1",
          [rateeId]
        )
      : { rows: [{ average: 0, count: 0 }] };
    return res.json({
      completed: r.status === "completed",
      ratedByMe: !!own.rowCount,
      myRating: own.rows[0] || null,
      rateeAverage: Number(summary.rows[0].average || 0),
      rateeRatingCount: summary.rows[0].count
    });
  })
);

const chatMessageSchema = z.object({ body: z.string().trim().min(1).max(1000) });

mobility.get(
  "/rides/:id/messages",
  requireUuidParams("id"),
  asyncHandler(async (req, res) => {
    const ride = await pool.query(
      "SELECT id, passenger_id, driver_id, status FROM rides WHERE id=$1 AND (passenger_id=$2 OR driver_id=$2)",
      [req.params.id, req.auth!.userId]
    );
    if (!ride.rowCount) return res.status(404).json({ error: "Viaje no encontrado o sin acceso." });
    if (ride.rows[0].status === "cancelled") {
      return res.status(409).json({ error: "El chat de este viaje está cerrado." });
    }
    const messages = await pool.query(
      `SELECT id, sender_id, (sender_id=$2) AS is_mine, body, created_at
       FROM ride_messages WHERE ride_id=$1 ORDER BY created_at DESC, id DESC LIMIT 100`,
      [req.params.id, req.auth!.userId]
    );
    res.setHeader("Cache-Control", "no-store");
    return res.json({ messages: messages.rows.reverse() });
  })
);

mobility.post(
  "/rides/:id/messages",
  requireUuidParams("id"),
  asyncHandler(async (req, res) => {
    const parsed = chatMessageSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "El mensaje debe tener entre 1 y 1000 caracteres." });
    }
    const ride = await pool.query(
      "SELECT id, passenger_id, driver_id, status FROM rides WHERE id=$1 AND (passenger_id=$2 OR driver_id=$2)",
      [req.params.id, req.auth!.userId]
    );
    if (!ride.rowCount) return res.status(404).json({ error: "Viaje no encontrado o sin acceso." });
    if (!ride.rows[0].driver_id || !["accepted", "in_progress"].includes(ride.rows[0].status)) {
      return res.status(409).json({
        error: "El chat estará disponible cuando un conductor acepte el viaje y se cerrará al finalizarlo."
      });
    }
    const recent = await pool.query(
      `SELECT COUNT(*)::int AS total FROM ride_messages
       WHERE ride_id=$1 AND sender_id=$2 AND created_at > NOW() - INTERVAL '10 seconds'`,
      [req.params.id, req.auth!.userId]
    );
    if (recent.rows[0].total >= 5) {
      return res.status(429).json({ error: "Espera unos segundos antes de enviar más mensajes." });
    }
    const saved = await pool.query(
      "INSERT INTO ride_messages(ride_id, sender_id, body) VALUES($1, $2, $3) RETURNING id, sender_id, body, created_at",
      [req.params.id, req.auth!.userId, parsed.data.body]
    );
    const recipient =
      req.auth!.userId === ride.rows[0].passenger_id
        ? ride.rows[0].driver_id
        : ride.rows[0].passenger_id;
    try {
      await notifyUser(recipient, "Nuevo mensaje de tu viaje", "Tienes un mensaje nuevo en RUTA.", {
        rideId: String(req.params.id),
        event: "ride_message"
      });
    } catch (error) {
      console.error("RUTA chat push failed", error);
    }
    return res.status(201).json(saved.rows[0]);
  })
);

mobility.post(
  "/rides/:id/location",
  requireUuidParams("id"),
  asyncHandler(async (req, res) => {
    if (req.auth?.role !== "driver") {
      return res
        .status(403)
        .json({ error: "Solo el conductor asignado puede compartir la ubicación de la unidad." });
    }
    const coords = mexicoPointSchema.safeParse(req.body);
    if (!coords.success) return res.status(400).json({ error: "Coordenadas inválidas" });
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const ride = await client.query(
        `SELECT id FROM rides
         WHERE id=$1 AND driver_id=$2 AND status IN ('accepted','in_progress') FOR UPDATE`,
        [req.params.id, req.auth.userId]
      );
      if (!ride.rowCount) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Viaje activo asignado no encontrado" });
      }
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1)::bigint)", [
        `${req.params.id}:${req.auth.userId}:gps`
      ]);
      const recent = await client.query(
        `SELECT 1 FROM ride_location_updates
         WHERE ride_id=$1 AND user_id=$2 AND recorded_at > NOW() - INTERVAL '3 seconds' LIMIT 1`,
        [req.params.id, req.auth.userId]
      );
      if (recent.rowCount) {
        await client.query("ROLLBACK");
        return res.status(429).json({ error: "Actualiza tu ubicación cada 3 segundos como máximo." });
      }
      await client.query(
        "INSERT INTO ride_location_updates(ride_id, user_id, latitude, longitude) VALUES($1, $2, $3, $4)",
        [req.params.id, req.auth.userId, coords.data.latitude, coords.data.longitude]
      );
      await client.query("COMMIT");
      return res.status(201).json({ success: true });
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  })
);

mobility.get(
  "/rides/:id/location",
  requireUuidParams("id"),
  asyncHandler(async (req, res) => {
    if (req.auth?.role !== "passenger") {
      return res
        .status(403)
        .json({ error: "La ubicación de la unidad solo está disponible para el pasajero del viaje." });
    }
    const result = await pool.query(
      `SELECT l.user_id, l.latitude, l.longitude, l.recorded_at
       FROM rides r
       LEFT JOIN LATERAL (
         SELECT user_id, latitude, longitude, recorded_at FROM ride_location_updates
         WHERE ride_id=r.id AND user_id=r.driver_id AND recorded_at > NOW() - INTERVAL '15 seconds'
         ORDER BY recorded_at DESC LIMIT 1
       ) l ON TRUE
       WHERE r.id=$1 AND r.passenger_id=$2 AND r.status IN ('accepted','in_progress')`,
      [req.params.id, req.auth.userId]
    );
    if (!result.rowCount) return res.status(404).json({ error: "Viaje activo no encontrado" });
    const row = result.rows[0];
    res.setHeader("Cache-Control", "no-store");
    return res.json({
      location: row.user_id
        ? { latitude: row.latitude, longitude: row.longitude, recorded_at: row.recorded_at }
        : null
    });
  })
);

const optionalCoords = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180)
});
const sosSchema = z.object({ location: optionalCoords.optional() });
const incidentSchema = z.object({
  category: z.enum(["safety", "conduct", "vehicle", "payment", "route", "other"]),
  description: z.string().trim().min(10).max(2000)
});

async function getRideParticipant(rideId: string, userId: string) {
  return pool.query(
    "SELECT id, passenger_id, driver_id, status FROM rides WHERE id=$1 AND (passenger_id=$2 OR driver_id=$2)",
    [rideId, userId]
  );
}

async function notifySafetyRecipients(
  recipients: string[],
  title: string,
  body: string,
  data: Record<string, string>
) {
  const results = await Promise.allSettled(
    recipients.map((userId) => notifyUser(userId, title, body, data))
  );
  const failures = results.filter((result) => result.status === "rejected").length;
  if (failures) console.error(`RUTA safety notification failures: ${failures}/${results.length}`);
}

mobility.post(
  "/rides/:id/sos",
  requireUuidParams("id"),
  asyncHandler(async (req, res) => {
    const parsed = sosSchema.safeParse(req.body || {});
    if (!parsed.success) return res.status(400).json({ error: "La ubicación enviada no es válida." });
    const ride = await getRideParticipant(req.params.id, req.auth!.userId);
    if (!ride.rowCount) return res.status(404).json({ error: "Viaje no encontrado o sin acceso." });
    if (!["accepted", "in_progress"].includes(ride.rows[0].status)) {
      return res
        .status(409)
        .json({ error: "La alerta SOS solo está disponible durante un viaje activo." });
    }
    const client = await pool.connect();
    let saved;
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1)::bigint)", [
        `${req.params.id}:${req.auth!.userId}:sos`
      ]);
      const recent = await client.query(
        "SELECT id FROM ride_sos_alerts WHERE ride_id=$1 AND user_id=$2 AND created_at > NOW() - INTERVAL '30 seconds' LIMIT 1",
        [req.params.id, req.auth!.userId]
      );
      if (recent.rowCount) {
        await client.query("ROLLBACK");
        return res.status(429).json({
          error: "Ya registramos una alerta reciente. Si estás en peligro inmediato, llama al 911."
        });
      }
      const loc = parsed.data.location;
      saved = await client.query(
        `INSERT INTO ride_sos_alerts(ride_id, user_id, latitude, longitude)
         VALUES($1, $2, $3, $4) RETURNING id, created_at`,
        [req.params.id, req.auth!.userId, loc?.latitude ?? null, loc?.longitude ?? null]
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
    const r = ride.rows[0];
    const other = req.auth!.userId === r.passenger_id ? r.driver_id : r.passenger_id;
    try {
      const admins = await pool.query(
        "SELECT user_id FROM auth_phone_identities WHERE role='admin' AND is_active=TRUE"
      );
      const recipients = [...(other ? [other] : []), ...admins.rows.map((a: any) => a.user_id)];
      await notifySafetyRecipients(
        [...new Set(recipients)],
        "Alerta SOS en RUTA",
        "Se registró una alerta de seguridad en un viaje activo. Si hay peligro inmediato, llama al 911.",
        { rideId: String(req.params.id), event: "ride_sos" }
      );
    } catch (error) {
      console.error("RUTA SOS saved; recipient lookup failed", error);
    }
    return res.status(201).json({
      success: true,
      alert: saved.rows[0],
      message:
        "RUTA registró tu alerta. Si estás en peligro inmediato, llama al 911. RUTA no contacta automáticamente a los servicios de emergencia."
    });
  })
);

mobility.post(
  "/rides/:id/incidents",
  requireUuidParams("id"),
  asyncHandler(async (req, res) => {
    const parsed = incidentSchema.safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json({ error: "Selecciona una categoría y describe el incidente (10 a 2000 caracteres)." });
    }
    const ride = await getRideParticipant(req.params.id, req.auth!.userId);
    if (!ride.rowCount) return res.status(404).json({ error: "Viaje no encontrado o sin acceso." });
    const saved = await pool.query(
      `INSERT INTO ride_incidents(ride_id, reporter_id, category, description)
       VALUES($1, $2, $3, $4) RETURNING id, status, created_at`,
      [req.params.id, req.auth!.userId, parsed.data.category, parsed.data.description]
    );
    try {
      const admins = await pool.query(
        "SELECT user_id FROM auth_phone_identities WHERE role='admin' AND is_active=TRUE"
      );
      await notifySafetyRecipients(
        admins.rows.map((a: any) => a.user_id),
        "Nuevo reporte de incidente RUTA",
        "Hay un reporte nuevo vinculado a un viaje.",
        {
          rideId: String(req.params.id),
          incidentId: String(saved.rows[0].id),
          event: "ride_incident"
        }
      );
    } catch (error) {
      console.error("RUTA incident saved; recipient lookup failed", error);
    }
    return res
      .status(201)
      .json({ incident: saved.rows[0], message: "Tu reporte quedó registrado para revisión." });
  })
);

mobility.post(
  "/rides/:id/share",
  requireUuidParams("id"),
  asyncHandler(async (req, res) => {
    const ride = await getRideParticipant(req.params.id, req.auth!.userId);
    if (!ride.rowCount) return res.status(404).json({ error: "Viaje no encontrado o sin acceso." });
    if (!["accepted", "in_progress"].includes(ride.rows[0].status)) {
      return res.status(409).json({ error: "Solo puedes compartir un viaje aceptado o en curso." });
    }
    const raw = randomBytes(32).toString("hex");
    const hash = createHash("sha256").update(raw).digest("hex");
    const saved = await pool.query(
      `INSERT INTO ride_share_links(ride_id, owner_id, token_hash, expires_at)
       VALUES($1, $2, $3, NOW() + INTERVAL '12 hours') RETURNING id, expires_at`,
      [req.params.id, req.auth!.userId, hash]
    );
    const base = env.APP_PUBLIC_URL.replace(/\/$/, "");
    return res.status(201).json({
      id: saved.rows[0].id,
      url: `${base}/api/public/trips/${raw}`,
      expiresAt: saved.rows[0].expires_at,
      expiresInHours: 12
    });
  })
);

mobility.delete(
  "/rides/:id/share/:shareId",
  requireUuidParams("id", "shareId"),
  asyncHandler(async (req, res) => {
    const result = await pool.query(
      `UPDATE ride_share_links SET revoked_at=NOW()
       WHERE id=$1 AND ride_id=$2 AND owner_id=$3 AND revoked_at IS NULL RETURNING id`,
      [req.params.shareId, req.params.id, req.auth!.userId]
    );
    if (!result.rowCount) {
      return res.status(404).json({ error: "Enlace no encontrado o ya revocado." });
    }
    return res.json({ success: true, message: "Enlace revocado." });
  })
);

mobility.get(
  "/admin/security/incidents",
  asyncHandler(async (req, res) => {
    if (req.auth?.role !== "admin") {
      return res.status(403).json({ error: "Acceso exclusivo para administración." });
    }
    const result = await pool.query(`SELECT * FROM (
        SELECT i.id, i.ride_id, i.category, i.description, i.status, i.created_at, i.reporter_id,
          r.origin_label, r.destination_label, i.admin_notes,
          NULL::double precision AS latitude, NULL::double precision AS longitude,
          (SELECT COUNT(*)::int FROM ride_sos_alerts s WHERE s.ride_id=i.ride_id) AS sos_count
        FROM ride_incidents i JOIN rides r ON r.id=i.ride_id
        UNION ALL
        SELECT s.id, s.ride_id, 'SOS'::varchar AS category, s.message AS description,
          'alert'::varchar AS status, s.created_at, s.user_id AS reporter_id,
          r.origin_label, r.destination_label, NULL::varchar AS admin_notes,
          s.latitude, s.longitude,
          (SELECT COUNT(*)::int FROM ride_sos_alerts x WHERE x.ride_id=s.ride_id) AS sos_count
        FROM ride_sos_alerts s JOIN rides r ON r.id=s.ride_id
      ) reports
      ORDER BY CASE status WHEN 'alert' THEN 0 WHEN 'open' THEN 1 WHEN 'reviewing' THEN 2 ELSE 3 END,
               created_at DESC
      LIMIT 200`);
    res.setHeader("Cache-Control", "no-store");
    return res.json({ incidents: result.rows });
  })
);

mobility.patch(
  "/admin/security/incidents/:id",
  requireUuidParams("id"),
  asyncHandler(async (req, res) => {
    if (req.auth?.role !== "admin") {
      return res.status(403).json({ error: "Acceso exclusivo para administración." });
    }
    const parsed = z
      .object({
        status: z.enum(["open", "reviewing", "resolved", "dismissed"]),
        adminNotes: z.string().trim().max(2000).optional()
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Estado o nota administrativa inválidos." });
    }
    const result = await pool.query(
      `UPDATE ride_incidents SET status=$2, admin_notes=$3, updated_at=NOW()
       WHERE id=$1 RETURNING id, status, admin_notes, updated_at`,
      [req.params.id, parsed.data.status, parsed.data.adminNotes || null]
    );
    if (!result.rowCount) return res.status(404).json({ error: "Reporte no encontrado." });
    return res.json({ incident: result.rows[0] });
  })
);
