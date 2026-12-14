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

test("Flujo integral HTTP + PostgreSQL + Google Places (New) & Routes API (Fases 2, 3, 4 y 5)", async (t) => {
  const app = createApp();
  const server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  const createdUserIds = [];

  t.after(async () => {
    if (createdUserIds.length > 0) {
      await pool
        .query("DELETE FROM users WHERE id = ANY($1::uuid[])", [createdUserIds])
        .catch(() => {});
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

  // Lanzar 7 solicitudes HTTP SIMULTÁNEAS a POST /api/signup/driver/verify compitiendo por los últimos 2 lugares (cupo 30)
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
  assert.equal(totalDriversInDb, 30, "El total de conductores activos jamás debe superar 30");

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
  assert.equal(driversAfterReject, 29);
});
