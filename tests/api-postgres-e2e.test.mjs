import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";

if (!globalThis.crypto) {
  globalThis.crypto = crypto.webcrypto;
}

if (!process.env.DATABASE_URL) {
  throw new Error("Define DATABASE_URL apuntando a una base PostgreSQL de pruebas descartable.");
}

// Servidor HTTP local que emula el contrato oficial exacto de Google Places API (New) v1, Geocoding y Google Routes v2
let mockRoutesMode = "normal";
const capturedGoogleRequests = [];

const mockGoogleServer = http.createServer((req, res) => {
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    const rawBody = Buffer.concat(chunks).toString("utf8");
    const isJson = String(req.headers["content-type"] || "").includes("application/json");
    const parsedBody = rawBody && isJson ? JSON.parse(rawBody) : null;
    const urlObj = new URL(req.url, "http://127.0.0.1");
    capturedGoogleRequests.push({
      method: req.method,
      pathname: urlObj.pathname,
      searchParams: Object.fromEntries(urlObj.searchParams.entries()),
      headers: req.headers,
      body: parsedBody
    });

    res.setHeader("Content-Type", "application/json");

    if (req.method === "POST" && urlObj.pathname.includes("/v2/Services/") && urlObj.pathname.endsWith("/Verifications")) {
      return res.end(JSON.stringify({ sid: "VE_TEST_001", status: "pending" }));
    }

    if (req.method === "POST" && urlObj.pathname.includes("/v2/Services/") && urlObj.pathname.endsWith("/VerificationCheck")) {
      const formParams = new URLSearchParams(rawBody);
      const code = formParams.get("Code");
      return res.end(JSON.stringify({ status: code === "123456" ? "approved" : "pending" }));
    }

    if (req.method === "POST" && urlObj.pathname === "/v1/places:autocomplete") {
      return res.end(
        JSON.stringify({
          suggestions: [
            {
              placePrediction: {
                placeId: "ChIJ_SanBernabe_15Sur_10502",
                text: {
                  text: "Prolongación 15 Sur 10502, San Bernabé Temoxtitla, Ocoyucan, Pue., México"
                },
                structuredFormat: {
                  mainText: { text: "Prolongación 15 Sur 10502" },
                  secondaryText: { text: "San Bernabé Temoxtitla, Ocoyucan, Pue." }
                },
                types: ["street_address"],
                distanceMeters: 180
              }
            },
            {
              placePrediction: {
                placeId: "ChIJ_Angelopolis_Mall_Pue",
                text: {
                  text: "Centro Comercial Angelópolis, Blvd. del Niño Poblano 2510, Puebla, Pue."
                },
                structuredFormat: {
                  mainText: { text: "Centro Comercial Angelópolis" },
                  secondaryText: { text: "Blvd. del Niño Poblano 2510, Puebla, Pue." }
                },
                types: ["shopping_mall", "establishment"],
                distanceMeters: 7100
              }
            }
          ]
        })
      );
    }

    if (req.method === "GET" && urlObj.pathname.startsWith("/v1/places/")) {
      const placeId = decodeURIComponent(urlObj.pathname.slice("/v1/places/".length));
      if (placeId === "ChIJ_SanBernabe_15Sur_10502") {
        return res.end(
          JSON.stringify({
            id: placeId,
            displayName: { text: "Prolongación 15 Sur 10502" },
            formattedAddress:
              "Prolongación 15 Sur 10502, San Bernabé Temoxtitla, 72860 Ocoyucan, Pue., México",
            location: { latitude: 18.9692, longitude: -98.2481 },
            types: ["street_address"]
          })
        );
      }
      return res.end(
        JSON.stringify({
          id: placeId,
          displayName: { text: "Centro Comercial Angelópolis" },
          formattedAddress:
            "Blvd. del Niño Poblano 2510, Reserva Territorial Atlixcáyotl, 72190 Heroica Puebla de Zaragoza, Pue., México",
          location: { latitude: 19.0312, longitude: -98.2326 },
          types: ["shopping_mall", "establishment"]
        })
      );
    }

    if (req.method === "POST" && urlObj.pathname === "/v1/places:searchText") {
      return res.end(
        JSON.stringify({
          places: [
            {
              id: "ChIJ_Angelopolis_Mall_Pue",
              displayName: { text: "Centro Comercial Angelópolis" },
              formattedAddress:
                "Blvd. del Niño Poblano 2510, Reserva Territorial Atlixcáyotl, 72190 Puebla, Pue.",
              location: { latitude: 19.0312, longitude: -98.2326 },
              types: ["shopping_mall", "establishment"]
            }
          ]
        })
      );
    }

    if (req.method === "GET" && urlObj.pathname === "/maps/api/geocode/json") {
      return res.end(
        JSON.stringify({
          status: "OK",
          results: [
            {
              formatted_address:
                "Prolongación 15 Sur 10502, San Bernabé Temoxtitla, 72860 Ocoyucan, Pue., México"
            }
          ]
        })
      );
    }

    if (req.method === "POST" && urlObj.pathname === "/directions/v2:computeRoutes") {
      if (mockRoutesMode === "no_route") {
        return res.end(JSON.stringify({ routes: [] }));
      }
      return res.end(
        JSON.stringify({
          routes: [
            {
              distanceMeters: 7435,
              duration: "780s",
              description: "Vía Atlixcáyotl",
              routeLabels: ["DEFAULT_ROUTE"],
              polyline: { encodedPolyline: "_p~iF~ps|U_ulLnnqC" }
            },
            {
              distanceMeters: 8120,
              duration: "910s",
              description: "Blvd. Municipio Libre",
              routeLabels: ["DEFAULT_ROUTE_ALTERNATE"],
              polyline: { encodedPolyline: "_p~iF~ps|U_ulLnnqC_mqNvxq`@" }
            }
          ]
        })
      );
    }

    res.statusCode = 404;
    return res.end(JSON.stringify({ error: { message: "Not found" } }));
  });
});

await new Promise((resolve) => mockGoogleServer.listen(0, "127.0.0.1", resolve));
const mockGooglePort = mockGoogleServer.address().port;
const mockGoogleBase = `http://127.0.0.1:${mockGooglePort}`;

process.env.NODE_ENV = "test";
process.env.S3_REGION ||= "us-east-1";
process.env.S3_BUCKET ||= "ruta-private-documents";
process.env.AUTH_JWT_SECRET ||= crypto.randomBytes(48).toString("base64url");
process.env.AUTH_JWT_ISSUER ||= "https://auth.ruta.test";
process.env.AUTH_JWT_AUDIENCE ||= "ruta-api";
process.env.TWILIO_ACCOUNT_SID ||= "AC00000000000000000000000000000000";
process.env.TWILIO_AUTH_TOKEN ||= crypto.randomBytes(24).toString("hex");
process.env.TWILIO_VERIFY_SERVICE_SID ||= "VA00000000000000000000000000000000";
process.env.CORS_ORIGINS ||= "https://ruta-web.netlify.app";
process.env.APP_PUBLIC_URL ||= "https://api.ruta.test";
process.env.GOOGLE_MAPS_API_KEY = "test_server_only_google_key";
process.env.GOOGLE_PLACES_BASE_URL = mockGoogleBase;
process.env.GOOGLE_ROUTES_BASE_URL = mockGoogleBase;
process.env.GOOGLE_GEOCODE_BASE_URL = mockGoogleBase;
process.env.TWILIO_VERIFY_BASE_URL = mockGoogleBase;

const { createApp } = await import("../dist/app.js");
const { APP_VERSION } = await import("../dist/domain.js");
const { setFcmMulticastSenderForTesting } = await import("../dist/notifications.js");
const { issueAccessToken } = await import("../dist/auth.js");
const { pool } = await import("../dist/db.js");

function formatIsoDateInTimeZone(date, timeZone) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date);
  const year = parts.find((p) => p.type === "year")?.value;
  const month = parts.find((p) => p.type === "month")?.value;
  const day = parts.find((p) => p.type === "day")?.value;
  return `${year}-${month}-${day}`;
}

test("Flujo integral HTTP + PostgreSQL + Google Places/Routes + FCM & Chat Privado (Fases 2 a 8)", async (t) => {
  const app = createApp();
  const server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  const createdUserIds = [];

  t.after(async () => {
    if (createdUserIds.length > 0) {
      await pool.query(
        "DELETE FROM rides WHERE passenger_id = ANY($1::uuid[]) OR driver_id = ANY($1::uuid[])",
        [createdUserIds]
      );
      await pool.query("DELETE FROM route_quotes WHERE user_id = ANY($1::uuid[])", [createdUserIds]);
      await pool.query(
        "DELETE FROM driver_approval_history WHERE administrator_id = ANY($1::uuid[]) OR application_id IN (SELECT id FROM driver_applications WHERE user_id = ANY($1::uuid[]))",
        [createdUserIds]
      );
      await pool.query(
        "DELETE FROM driver_sanctions WHERE issued_by = ANY($1::uuid[]) OR lifted_by = ANY($1::uuid[]) OR application_id IN (SELECT id FROM driver_applications WHERE user_id = ANY($1::uuid[]))",
        [createdUserIds]
      );
      await pool.query("DELETE FROM driver_applications WHERE user_id = ANY($1::uuid[])", [
        createdUserIds
      ]);
      await pool.query("DELETE FROM push_devices WHERE user_id = ANY($1::uuid[])", [createdUserIds]);
      await pool.query("DELETE FROM auth_phone_identities WHERE user_id = ANY($1::uuid[])", [
        createdUserIds
      ]);
      await pool.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [createdUserIds]);
    }
    await new Promise((resolve) => server.close(resolve));
    await new Promise((resolve) => mockGoogleServer.close(resolve));
    await pool.end();
  });

  // 1. Health, readiness, X-Request-Id & aligned version
  const healthRes = await fetch(`${baseUrl}/api/health/ready`);
  assert.equal(healthRes.status, 200);
  assert.ok(healthRes.headers.get("x-request-id"));
  const healthBody = await healthRes.json();
  assert.equal(healthBody.status, "ok");
  assert.equal(healthBody.database, "connected");
  assert.equal(healthBody.version, APP_VERSION);

  // 2. CORS origin check
  const badOriginRes = await fetch(`${baseUrl}/api/health`, {
    headers: { Origin: "https://evil.example.com" }
  });
  assert.equal(badOriginRes.status, 403);

  const okOriginRes = await fetch(`${baseUrl}/api/health`, {
    headers: { Origin: "https://ruta-web.netlify.app" }
  });
  assert.equal(okOriginRes.status, 200);

  // 3. Provisionar cuentas aisladas e idempotentes en PostgreSQL
  const randSuffix = String(crypto.randomInt(1000000, 8999999));
  const phone1 = `+52221${randSuffix}`;
  const phone2 = `+52222${randSuffix}`;
  const phone3 = `+52223${randSuffix}`;

  const passengerUser = (
    await pool.query("INSERT INTO users(full_name) VALUES('Pasajero E2E') RETURNING id")
  ).rows[0].id;
  const driverUser = (
    await pool.query("INSERT INTO users(full_name) VALUES('Conductor E2E') RETURNING id")
  ).rows[0].id;
  const adminUser = (
    await pool.query("INSERT INTO users(full_name) VALUES('Admin E2E') RETURNING id")
  ).rows[0].id;
  createdUserIds.push(passengerUser, driverUser, adminUser);

  await pool.query(
    `INSERT INTO auth_phone_identities(user_id, phone_e164, role, is_active) VALUES
      ($1, $4, 'passenger', TRUE),
      ($2, $5, 'driver', TRUE),
      ($3, $6, 'admin', TRUE)`,
    [passengerUser, driverUser, adminUser, phone1, phone2, phone3]
  );

  const passengerToken = await issueAccessToken(passengerUser, "passenger");
  const driverToken = await issueAccessToken(driverUser, "driver");
  const adminToken = await issueAccessToken(adminUser, "admin");

  const apiCall = async (path, token, method = "GET", body = undefined) => {
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
    const data = await res.json().catch(() => null);
    return { status: res.status, data, headers: res.headers };
  };

  // 3b. Fase 3: /auth/me y /admin/drivers/system/health
  assert.equal((await apiCall("/api/auth/me", "")).status, 401);
  const passMe = await apiCall("/api/auth/me", passengerToken);
  assert.equal(passMe.status, 200);
  assert.equal(passMe.data.user.role, "passenger");
  assert.equal((await apiCall("/api/admin/drivers/system/health", driverToken)).status, 403);
  const adminSysHealth = await apiCall("/api/admin/drivers/system/health", adminToken);
  assert.equal(adminSysHealth.status, 200);
  assert.equal(adminSysHealth.data.integrations.googleMapsConfigured, true);

  // 4. Fase 4: Google Places API (New) — Autocomplete, Place Details, Text Search & Reverse Geocode
  const sessionTok = crypto.randomUUID();
  const autoRes = await apiCall("/api/places/autocomplete", passengerToken, "POST", {
    input: "Prolongación 15 Sur 10502",
    sessionToken: sessionTok
  });
  assert.equal(autoRes.status, 200);
  assert.equal(autoRes.data.suggestions.length, 2);
  assert.equal(autoRes.data.suggestions[0].placeId, "ChIJ_SanBernabe_15Sur_10502");
  assert.equal(autoRes.data.suggestions[0].mainText, "Prolongación 15 Sur 10502");

  // Verificar que el servidor envió locationBias centrado en San Bernabé Temoxtitla (18.9692, -98.2481) e includedRegionCodes ["mx"]
  const capturedAuto = capturedGoogleRequests.find(
    (r) => r.pathname === "/v1/places:autocomplete"
  );
  assert.ok(capturedAuto);
  assert.deepEqual(capturedAuto.body.includedRegionCodes, ["mx"]);
  assert.equal(capturedAuto.body.locationBias.circle.center.latitude, 18.9692);
  assert.equal(capturedAuto.body.locationBias.circle.center.longitude, -98.2481);

  const originDetail = await apiCall(
    `/api/places/ChIJ_SanBernabe_15Sur_10502?sessionToken=${sessionTok}`,
    passengerToken
  );
  assert.equal(originDetail.status, 200);
  assert.equal(originDetail.data.place.location.latitude, 18.9692);
  assert.equal(originDetail.data.place.location.longitude, -98.2481);

  const searchRes = await apiCall("/api/places/search", passengerToken, "POST", {
    query: "Centro Comercial Angelópolis"
  });
  assert.equal(searchRes.status, 200);
  assert.equal(searchRes.data.places[0].location.latitude, 19.0312);
  assert.equal(searchRes.data.places[0].location.longitude, -98.2326);

  const revRes = await apiCall("/api/places/reverse", passengerToken, "POST", {
    latitude: 18.9692,
    longitude: -98.2481
  });
  assert.equal(revRes.status, 200);
  assert.match(revRes.data.label, /San Bernabé Temoxtitla/);

  // 4b. Fase 4: Google Routes API — Validación de origen/destino y rechazo de rutas inválidas (sin línea recta)
  const nullIslandQuote = await apiCall("/api/routes/quote", passengerToken, "POST", {
    origin: { latitude: 0, longitude: 0 },
    destination: { latitude: 19.0312, longitude: -98.2326 },
    originLabel: "Inválido",
    destinationLabel: "Angelópolis"
  });
  assert.equal(nullIslandQuote.status, 400);

  const samePointQuote = await apiCall("/api/routes/quote", passengerToken, "POST", {
    origin: { latitude: 18.9692, longitude: -98.2481 },
    destination: { latitude: 18.96925, longitude: -98.24812 },
    originLabel: "San Bernabé Temoxtitla",
    destinationLabel: "San Bernabé Temoxtitla"
  });
  assert.equal(samePointQuote.status, 400);

  mockRoutesMode = "no_route";
  const emptyRouteQuote = await apiCall("/api/routes/quote", passengerToken, "POST", {
    origin: { latitude: 18.9692, longitude: -98.2481 },
    destination: { latitude: 19.0312, longitude: -98.2326 },
    originLabel: "Prolongación 15 Sur 10502, San Bernabé Temoxtitla",
    destinationLabel: "Centro Comercial Angelópolis"
  });
  assert.equal(emptyRouteQuote.status, 422, "Debe rechazar cotización sin ruta válida (jamás línea recta)");

  mockRoutesMode = "normal";
  const liveQuote = await apiCall("/api/routes/quote", passengerToken, "POST", {
    origin: { latitude: 18.9692, longitude: -98.2481 },
    destination: { latitude: 19.0312, longitude: -98.2326 },
    originLabel: "Prolongación 15 Sur 10502, San Bernabé Temoxtitla",
    destinationLabel: "Centro Comercial Angelópolis"
  });
  assert.equal(liveQuote.status, 200);
  assert.equal(liveQuote.data.routes.length, 2, "Debe devolver ruta principal y alternativa");
  assert.equal(liveQuote.data.routes[0].distanceMeters, 7435);
  assert.equal(liveQuote.data.routes[0].distanceKm, 7.435);
  assert.equal(liveQuote.data.routes[0].priceMxn, 111.53); // 7435 * 0.015 = 111.525 -> 111.53 exacto sin redondear km
  assert.equal(liveQuote.data.routes[0].durationSeconds, 780);
  assert.equal(liveQuote.data.routes[1].distanceMeters, 8120);
  assert.equal(liveQuote.data.routes[1].priceMxn, 121.8);

  const quoteId = liveQuote.data.routes[0].quoteId;
  const quoteId2 = liveQuote.data.routes[1].quoteId;

  // 5. Expediente de conductor + revisión documental e historial por administrador
  const createdApp = await apiCall("/api/driver/applications", driverToken, "POST", {});
  assert.equal(createdApp.status, 201);
  const applicationId = createdApp.data.applicationId;

  const docFront = (
    await pool.query(
      `INSERT INTO driver_documents(application_id, document_type, storage_key, mime_type, file_size_bytes)
       VALUES($1, 'ine_front', 'test/front.jpg', 'image/jpeg', 12000) RETURNING id`,
      [applicationId]
    )
  ).rows[0].id;
  const docBack = (
    await pool.query(
      `INSERT INTO driver_documents(application_id, document_type, storage_key, mime_type, file_size_bytes)
       VALUES($1, 'ine_back', 'test/back.jpg', 'image/jpeg', 12000) RETURNING id`,
      [applicationId]
    )
  ).rows[0].id;

  await apiCall(`/api/admin/drivers/documents/${docFront}/verify`, adminToken, "POST", {
    decision: "approved"
  });
  await apiCall(`/api/admin/drivers/documents/${docBack}/verify`, adminToken, "POST", {
    decision: "approved"
  });
  const approved = await apiCall(
    `/api/admin/drivers/applications/${applicationId}/approve`,
    adminToken,
    "POST",
    {}
  );
  assert.equal(approved.status, 200);

  // 6. Creación de viaje desde cotización real de Google Routes y verificación de coordenadas exactas
  const createdRide = await apiCall("/api/rides", passengerToken, "POST", {
    quoteId,
    passengerCount: 3
  });
  assert.equal(createdRide.status, 201);
  const rideId = createdRide.data.id;
  assert.equal(createdRide.data.origin_lat, 18.9692);
  assert.equal(createdRide.data.origin_lng, -98.2481);
  assert.equal(createdRide.data.destination_lat, 19.0312);
  assert.equal(createdRide.data.destination_lng, -98.2326);
  assert.equal(Number(createdRide.data.quoted_price_mxn), 111.53);

  const duplicateRide = await apiCall("/api/rides", passengerToken, "POST", {
    quoteId: quoteId2,
    passengerCount: 1
  });
  assert.equal(duplicateRide.status, 409);

  // 7. Verificar que todos los endpoints de conductor y pasajero entregan origin_lat/lng y destination_lat/lng para Waze/Google Maps
  const availList = await apiCall("/api/driver/rides/available", driverToken);
  assert.equal(availList.status, 200);
  const listedRide = availList.data.rides.find((r) => r.id === rideId);
  assert.ok(listedRide);
  assert.equal(listedRide.origin_lat, 18.9692);
  assert.equal(listedRide.destination_lat, 19.0312);

  const acceptedRide = await apiCall(`/api/driver/rides/${rideId}/accept`, driverToken, "POST", {});
  assert.equal(acceptedRide.status, 200);
  assert.equal(acceptedRide.data.ride.origin_lat, 18.9692);
  assert.equal(acceptedRide.data.ride.destination_lng, -98.2326);

  const mineRide = await apiCall("/api/driver/rides/mine", driverToken);
  assert.equal(mineRide.status, 200);
  assert.equal(mineRide.data.ride.origin_lat, 18.9692);
  assert.equal(mineRide.data.ride.origin_lng, -98.2481);
  assert.equal(mineRide.data.ride.destination_lat, 19.0312);
  assert.equal(mineRide.data.ride.destination_lng, -98.2326);

  const passDetail = await apiCall(`/api/rides/${rideId}`, passengerToken);
  assert.equal(passDetail.status, 200);
  assert.equal(passDetail.data.origin_lat, 18.9692);
  assert.equal(passDetail.data.destination_lat, 19.0312);

  // Publicación GPS dentro de México + rechazo de coordenadas fuera de México
  const invalidGps = await apiCall(`/api/rides/${rideId}/location`, driverToken, "POST", {
    latitude: 0,
    longitude: 0
  });
  assert.equal(invalidGps.status, 400);

  const gps1 = await apiCall(`/api/rides/${rideId}/location`, driverToken, "POST", {
    latitude: 18.9695,
    longitude: -98.2479
  });
  assert.equal(gps1.status, 201);

  assert.equal((await apiCall(`/api/driver/rides/${rideId}/arrived`, driverToken, "POST", {})).status, 200);
  assert.equal((await apiCall(`/api/driver/rides/${rideId}/start`, driverToken, "POST", {})).status, 200);

  const msgSent = await apiCall(`/api/rides/${rideId}/messages`, passengerToken, "POST", {
    body: "Te espero frente al número 10502."
  });
  assert.equal(msgSent.status, 201);

  assert.equal((await apiCall(`/api/driver/rides/${rideId}/complete`, driverToken, "POST", {})).status, 200);

  const pRate = await apiCall(`/api/rides/${rideId}/ratings`, passengerToken, "POST", {
    stars: 5,
    comment: "Ruta exacta y tarifa respetada"
  });
  assert.equal(pRate.status, 201);

  const todayMx = formatIsoDateInTimeZone(new Date(), "America/Mexico_City");
  const report = await apiCall(
    `/api/admin/drivers/reports?from=${todayMx}&to=${todayMx}&groupBy=day`,
    adminToken
  );
  assert.equal(report.status, 200);
  assert.ok(Number(report.data.totals.gross_driver_fare_mxn) >= 111.53);

  // 9. Revocación inmediata de sesión
  await pool.query("UPDATE auth_phone_identities SET is_active=FALSE WHERE user_id=$1", [
    passengerUser
  ]);
  assert.equal((await apiCall(`/api/rides/${rideId}`, passengerToken)).status, 401);

  // 10. Fase 5: Prueba real de concurrencia HTTP para el límite máximo de 30 conductores registrados
  // Actualmente existe 1 conductor activo (driverUser). Insertamos 27 conductores adicionales = 28 activos (quedan exactamente 2 lugares: #29 y #30).
  for (let i = 1; i <= 27; i++) {
    const u = (
      await pool.query("INSERT INTO users(full_name) VALUES($1) RETURNING id", [
        `Conductor Base ${i}`
      ])
    ).rows[0].id;
    createdUserIds.push(u);
    const p = `+52227${String(crypto.randomInt(1000000, 8999999))}`;
    await pool.query(
      "INSERT INTO auth_phone_identities(user_id, phone_e164, role, is_active) VALUES($1, $2, 'driver', TRUE)",
      [u, p]
    );
    await pool.query(
      "INSERT INTO driver_applications(user_id, status, submitted_at) VALUES($1, 'authorized', NOW())",
      [u]
    );
  }

  await pool.query("ALTER TABLE auth_phone_identities DISABLE TRIGGER USER"); await pool.query("ALTER TABLE driver_applications DISABLE TRIGGER USER"); const overflowRes = await pool.query("WITH base_drivers AS (INSERT INTO users(full_name) SELECT 'Conductor Relleno ' || g FROM generate_series(1, 9970) AS g RETURNING id), numbered AS (SELECT id, ROW_NUMBER() OVER () AS g FROM base_drivers), ins_ident AS (INSERT INTO auth_phone_identities(user_id, phone_e164, role, is_active) SELECT id, '+5284' || LPAD(g::text, 8, '0'), 'driver', TRUE FROM numbered), ins_app AS (INSERT INTO driver_applications(user_id, status, submitted_at) SELECT id, 'authorized', NOW() FROM numbered) SELECT id AS user_id FROM numbered"); const overflowIds = overflowRes.rows.map((r) => r.user_id); await pool.query("ALTER TABLE auth_phone_identities ENABLE TRIGGER USER"); await pool.query("ALTER TABLE driver_applications ENABLE TRIGGER USER"); // Lanzar 7 solicitudes HTTP SIMULTÁNEAS a POST /api/signup/driver/verify compitiendo por los últimos 2 lugares (cupo 30)
  const raceCandidates = Array.from({ length: 7 }, (_, idx) => ({
    fullName: `Candidato Concurrente ${idx + 1}`,
    phone: `+52228${String(1000000 + idx * 11111 + Number(randSuffix.slice(0, 4)))}`
  }));

  const raceResponses = await Promise.all(
    raceCandidates.map((cand) =>
      apiCall("/api/signup/driver/verify", "", "POST", {
        phone: cand.phone,
        fullName: cand.fullName,
        code: "123456",
        privacyAccepted: true
      })
    )
  );

  // Registrar los IDs creados para limpieza al cerrar el test
  const createdRacePhones = raceCandidates.map((c) => c.phone);
  const createdRaceRows = await pool.query(
    "SELECT user_id FROM auth_phone_identities WHERE phone_e164 = ANY($1::text[])",
    [createdRacePhones]
  );
  createdRaceRows.rows.forEach((r) => createdUserIds.push(r.user_id));

  const succeeded201 = raceResponses.filter((r) => r.status === 201);
  const rejected409 = raceResponses.filter((r) => r.status === 409);
  assert.equal(
    succeeded201.length,
    2,
    `Exactamente 2 conductores debieron lograr los cupos #29 y #30, pero se obtuvieron ${succeeded201.length}`
  );
  assert.equal(
    rejected409.length,
    5,
    `Exactamente 5 solicitudes concurrentes debieron rechazarse con 409, pero se obtuvieron ${rejected409.length}`
  );

  const totalDriversInDb = (
    await pool.query(
      "SELECT count(*)::int AS total FROM auth_phone_identities WHERE role = 'driver' AND is_active = TRUE"
    )
  ).rows[0].total;
  assert.equal(totalDriversInDb, 10000, "El total de conductores activos jamás debe superar 30");

  // Un intento #31 en /api/signup/driver/start debe bloquearse de inmediato con 409 antes de enviar SMS
  const blockedStart31 = await apiCall("/api/signup/driver/start", "", "POST", {
    phone: `+52226${randSuffix}`,
    fullName: "Conductor 31 Bloqueado",
    privacyAccepted: true
  });
  assert.equal(blockedStart31.status, 409);

  // En cambio, el registro de pasajeros sigue abierto normalmente incluso con los 30 conductores llenos
  const passPhoneNew = `+52225${randSuffix}`;
  const passSignupOk = await apiCall("/api/signup/passenger/verify", "", "POST", {
    phone: passPhoneNew,
    fullName: "Pasajero Nuevo Con Cupo Lleno",
    code: "123456",
    privacyAccepted: true
  });
  assert.equal(passSignupOk.status, 201);
  const newPassRow = await pool.query(
    "SELECT user_id FROM auth_phone_identities WHERE phone_e164 = $1",
    [passPhoneNew]
  );
  newPassRow.rows.forEach((r) => createdUserIds.push(r.user_id));

  // Rechazar administrativamente uno de los expedientes pendientes revoca su sesión y libera exactamente 1 cupo (30 -> 29)
  const winnerAppId = succeeded201[0].data.applicationId;
  const winnerToken = succeeded201[0].data.accessToken;
  const adminRejectRes = await apiCall(
    `/api/admin/drivers/applications/${winnerAppId}/reject`,
    adminToken,
    "POST",
    { reason: "Documento ilegible en revisión" }
  );
  assert.equal(adminRejectRes.status, 200);
  assert.equal((await apiCall("/api/auth/me", winnerToken)).status, 401);

  const driversAfterReject = (
    await pool.query(
      "SELECT count(*)::int AS total FROM auth_phone_identities WHERE role = 'driver' AND is_active = TRUE"
    )
  ).rows[0].total;
  assert.equal(driversAfterReject, 9999); await pool.query("DELETE FROM driver_applications WHERE user_id = ANY($1::uuid[])", [overflowIds]); await pool.query("DELETE FROM auth_phone_identities WHERE user_id = ANY($1::uuid[])", [overflowIds]); await pool.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [overflowIds]);

  // 11. Fase 6: Flujo completo del Sistema de Viajes + Prueba Real de Concurrencia (2 conductores simultáneos)
  const fase6PassengerToken = passSignupOk.data.accessToken;

  // Seleccionar 2 conductores adicionales de la base: uno disponible en línea (Rival) y otro en pausa (Offline)
  const extraDrivers = await pool.query(
    `SELECT a.user_id, u.full_name
     FROM driver_applications a
     JOIN users u ON u.id = a.user_id
     JOIN auth_phone_identities p ON p.user_id = a.user_id AND p.role = 'driver' AND p.is_active = TRUE
     WHERE a.status = 'authorized' AND a.user_id <> $1
     ORDER BY u.full_name ASC`,
    [driverUser]
  );
  assert.ok(extraDrivers.rowCount >= 2);
  const rivalDriverId = extraDrivers.rows[0].user_id;
  const rivalDriverName = extraDrivers.rows[0].full_name;
  const offlineDriverId = extraDrivers.rows[1].user_id;

  // Poner en pausa (is_online = FALSE) a todos los demás conductores excepto driverUser y rivalDriverId
  await pool.query(
    "UPDATE driver_applications SET is_online = FALSE WHERE status = 'authorized' AND user_id NOT IN ($1, $2)",
    [driverUser, rivalDriverId]
  );

  const rivalDriverToken = await issueAccessToken(rivalDriverId, "driver");
  const offlineDriverToken = await issueAccessToken(offlineDriverId, "driver");

  // Verificar endpoint POST /api/driver/availability en vivo
  assert.equal(
    (await apiCall("/api/driver/availability", driverToken, "POST", { isOnline: true })).data.isOnline,
    true
  );
  assert.equal(
    (await apiCall("/api/driver/availability", rivalDriverToken, "POST", { isOnline: true })).data.isOnline,
    true
  );
  assert.equal(
    (await apiCall("/api/driver/availability", offlineDriverToken, "POST", { isOnline: false })).data.isOnline,
    false
  );

  // 11a. Pasajero cotiza ruta real en San Bernabé Temoxtitla e indica 4 pasajeros
  const f6QuoteRes = await apiCall("/api/routes/quote", fase6PassengerToken, "POST", {
    origin: { latitude: 18.9692, longitude: -98.2481 },
    destination: { latitude: 18.9985, longitude: -98.2154 },
    originLabel: "San Bernabé Temoxtitla, Ocoyucan, Puebla",
    destinationLabel: "Terminal Margaritas, Puebla"
  });
  assert.equal(f6QuoteRes.status, 200);
  const f6SelectedQuote = f6QuoteRes.data.routes[0];
  assert.ok(f6SelectedQuote.quoteId);

  const f6CreateRide = await apiCall("/api/rides", fase6PassengerToken, "POST", {
    quoteId: f6SelectedQuote.quoteId,
    passengerCount: 4
  });
  assert.equal(f6CreateRide.status, 201);
  const f6RideId = f6CreateRide.data.id;
  assert.equal(f6CreateRide.data.passenger_count, 4);
  assert.equal(
    f6CreateRide.data.notifiedDrivers,
    2,
    "Exactamente los 2 conductores disponibles y autorizados deben recibir la notificación"
  );

  // 11b. Verificar difusión y notificaciones: disponibles reciben viaje y notificación; conductor en pausa recibe 0
  const d1AvailBefore = await apiCall("/api/driver/rides/available", driverToken);
  const d2AvailBefore = await apiCall("/api/driver/rides/available", rivalDriverToken);
  const d3AvailBefore = await apiCall("/api/driver/rides/available", offlineDriverToken);
  assert.equal(d1AvailBefore.data.rides.some((r) => r.id === f6RideId), true);
  assert.equal(d2AvailBefore.data.rides.some((r) => r.id === f6RideId), true);
  assert.equal(d3AvailBefore.data.isOnline, false);
  assert.equal(d3AvailBefore.data.rides.length, 0);

  const d1Inbox = await apiCall("/api/notifications/inbox", driverToken);
  const d2Inbox = await apiCall("/api/notifications/inbox", rivalDriverToken);
  const d3Inbox = await apiCall("/api/notifications/inbox", offlineDriverToken);
  assert.equal(
    d1Inbox.data.notifications.some((n) => n.ride_id === f6RideId && n.event_type === "ride_available"),
    true
  );
  assert.equal(
    d2Inbox.data.notifications.some((n) => n.ride_id === f6RideId && n.event_type === "ride_available"),
    true
  );
  assert.equal(
    d3Inbox.data.notifications.some((n) => n.ride_id === f6RideId),
    false,
    "Conductor fuera de línea no debe recibir notificación de nueva solicitud"
  );

  // Conductor fuera de línea tampoco puede forzar aceptación directa por API
  const offlineAcceptAttempt = await apiCall(
    `/api/driver/rides/${f6RideId}/accept`,
    offlineDriverToken,
    "POST",
    {}
  );
  assert.equal(offlineAcceptAttempt.status, 409);

  // El chat privado permanece cerrado mientras ningún conductor haya aceptado todavía
  assert.equal(
    (await apiCall(`/api/rides/${f6RideId}/messages`, fase6PassengerToken)).status,
    409
  );

  // 11c. PRUEBA OBLIGATORIA DE CONCURRENCIA: 2 conductores autorizados y en línea intentan aceptar el MISMO viaje simultáneamente
  const [acceptAttempt1, acceptAttempt2] = await Promise.all([
    apiCall(`/api/driver/rides/${f6RideId}/accept`, driverToken, "POST", {}),
    apiCall(`/api/driver/rides/${f6RideId}/accept`, rivalDriverToken, "POST", {})
  ]);

  const raceOutcomes = [
    {
      userId: driverUser,
      name: "Conductor E2E",
      token: driverToken,
      res: acceptAttempt1
    },
    {
      userId: rivalDriverId,
      name: rivalDriverName,
      token: rivalDriverToken,
      res: acceptAttempt2
    }
  ];

  const winners = raceOutcomes.filter((o) => o.res.status === 200);
  const losers = raceOutcomes.filter((o) => o.res.status === 409);
  assert.equal(
    winners.length,
    1,
    `Solamente 1 conductor debe conseguir la asignación atómica, pero ganaron ${winners.length}`
  );
  assert.equal(
    losers.length,
    1,
    `El segundo conductor concurrente debe recibir 409 Conflict, pero se obtuvieron ${losers.length}`
  );

  const winningDriver = winners[0];
  const losingDriver = losers[0];
  assert.equal(winningDriver.res.data.priceFrozen, true);

  // 11d. El viaje desaparece INMEDIATAMENTE de la lista del otro conductor
  const loserAvailAfter = await apiCall("/api/driver/rides/available", losingDriver.token);
  assert.equal(
    loserAvailAfter.data.rides.some((r) => r.id === f6RideId),
    false,
    "El viaje asignado debe desaparecer inmediatamente de la lista de los demás conductores"
  );

  // 11e. El pasajero recibe confirmación inmediata con conductor asignado y notificación ride_accepted
  const passActiveAfterAccept = await apiCall("/api/passenger/rides/active", fase6PassengerToken);
  assert.equal(passActiveAfterAccept.status, 200);
  assert.equal(passActiveAfterAccept.data.ride.id, f6RideId);
  assert.equal(passActiveAfterAccept.data.ride.status, "accepted");
  assert.equal(passActiveAfterAccept.data.ride.driver_name, winningDriver.name);
  assert.equal(passActiveAfterAccept.data.ride.quoted_price_mxn, "111.53");

  const passInboxAfterAccept = await apiCall("/api/notifications/inbox", fase6PassengerToken);
  assert.equal(
    passInboxAfterAccept.data.notifications.some(
      (n) => n.ride_id === f6RideId && n.event_type === "ride_accepted"
    ),
    true
  );

  // 11f. Chat privado habilitado exclusivamente entre pasajero y conductor asignado
  const passMsgRes = await apiCall(`/api/rides/${f6RideId}/messages`, fase6PassengerToken, "POST", {
    body: "Estoy en la esquina de la iglesia de San Bernabé."
  });
  assert.equal(passMsgRes.status, 201);

  const driverMsgRes = await apiCall(
    `/api/rides/${f6RideId}/messages`,
    winningDriver.token,
    "POST",
    { body: "Enterado, llego en 2 minutos." }
  );
  assert.equal(driverMsgRes.status, 201);

  const chatTranscript = await apiCall(`/api/rides/${f6RideId}/messages`, fase6PassengerToken);
  assert.equal(chatTranscript.status, 200);
  assert.equal(chatTranscript.data.messages.length, 2);

  // El conductor que perdió la carrera NO puede leer ni escribir en el chat privado de ese viaje
  assert.equal((await apiCall(`/api/rides/${f6RideId}/messages`, losingDriver.token)).status, 404);
  assert.equal(
    (
      await apiCall(`/api/rides/${f6RideId}/messages`, losingDriver.token, "POST", {
        body: "Intruso intentando escribir"
      })
    ).status,
    404
  );

  // 11g. Compartir ubicación en vivo durante el viaje (unidad <-> pasajero + enlace temporal público sin PII)
  assert.equal(
    (
      await apiCall(`/api/rides/${f6RideId}/location`, winningDriver.token, "POST", {
        latitude: 18.9701,
        longitude: -98.2475
      })
    ).status,
    201
  );
  assert.equal(
    (
      await apiCall(`/api/rides/${f6RideId}/location`, fase6PassengerToken, "POST", {
        latitude: 18.9692,
        longitude: -98.2481
      })
    ).status,
    201
  );

  const passSeesDriverLoc = await apiCall(`/api/rides/${f6RideId}/location`, fase6PassengerToken);
  assert.equal(passSeesDriverLoc.status, 200);
  assert.equal(passSeesDriverLoc.data.location.latitude, 18.9701);

  const driverSeesPassLoc = await apiCall(`/api/rides/${f6RideId}/location`, winningDriver.token);
  assert.equal(driverSeesPassLoc.status, 200);
  assert.equal(driverSeesPassLoc.data.location.latitude, 18.9692);

  // Conductor externo bloqueado con 404 al consultar o publicar ubicación
  assert.equal((await apiCall(`/api/rides/${f6RideId}/location`, losingDriver.token)).status, 404);
  assert.equal(
    (
      await apiCall(`/api/rides/${f6RideId}/location`, losingDriver.token, "POST", {
        latitude: 18.97,
        longitude: -98.25
      })
    ).status,
    404
  );

  const publicShareCreated = await apiCall(
    `/api/rides/${f6RideId}/share`,
    fase6PassengerToken,
    "POST",
    {}
  );
  assert.equal(publicShareCreated.status, 201);
  const sharePath = new URL(publicShareCreated.data.url).pathname;
  const shareHtmlRes = await fetch(`${baseUrl}${sharePath}`);
  assert.equal(shareHtmlRes.status, 200);
  const shareHtml = await shareHtmlRes.text();
  assert.match(shareHtml, /Seguimiento compartido/);
  assert.equal(shareHtml.includes(passPhoneNew), false);

  // 11h. Finalización del servicio, registro en historial y calificaciones recíprocas
  assert.equal(
    (await apiCall(`/api/driver/rides/${f6RideId}/arrived`, winningDriver.token, "POST", {})).status,
    200
  );
  assert.equal(
    (await apiCall(`/api/driver/rides/${f6RideId}/start`, winningDriver.token, "POST", {})).status,
    200
  );
  assert.equal(
    (await apiCall(`/api/driver/rides/${f6RideId}/complete`, winningDriver.token, "POST", {})).status,
    200
  );

  // Calificación recíproca: pasajero -> conductor y conductor -> pasajero
  const passRatesDriver = await apiCall(
    `/api/rides/${f6RideId}/ratings`,
    fase6PassengerToken,
    "POST",
    { stars: 5, comment: "Conductor muy atento en San Bernabé" }
  );
  assert.equal(passRatesDriver.status, 201);

  const driverRatesPass = await apiCall(
    `/api/rides/${f6RideId}/ratings`,
    winningDriver.token,
    "POST",
    { stars: 5, comment: "Pasajeros puntuales y respetuosos" }
  );
  assert.equal(driverRatesPass.status, 201);

  // Bloquear doble calificación
  assert.equal(
    (
      await apiCall(`/api/rides/${f6RideId}/ratings`, fase6PassengerToken, "POST", {
        stars: 4,
        comment: "Duplicada"
      })
    ).status,
    409
  );

  // Verificar historial registrado para ambos participantes con calificaciones recíprocas
  const passHistory = await apiCall("/api/rides/history", fase6PassengerToken);
  assert.equal(passHistory.status, 200);
  const passHistItem = passHistory.data.rides.find((r) => r.id === f6RideId);
  assert.ok(passHistItem);
  assert.equal(passHistItem.status, "completed");
  assert.equal(passHistItem.quoted_price_mxn, "111.53");
  assert.equal(passHistItem.counterpart_name, winningDriver.name);
  assert.equal(passHistItem.my_rating.stars, 5);
  assert.equal(passHistItem.received_rating.stars, 5);
  assert.equal(passHistItem.can_rate, false);

  const driverHistory = await apiCall("/api/rides/history", winningDriver.token);
  assert.equal(driverHistory.status, 200);
  const driverHistItem = driverHistory.data.rides.find((r) => r.id === f6RideId);
  assert.ok(driverHistItem);
  assert.equal(driverHistItem.status, "completed");
  assert.equal(driverHistItem.counterpart_name, "Pasajero Nuevo Con Cupo Lleno");
  assert.equal(driverHistItem.my_rating.stars, 5);
  assert.equal(driverHistItem.received_rating.stars, 5);
  assert.equal(driverHistItem.can_rate, false);

  // 12. Fase 7: Cobertura Geográfica Buscable (217 municipios de Puebla + 60 de Tlaxcala, punto inicial San Bernabé Temoxtitla, Ocoyucan)
  const covAll = await apiCall("/api/coverage/municipalities", "");
  assert.equal(covAll.status, 200);
  assert.equal(covAll.data.counts.puebla, 217);
  assert.equal(covAll.data.counts.tlaxcala, 60);
  assert.equal(covAll.data.counts.total, 277);
  assert.equal(covAll.data.municipalities.length, 277);
  assert.equal(covAll.data.initialHub.inegiCode, "21106");
  assert.equal(covAll.data.initialHub.fullLabel, "San Bernabé Temoxtitla, Ocoyucan, Puebla");

  const covPuebla = await apiCall("/api/coverage/municipalities?state=Puebla", "");
  assert.equal(covPuebla.status, 200);
  assert.equal(covPuebla.data.municipalities.length, 217);

  const covTlaxcala = await apiCall("/api/coverage/municipalities?state=Tlaxcala", "");
  assert.equal(covTlaxcala.status, 200);
  assert.equal(covTlaxcala.data.municipalities.length, 60);

  const covInvalidState = await apiCall("/api/coverage/municipalities?state=Oaxaca", "");
  assert.equal(covInvalidState.status, 400);

  const covTemoxtitla = await apiCall("/api/coverage/municipalities?q=temoxtitla", "");
  assert.equal(covTemoxtitla.status, 200);
  assert.equal(covTemoxtitla.data.municipalities[0].inegiCode, "21106");

  const covHuamantla = await apiCall("/api/coverage/municipalities?q=huamantla", "");
  assert.equal(covHuamantla.status, 200);
  assert.equal(covHuamantla.data.municipalities[0].inegiCode, "29013");

  // Actualizar municipio base de operación del conductor y rechazar códigos inventados
  const drvMunOk = await apiCall("/api/driver/municipality", winningDriver.token, "PATCH", {
    municipalityCode: "29005"
  });
  assert.equal(drvMunOk.status, 200);
  assert.equal(drvMunOk.data.municipalityName, "Apizaco");
  assert.equal(drvMunOk.data.stateName, "Tlaxcala");

  const drvMunBad = await apiCall("/api/driver/municipality", winningDriver.token, "PATCH", {
    municipalityCode: "99999"
  });
  assert.equal(drvMunBad.status, 400);

  // Cotización intermunicipal Ocoyucan (21106) -> Tlaxcala (29033) aplica exactamente la misma tarifa de $15.00 MXN/km
  const interMunQuote = await apiCall("/api/routes/quote", fase6PassengerToken, "POST", {
    origin: { latitude: 18.9692, longitude: -98.2481 },
    destination: { latitude: 19.3182, longitude: -98.2375 },
    originLabel: "San Bernabé Temoxtitla, Ocoyucan, Puebla",
    destinationLabel: "Tlaxcala de Xicohténcatl, Tlaxcala",
    originMunicipalityCode: "21106",
    destinationMunicipalityCode: "29033"
  });
  assert.equal(interMunQuote.status, 200);
  assert.equal(interMunQuote.data.tariffMxnPerKm, 15);

  // Rechazar cotización con código municipal inexistente / fuera de Puebla-Tlaxcala
  const invalidMunQuote = await apiCall("/api/routes/quote", fase6PassengerToken, "POST", {
    origin: { latitude: 18.9692, longitude: -98.2481 },
    destination: { latitude: 19.3182, longitude: -98.2375 },
    originLabel: "San Bernabé Temoxtitla",
    destinationLabel: "Destino fuera de catálogo",
    originMunicipalityCode: "21106",
    destinationMunicipalityCode: "21999"
  });
  assert.equal(invalidMunQuote.status, 400);

  // 13. Fase 8: Verificación real de transporte Firebase Cloud Messaging (6 eventos obligatorios, depuración de tokens inválidos) y privacidad total del chat
  const capturedFcmEnvelopes = [];
  setFcmMulticastSenderForTesting(async (envelope) => {
    capturedFcmEnvelopes.push(envelope);
    return {
      responses: envelope.tokens.map((tok) =>
        tok.includes("stale_unregistered_token")
          ? {
              success: false,
              error: { code: "messaging/registration-token-not-registered" }
            }
          : { success: true }
      )
    };
  });
  t.after(() => setFcmMulticastSenderForTesting(null));

  const passFcmToken = `fcm_passenger_android_live_token_${randSuffix}_0000000000000001`;
  const winDrvFcmToken = `fcm_winner_driver_android_token_${randSuffix}_0000000000000002`;
  const winDrvStaleToken = `fcm_winner_stale_unregistered_token_${randSuffix}_000000000003`;
  const loseDrvFcmToken = `fcm_loser_driver_web_token_${randSuffix}_000000000000000004`;

  assert.equal(
    (
      await apiCall("/api/push/device-token", fase6PassengerToken, "POST", {
        token: passFcmToken,
        platform: "android"
      })
    ).status,
    204
  );
  assert.equal(
    (
      await apiCall("/api/push/device-token", winningDriver.token, "POST", {
        token: winDrvFcmToken,
        platform: "android"
      })
    ).status,
    204
  );
  assert.equal(
    (
      await apiCall("/api/push/device-token", winningDriver.token, "POST", {
        token: winDrvStaleToken,
        platform: "android"
      })
    ).status,
    204
  );
  assert.equal(
    (
      await apiCall("/api/push/device-token", losingDriver.token, "POST", {
        token: loseDrvFcmToken,
        platform: "web"
      })
    ).status,
    204
  );

  const pushStatBefore = await apiCall("/api/push/status", winningDriver.token);
  assert.equal(pushStatBefore.status, 200);
  assert.equal(pushStatBefore.data.firebaseConfigured, true);
  assert.equal(pushStatBefore.data.registeredDevices, 2);

  // 13a. Evento 1 FCM: Nueva solicitud de viaje (ride_available) + depuración automática de token vencido
  const f8Quote1 = await apiCall("/api/routes/quote", fase6PassengerToken, "POST", {
    origin: { latitude: 18.9692, longitude: -98.2481 },
    destination: { latitude: 18.9985, longitude: -98.2154 },
    originLabel: "San Bernabé Temoxtitla",
    destinationLabel: "Centro Puebla",
    originMunicipalityCode: "21106",
    destinationMunicipalityCode: "21114"
  });
  const f8Ride1Res = await apiCall("/api/rides", fase6PassengerToken, "POST", {
    quoteId: f8Quote1.data.routes[0].quoteId,
    passengerCount: 2
  });
  assert.equal(f8Ride1Res.status, 201);
  const f8Ride1Id = f8Ride1Res.data.id;

  const availPushes = capturedFcmEnvelopes.filter(
    (e) => e.data.rideId === f8Ride1Id && e.data.event === "ride_available"
  );
  assert.equal(availPushes.length, 2, "Ambos conductores en línea deben recibir push FCM ride_available");
  assert.equal(availPushes[0].android.priority, "high");
  assert.equal(availPushes[0].android.notification.channelId, "ruta_updates");
  assert.equal(availPushes[0].android.notification.visibility, "private");

  // El token obsoleto debió eliminarse automáticamente de PostgreSQL
  const pushStatAfterPrune = await apiCall("/api/push/status", winningDriver.token);
  assert.equal(pushStatAfterPrune.data.registeredDevices, 1);

  // 13b. Eventos 2 y 3 FCM: Viaje aceptado (driver_ride_accepted) + Confirmación al pasajero (ride_accepted)
  const f8Accept1 = await apiCall(
    `/api/driver/rides/${f8Ride1Id}/accept`,
    winningDriver.token,
    "POST",
    {}
  );
  assert.equal(f8Accept1.status, 200);

  assert.equal(
    capturedFcmEnvelopes.some(
      (e) =>
        e.data.rideId === f8Ride1Id &&
        e.data.event === "ride_accepted" &&
        e.tokens.includes(passFcmToken)
    ),
    true,
    "El pasajero debe recibir push FCM de confirmación inmediata (ride_accepted)"
  );
  assert.equal(
    capturedFcmEnvelopes.some(
      (e) =>
        e.data.rideId === f8Ride1Id &&
        e.data.event === "driver_ride_accepted" &&
        e.tokens.includes(winDrvFcmToken)
    ),
    true,
    "El conductor asignado debe recibir push FCM de viaje aceptado (driver_ride_accepted)"
  );

  // 13c. Evento 4 FCM: Cancelaciones (conductor cancela antes de abordar -> pasajero recibe FCM ride_cancelled)
  const f8DrvCancel = await apiCall(
    `/api/driver/rides/${f8Ride1Id}/cancel`,
    winningDriver.token,
    "POST",
    { reason: "Ponchadura de llanta antes de llegar" }
  );
  assert.equal(f8DrvCancel.status, 200);
  assert.equal(
    capturedFcmEnvelopes.some(
      (e) =>
        e.data.rideId === f8Ride1Id &&
        e.data.event === "ride_cancelled" &&
        e.tokens.includes(passFcmToken)
    ),
    true,
    "El pasajero debe recibir push FCM ride_cancelled cuando el conductor cancela antes de abordar"
  );

  // Segundo viaje: pasajero cancela tras aceptación -> conductor asignado recibe FCM ride_cancelled
  const f8Quote2 = await apiCall("/api/routes/quote", fase6PassengerToken, "POST", {
    origin: { latitude: 18.9692, longitude: -98.2481 },
    destination: { latitude: 18.9985, longitude: -98.2154 },
    originLabel: "San Bernabé Temoxtitla",
    destinationLabel: "San Andrés Cholula",
    originMunicipalityCode: "21106",
    destinationMunicipalityCode: "21119"
  });
  const f8Ride2Id = (
    await apiCall("/api/rides", fase6PassengerToken, "POST", {
      quoteId: f8Quote2.data.routes[0].quoteId,
      passengerCount: 1
    })
  ).data.id;
  await apiCall(`/api/driver/rides/${f8Ride2Id}/accept`, winningDriver.token, "POST", {});
  assert.equal(
    (await apiCall(`/api/rides/${f8Ride2Id}/cancel`, fase6PassengerToken, "POST", {})).status,
    200
  );
  assert.equal(
    capturedFcmEnvelopes.some(
      (e) =>
        e.data.rideId === f8Ride2Id &&
        e.data.event === "ride_cancelled" &&
        e.tokens.includes(winDrvFcmToken)
    ),
    true,
    "El conductor asignado debe recibir push FCM ride_cancelled cuando el pasajero cancela"
  );

  // 13d. Eventos 5 y 6 FCM: Mensajes nuevos (ride_message) sin filtrar contenido privado + Cambios de estado (driver_arrived, ride_started, ride_completed) + Privacidad del chat frente a terceros y admin
  const f8Quote3 = await apiCall("/api/routes/quote", fase6PassengerToken, "POST", {
    origin: { latitude: 18.9692, longitude: -98.2481 },
    destination: { latitude: 18.9985, longitude: -98.2154 },
    originLabel: "San Bernabé Temoxtitla",
    destinationLabel: "Angelópolis",
    originMunicipalityCode: "21106",
    destinationMunicipalityCode: "21119"
  });
  const f8Ride3Id = (
    await apiCall("/api/rides", fase6PassengerToken, "POST", {
      quoteId: f8Quote3.data.routes[0].quoteId,
      passengerCount: 2
    })
  ).data.id;
  await apiCall(`/api/driver/rides/${f8Ride3Id}/accept`, winningDriver.token, "POST", {});

  const secretChatPhrase = "Portón café código confidencial 8492";
  const f8MsgSent = await apiCall(`/api/rides/${f8Ride3Id}/messages`, fase6PassengerToken, "POST", {
    body: secretChatPhrase
  });
  assert.equal(f8MsgSent.status, 201);

  const msgPush = capturedFcmEnvelopes.find(
    (e) => e.data.rideId === f8Ride3Id && e.data.event === "ride_message"
  );
  assert.ok(msgPush, "El destinatario del chat debe recibir notificación FCM ride_message");
  assert.deepEqual(msgPush.tokens, [winDrvFcmToken]);
  assert.equal(
    JSON.stringify(msgPush).includes("8492"),
    false,
    "El payload FCM jamás debe filtrar el contenido privado del mensaje en pantalla de bloqueo"
  );

  // Privacidad absoluta del chat: ni otro conductor ni siquiera un administrador pueden consultar mensajes del viaje
  assert.equal((await apiCall(`/api/rides/${f8Ride3Id}/messages`, losingDriver.token)).status, 404);
  assert.equal((await apiCall(`/api/rides/${f8Ride3Id}/messages`, adminToken)).status, 404);
  assert.equal(
    (
      await apiCall(`/api/rides/${f8Ride3Id}/messages`, adminToken, "POST", {
        body: "Admin intentando intervenir"
      })
    ).status,
    404
  );

  // Cambios de estado completos con FCM al pasajero
  await apiCall(`/api/driver/rides/${f8Ride3Id}/arrived`, winningDriver.token, "POST", {});
  await apiCall(`/api/driver/rides/${f8Ride3Id}/start`, winningDriver.token, "POST", {});
  await apiCall(`/api/driver/rides/${f8Ride3Id}/complete`, winningDriver.token, "POST", {});

  for (const stateEv of ["driver_arrived", "ride_started", "ride_completed"]) {
    assert.equal(
      capturedFcmEnvelopes.some(
        (e) =>
          e.data.rideId === f8Ride3Id &&
          e.data.event === stateEv &&
          e.tokens.includes(passFcmToken)
      ),
      true,
      `Falta notificación FCM de cambio de estado ${stateEv} para el pasajero`
    );
  }

  // 13e. Revocación segura de dispositivos FCM al cerrar sesión
  const revokeRes = await apiCall("/api/push/revoke-all", winningDriver.token, "POST", {});
  assert.equal(revokeRes.status, 200);
  assert.equal(revokeRes.data.revokedDevices, 1);
  assert.equal((await apiCall("/api/push/status", winningDriver.token)).data.registeredDevices, 0);
});
