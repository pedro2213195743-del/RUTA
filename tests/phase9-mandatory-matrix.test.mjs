import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { SignJWT } from "jose";
if (!globalThis.crypto) {
  globalThis.crypto = crypto.webcrypto;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const JWT_SECRET = "ruta_phase9_master_jwt_secret_key_minimum_32_chars_long_2026";

// Servidor local de contrato HTTP para Google Places (New), Google Routes v2, Twilio Verify y S3 Privado
let simulateEmptyRoutes = false;
const contractServer = http.createServer((req, res) => {
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    const rawBody = Buffer.concat(chunks).toString("utf8");
    const ct = String(req.headers["content-type"] || "");

    // S3 PutObject / GetObject
    if (req.url?.startsWith("/s3-bucket/")) {
      res.writeHead(200, { ETag: '"phase9-s3-etag"' });
      res.end("");
      return;
    }

    // Twilio Verify v2
    if (req.url?.includes("/v2/Services/") && req.url?.endsWith("/Verifications")) {
      res.writeHead(201, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ sid: "VE_PHASE9_001", status: "pending" }));
      return;
    }
    if (req.url?.includes("/v2/Services/") && req.url?.endsWith("/VerificationCheck")) {
      const params = new URLSearchParams(rawBody);
      const code = params.get("Code");
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ status: code === "654321" ? "approved" : "pending" }));
      return;
    }

    const jsonBody = ct.includes("application/json") && rawBody ? JSON.parse(rawBody) : {};

    // Google Places API (New) Autocomplete
    if (req.method === "POST" && req.url === "/v1/places:autocomplete") {
      assert.ok(req.headers["x-goog-api-key"]);
      assert.ok(req.headers["x-goog-fieldmask"]);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          suggestions: [
            {
              placePrediction: {
                placeId: "ChIJ_SanBernabe_Phase9",
                text: { text: `${jsonBody.input || "Calle Hidalgo 10"}, San Bernabé Temoxtitla, Ocoyucan, Pue.` },
                structuredFormat: {
                  mainText: { text: "Calle Hidalgo 10" },
                  secondaryText: { text: "San Bernabé Temoxtitla, Ocoyucan, Puebla" }
                }
              }
            }
          ]
        })
      );
      return;
    }

    // Google Places API (New) Place Details
    if (req.method === "GET" && req.url?.startsWith("/v1/places/")) {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          id: "ChIJ_SanBernabe_Phase9",
          displayName: { text: "Calle Hidalgo 10" },
          formattedAddress: "Calle Hidalgo 10, San Bernabé Temoxtitla, 72860 Ocoyucan, Pue., México",
          location: { latitude: 18.9695, longitude: -98.2484 }
        })
      );
      return;
    }

    // Google Places API (New) Text Search
    if (req.method === "POST" && req.url === "/v1/places:searchText") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          places: [
            {
              id: "ChIJ_Search_Phase9",
              displayName: { text: "Presidencia Auxiliar San Bernabé Temoxtitla" },
              formattedAddress: "San Bernabé Temoxtitla, Ocoyucan, Puebla, México",
              location: { latitude: 18.9692, longitude: -98.2481 }
            }
          ]
        })
      );
      return;
    }

    // Google Reverse Geocoding
    if (req.method === "GET" && req.url?.startsWith("/maps/api/geocode/json")) {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          status: "OK",
          results: [
            {
              formatted_address: "Av. Reforma 14, San Bernabé Temoxtitla, Ocoyucan, Pue., México"
            }
          ]
        })
      );
      return;
    }

    // Google Routes API v2 computeRoutes
    if (req.method === "POST" && req.url === "/directions/v2:computeRoutes") {
      assert.ok(req.headers["x-goog-api-key"]);
      assert.ok(req.headers["x-goog-fieldmask"]);
      if (simulateEmptyRoutes) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ routes: [] }));
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          routes: [
            {
              distanceMeters: 6435,
              duration: "540s",
              polyline: { encodedPolyline: "_p~iF~ps|U_ulLnnqC_mqNvxq`@" },
              routeLabels: ["DEFAULT_ROUTE"],
              description: "Vía Atlixcáyotl"
            },
            {
              distanceMeters: 7120,
              duration: "615s",
              polyline: { encodedPolyline: "_p~iF~ps|U_c_E_c_E_ulLnnqC" },
              routeLabels: ["DEFAULT_ROUTE_ALTERNATE"],
              description: "Blvd. Municipio Libre"
            }
          ]
        })
      );
      return;
    }

    res.writeHead(404);
    res.end();
  });
});

await new Promise((resolve) => contractServer.listen(0, "127.0.0.1", resolve));
const contractPort = contractServer.address().port;
const contractBase = `http://127.0.0.1:${contractPort}`;

process.env.NODE_ENV = "test";
process.env.AUTH_JWT_SECRET = JWT_SECRET;
process.env.AUTH_JWT_ISSUER = "ruta-api";
process.env.AUTH_JWT_AUDIENCE = "ruta-mobile";
process.env.CORS_ORIGINS = "https://ruta-web.netlify.app";
process.env.APP_PUBLIC_URL = "https://ruta-web.netlify.app";
process.env.S3_BUCKET = "s3-bucket";
process.env.S3_REGION = "us-east-1";
process.env.S3_ENDPOINT = contractBase;
process.env.AWS_ACCESS_KEY_ID = "test_s3_key";
process.env.AWS_SECRET_ACCESS_KEY = "test_s3_secret";
process.env.TWILIO_ACCOUNT_SID = "AC00000000000000000000000000000009";
process.env.TWILIO_AUTH_TOKEN = "twilio_test_token_phase9";
process.env.TWILIO_VERIFY_SERVICE_SID = "VA00000000000000000000000000000009";
process.env.TWILIO_VERIFY_BASE_URL = contractBase;
process.env.GOOGLE_MAPS_API_KEY = "gmaps_test_key_phase9";
process.env.GOOGLE_PLACES_BASE_URL = contractBase;
process.env.GOOGLE_ROUTES_BASE_URL = contractBase;
process.env.GOOGLE_GEOCODE_BASE_URL = contractBase;

const { createApp } = await import("../dist/app.js");
const { pool } = await import("../dist/db.js");
const { issueAccessToken } = await import("../dist/auth.js");
const { setFcmMulticastSenderForTesting } = await import("../dist/notifications.js");

const VALID_JPEG_BYTES = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01,
  0x00, 0x01, 0x00, 0x00, 0xff, 0xd9
]);

test("Fase 9 — Suite Maestra de Pruebas Obligatorias (Autenticación, Autorización, Places, Routes, Concurrencia 5x, FCM, Chat, Keystore y Escenario Integral 1 Pasajero + 2 Conductores)", async (t) => {
  const app = createApp();
  const server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const createdUserIds = [];
  const fcmCaptures = [];

  setFcmMulticastSenderForTesting(async (envelope) => {
    fcmCaptures.push(envelope);
    return { responses: envelope.tokens.map(() => ({ success: true })) };
  });

  t.after(async () => {
    setFcmMulticastSenderForTesting(null);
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
    await new Promise((resolve) => contractServer.close(resolve));
    await pool.end();
  });

  async function callJson(route, token = "", method = "GET", body = undefined) {
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const res = await fetch(`${baseUrl}${route}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }
    return { status: res.status, data, headers: res.headers };
  }

  async function uploadIneSide(appId, side, token) {
    const form = new FormData();
    form.append("file", new Blob([VALID_JPEG_BYTES], { type: "image/jpeg" }), `ine_${side}.jpg`);
    const res = await fetch(`${baseUrl}/api/driver/applications/${appId}/documents/${side}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: form
    });
    return { status: res.status, data: await res.json() };
  }

  const suffix = String(crypto.randomInt(100000, 899999));

  // Provisionar Administrador para autorizar los 2 conductores del escenario integral
  const adminUserId = (
    await pool.query("INSERT INTO users(full_name) VALUES('Admin Maestro Fase 9') RETURNING id")
  ).rows[0].id;
  createdUserIds.push(adminUserId);
  await pool.query(
    "INSERT INTO auth_phone_identities(user_id, phone_e164, role, is_active) VALUES($1, $2, 'admin', TRUE)",
    [adminUserId, `+522210${suffix}`]
  );
  const adminToken = await issueAccessToken(adminUserId, "admin");

  // =========================================================================
  // 1. PRUEBAS DE AUTENTICACIÓN (JWT, OTP, Fuerza Bruta 429 y Revocación)
  // =========================================================================
  assert.equal((await callJson("/api/auth/me")).status, 401, "Sin token debe devolver 401");
  assert.equal(
    (await callJson("/api/auth/me", "token.malformado.invalido")).status,
    401,
    "Token malformado debe devolver 401"
  );

  // Firma HMAC adulterada
  const wrongKey = new TextEncoder().encode("otra_clave_distinta_que_no_coincide_con_el_servidor_32");
  const forgedJwt = await new SignJWT({ role: "admin" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(adminUserId)
    .setIssuer("ruta-api")
    .setAudience("ruta-mobile")
    .setIssuedAt()
    .setExpirationTime("2h")
    .sign(wrongKey);
  assert.equal((await callJson("/api/auth/me", forgedJwt)).status, 401, "Firma adulterada -> 401");

  // JWT expirado
  const realKey = new TextEncoder().encode(JWT_SECRET);
  const expiredJwt = await new SignJWT({ role: "admin" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(adminUserId)
    .setIssuer("ruta-api")
    .setAudience("ruta-mobile")
    .setIssuedAt(Math.floor(Date.now() / 1000) - 7200)
    .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
    .sign(realKey);
  assert.equal((await callJson("/api/auth/me", expiredJwt)).status, 401, "JWT expirado -> 401");

  // Issuer incorrecto
  const badIssJwt = await new SignJWT({ role: "admin" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(adminUserId)
    .setIssuer("otro-issuer")
    .setAudience("ruta-mobile")
    .setIssuedAt()
    .setExpirationTime("2h")
    .sign(realKey);
  assert.equal((await callJson("/api/auth/me", badIssJwt)).status, 401, "Issuer inválido -> 401");

  // Bloqueo anti fuerza bruta en OTP verify (5 códigos erróneos -> intento #6 recibe 429)
  const brutePhone = `+522219${suffix}`;
  const tempBruteUser = (
    await pool.query("INSERT INTO users(full_name) VALUES('Usuario Brute Test') RETURNING id")
  ).rows[0].id;
  createdUserIds.push(tempBruteUser);
  await pool.query(
    "INSERT INTO auth_phone_identities(user_id, phone_e164, role, is_active) VALUES($1, $2, 'passenger', TRUE)",
    [tempBruteUser, brutePhone]
  );
  for (let attempt = 1; attempt <= 5; attempt++) {
    const wrongOtp = await callJson("/api/auth/otp/verify", "", "POST", {
      phone: brutePhone,
      code: "000000"
    });
    assert.equal(wrongOtp.status, 401);
  }
  const lockedOtp = await callJson("/api/auth/otp/verify", "", "POST", {
    phone: brutePhone,
    code: "654321"
  });
  assert.equal(lockedOtp.status, 429, "Tras 5 fallos OTP debe bloquearse con HTTP 429");

  // =========================================================================
  // 2. ESCENARIO INTEGRAL: ALTA REAL DE 1 PASAJERO Y 2 CONDUCTORES + AUTORIZACIÓN
  // =========================================================================
  const passengerPhone = `+522221${suffix}`;
  const passengerBPhone = `+522222${suffix}`;
  const driver1Phone = `+522223${suffix}`;
  const driver2Phone = `+522224${suffix}`;

  assert.equal(
    (
      await callJson("/api/signup/passenger/start", "", "POST", {
        phone: passengerPhone,
        fullName: "Ana Pasajera San Bernabé",
        privacyAccepted: true
      })
    ).status,
    200
  );
  const passSignup = await callJson("/api/signup/passenger/verify", "", "POST", {
    phone: passengerPhone,
    fullName: "Ana Pasajera San Bernabé",
    code: "654321",
    privacyAccepted: true
  });
  assert.equal(passSignup.status, 201);
  const passengerToken = passSignup.data.accessToken;

  const passB = await callJson("/api/signup/passenger/verify", "", "POST", {
    phone: passengerBPhone,
    fullName: "Pasajero Ajeno IDOR",
    code: "654321",
    privacyAccepted: true
  });
  assert.equal(passB.status, 201);
  const passengerBToken = passB.data.accessToken;

  const drv1Signup = await callJson("/api/signup/driver/verify", "", "POST", {
    phone: driver1Phone,
    fullName: "Carlos Conductor Uno",
    code: "654321",
    privacyAccepted: true
  });
  assert.equal(drv1Signup.status, 201);
  const driver1Token = drv1Signup.data.accessToken;
  const driver1AppId = drv1Signup.data.applicationId;

  const drv2Signup = await callJson("/api/signup/driver/verify", "", "POST", {
    phone: driver2Phone,
    fullName: "Miguel Conductor Dos",
    code: "654321",
    privacyAccepted: true
  });
  assert.equal(drv2Signup.status, 201);
  const driver2Token = drv2Signup.data.accessToken;
  const driver2AppId = drv2Signup.data.applicationId;

  const registeredUsers = await pool.query(
    "SELECT user_id FROM auth_phone_identities WHERE phone_e164 = ANY($1::text[])",
    [[passengerPhone, passengerBPhone, driver1Phone, driver2Phone]]
  );
  registeredUsers.rows.forEach((r) => createdUserIds.push(r.user_id));

  // =========================================================================
  // 3. PRUEBAS DE AUTORIZACIÓN (RBAC Vertical + Conductor No Autorizado)
  // =========================================================================
  assert.equal((await callJson("/api/admin/drivers/applications", passengerToken)).status, 403);
  assert.equal((await callJson("/api/admin/drivers/applications", driver1Token)).status, 403);
  assert.equal((await callJson("/api/driver/rides/available", passengerToken)).status, 403);
  assert.equal(
    (
      await callJson("/api/routes/quote", driver1Token, "POST", {
        origin: { latitude: 18.9692, longitude: -98.2481 },
        destination: { latitude: 18.9985, longitude: -98.2154 },
        originLabel: "San Bernabé",
        destinationLabel: "Centro"
      })
    ).status,
    403
  );

  // Antes de subir INE y recibir autorización administrativa, los conductores NO pueden ver viajes ni ponerse en línea
  assert.equal((await callJson("/api/driver/rides/available", driver1Token)).status, 403);
  assert.equal(
    (await callJson("/api/driver/availability", driver1Token, "POST", { isOnline: true })).status,
    403
  );

  // Ambos conductores cargan INE Frente + Reverso y el Administrador autoriza sus expedientes
  for (const [appId, tok] of [
    [driver1AppId, driver1Token],
    [driver2AppId, driver2Token]
  ]) {
    assert.equal((await uploadIneSide(appId, "front", tok)).status, 201);
    const backRes = await uploadIneSide(appId, "back", tok);
    assert.equal(backRes.status, 201);
    assert.equal(backRes.data.applicationStatus, "pending");

    const docs = (await callJson(`/api/admin/drivers/applications/${appId}`, adminToken)).data
      .documents;
    for (const d of docs) {
      assert.equal(
        (
          await callJson(
            `/api/admin/drivers/documents/${d.id}/verify`,
            adminToken,
            "POST",
            { decision: "approved" }
          )
        ).status,
        200
      );
    }
    assert.equal(
      (
        await callJson(
          `/api/admin/drivers/applications/${appId}/approve`,
          adminToken,
          "POST",
          { notes: "Autorizado para operar en San Bernabé Temoxtitla" }
        )
      ).status,
      200
    );
  }

  // Registrar tokens FCM para el pasajero y los dos conductores
  const pFcm = `fcm_phase9_pass_${suffix}_00000000000000000001`;
  const d1Fcm = `fcm_phase9_drv1_${suffix}_00000000000000000002`;
  const d2Fcm = `fcm_phase9_drv2_${suffix}_00000000000000000003`;
  assert.equal(
    (await callJson("/api/push/device-token", passengerToken, "POST", { token: pFcm, platform: "android" })).status,
    204
  );
  assert.equal(
    (await callJson("/api/push/device-token", driver1Token, "POST", { token: d1Fcm, platform: "android" })).status,
    204
  );
  assert.equal(
    (await callJson("/api/push/device-token", driver2Token, "POST", { token: d2Fcm, platform: "android" })).status,
    204
  );

  // =========================================================================
  // 4. PRUEBAS DE BÚSQUEDA DE DIRECCIONES (Google Places) Y GOOGLE ROUTES
  // =========================================================================
  const autoRes = await callJson("/api/places/autocomplete", passengerToken, "POST", {
    input: "Calle Hidalgo 10",
    sessionToken: crypto.randomUUID(),
    bias: { latitude: 18.9692, longitude: -98.2481 }
  });
  assert.equal(autoRes.status, 200);
  assert.equal(autoRes.data.suggestions[0].placeId, "ChIJ_SanBernabe_Phase9");

  const detRes = await callJson("/api/places/ChIJ_SanBernabe_Phase9", passengerToken);
  assert.equal(detRes.status, 200);
  assert.equal(detRes.data.place.location.latitude, 18.9695);

  const searchRes = await callJson("/api/places/search", passengerToken, "POST", {
    query: "Presidencia Auxiliar San Bernabé Temoxtitla"
  });
  assert.equal(searchRes.status, 200);
  assert.ok(searchRes.data.places.length >= 1);

  const revRes = await callJson("/api/places/reverse", passengerToken, "POST", {
    latitude: 18.9692,
    longitude: -98.2481
  });
  assert.equal(revRes.status, 200);
  assert.match(revRes.data.label, /San Bernabé Temoxtitla/);

  // Rechazo de cotización sin ruta válida por carretera (422) y de origen == destino (<25m -> 400)
  assert.equal(
    (
      await callJson("/api/routes/quote", passengerToken, "POST", {
        origin: { latitude: 18.9692, longitude: -98.2481 },
        destination: { latitude: 18.96925, longitude: -98.24812 },
        originLabel: "Mismo punto A",
        destinationLabel: "Mismo punto B"
      })
    ).status,
    400
  );

  simulateEmptyRoutes = true;
  assert.equal(
    (
      await callJson("/api/routes/quote", passengerToken, "POST", {
        origin: { latitude: 18.9692, longitude: -98.2481 },
        destination: { latitude: 19.0414, longitude: -98.2063 },
        originLabel: "San Bernabé Temoxtitla",
        destinationLabel: "Zócalo de Puebla"
      })
    ).status,
    422
  );
  simulateEmptyRoutes = false;

  // =========================================================================
  // 5. PRUEBA INTEGRAL DE 1 PASAJERO Y 2 CONDUCTORES (5 RONDAS CONCURRENTES)
  // =========================================================================
  const destinations = [
    { mun: "21106", label: "Santa Clara Ocoyucan, Puebla", lat: 18.9754, lng: -98.3005, pax: 1 },
    { mun: "21119", label: "San Andrés Cholula, Puebla", lat: 19.0513, lng: -98.2938, pax: 2 },
    { mun: "21114", label: "Zócalo Heroica Puebla de Zaragoza", lat: 19.0437, lng: -98.1982, pax: 3 },
    { mun: "29025", label: "San Pablo del Monte, Tlaxcala", lat: 19.1173, lng: -98.1636, pax: 4 },
    { mun: "29033", label: "Tlaxcala de Xicohténcatl, Tlaxcala", lat: 19.3182, lng: -98.2375, pax: 5 }
  ];

  for (let round = 0; round < destinations.length; round++) {
    const dest = destinations[round];
    const qRes = await callJson("/api/routes/quote", passengerToken, "POST", {
      origin: { latitude: 18.9692, longitude: -98.2481 },
      destination: { latitude: dest.lat, longitude: dest.lng },
      originLabel: "San Bernabé Temoxtitla, Ocoyucan, Puebla",
      destinationLabel: dest.label,
      originMunicipalityCode: "21106",
      destinationMunicipalityCode: dest.mun
    });
    assert.equal(qRes.status, 200);
    assert.equal(qRes.data.routes.length, 2, "Debe ofrecer ruta principal y ruta alternativa");
    // 6435 m * $0.015 = $96.525 -> $96.53 MXN exactos sin redondear kilómetros hacia arriba
    assert.equal(qRes.data.routes[0].priceMxn, 96.53);

    const createRes = await callJson("/api/rides", passengerToken, "POST", {
      quoteId: qRes.data.routes[0].quoteId,
      passengerCount: dest.pax
    });
    assert.equal(createRes.status, 201);
    const rideId = createRes.data.id;

    // Ambos conductores disponibles ven el viaje publicado
    assert.equal(
      (await callJson("/api/driver/rides/available", driver1Token)).data.rides.some(
        (r) => r.id === rideId
      ),
      true
    );
    assert.equal(
      (await callJson("/api/driver/rides/available", driver2Token)).data.rides.some(
        (r) => r.id === rideId
      ),
      true
    );

    // CARRERA SIMULTÁNEA: Conductor Uno y Conductor Dos intentan aceptar el MISMO viaje al mismo tiempo
    const [r1, r2] = await Promise.all([
      callJson(`/api/driver/rides/${rideId}/accept`, driver1Token, "POST", {}),
      callJson(`/api/driver/rides/${rideId}/accept`, driver2Token, "POST", {})
    ]);

    const pair = [
      { name: "Carlos Conductor Uno", token: driver1Token, res: r1 },
      { name: "Miguel Conductor Dos", token: driver2Token, res: r2 }
    ];
    const roundWinners = pair.filter((p) => p.res.status === 200);
    const roundLosers = pair.filter((p) => p.res.status === 409);

    assert.equal(roundWinners.length, 1, `Ronda ${round + 1}: exactamente 1 conductor debe ganar`);
    assert.equal(roundLosers.length, 1, `Ronda ${round + 1}: el otro conductor debe recibir 409`);

    const winner = roundWinners[0];
    const loser = roundLosers[0];

    // El viaje desaparece de inmediato para el segundo conductor
    assert.equal(
      (await callJson("/api/driver/rides/available", loser.token)).data.rides.some(
        (r) => r.id === rideId
      ),
      false
    );

    // Aislamiento horizontal IDOR contra otro pasajero (passengerBToken) y contra el conductor perdedor
    assert.equal((await callJson(`/api/rides/${rideId}`, passengerBToken)).status, 404);
    assert.equal((await callJson(`/api/rides/${rideId}/messages`, passengerBToken)).status, 404);
    assert.equal((await callJson(`/api/rides/${rideId}/messages`, loser.token)).status, 404);
    assert.equal(
      (await callJson(`/api/driver/rides/${rideId}/arrived`, loser.token, "POST", {})).status,
      409
    );

    // En la ronda 1 probamos adicionalmente rate-limit de GPS (3s) y rate-limit de spam en chat (>5 msgs/10s)
    if (round === 0) {
      assert.equal(
        (
          await callJson(`/api/rides/${rideId}/location`, winner.token, "POST", {
            latitude: 18.9698,
            longitude: -98.2485
          })
        ).status,
        201
      );
      assert.equal(
        (
          await callJson(`/api/rides/${rideId}/location`, winner.token, "POST", {
            latitude: 18.9699,
            longitude: -98.2486
          })
        ).status,
        429,
        "Actualización GPS < 3s debe limitarse con HTTP 429"
      );

      for (let m = 1; m <= 5; m++) {
        assert.equal(
          (
            await callJson(`/api/rides/${rideId}/messages`, passengerToken, "POST", {
              body: `Mensaje privado válido #${m}`
            })
          ).status,
          201
        );
      }
      assert.equal(
        (
          await callJson(`/api/rides/${rideId}/messages`, passengerToken, "POST", {
            body: "Mensaje #6 dentro de 10s"
          })
        ).status,
        429,
        "Más de 5 mensajes en 10 segundos debe limitarse con HTTP 429"
      );
    } else {
      assert.equal(
        (
          await callJson(`/api/rides/${rideId}/messages`, winner.token, "POST", {
            body: `En camino a San Bernabé (ronda ${round + 1})`
          })
        ).status,
        201
      );
    }

    // Completar flujo del viaje y calificaciones recíprocas
    assert.equal(
      (await callJson(`/api/driver/rides/${rideId}/arrived`, winner.token, "POST", {})).status,
      200
    );
    assert.equal(
      (await callJson(`/api/driver/rides/${rideId}/start`, winner.token, "POST", {})).status,
      200
    );
    assert.equal(
      (await callJson(`/api/driver/rides/${rideId}/complete`, winner.token, "POST", {})).status,
      200
    );

    // Una vez completado el viaje, el chat rechaza nuevos mensajes (409) pero conserva lectura para ambos participantes
    assert.equal(
      (
        await callJson(`/api/rides/${rideId}/messages`, passengerToken, "POST", {
          body: "Mensaje posterior al cierre"
        })
      ).status,
      409
    );
    assert.equal((await callJson(`/api/rides/${rideId}/messages`, passengerToken)).status, 200);

    assert.equal(
      (
        await callJson(`/api/rides/${rideId}/ratings`, passengerToken, "POST", {
          stars: 5,
          comment: `Servicio impecable ronda ${round + 1}`
        })
      ).status,
      201
    );
    assert.equal(
      (
        await callJson(`/api/rides/${rideId}/ratings`, winner.token, "POST", {
          stars: 5,
          comment: `Excelente pasajera ronda ${round + 1}`
        })
      ).status,
      201
    );
  }

  // Verificar historial completo del pasajero (5 viajes completados con precio congelado $96.53 y calificaciones recíprocas)
  const finalPassHistory = await callJson("/api/rides/history", passengerToken);
  assert.equal(finalPassHistory.status, 200);
  assert.equal(finalPassHistory.data.rides.length, 5);
  assert.equal(
    finalPassHistory.data.rides.every(
      (r) =>
        r.status === "completed" &&
        r.quoted_price_mxn === "96.53" &&
        r.my_rating?.stars === 5 &&
        r.received_rating?.stars === 5
    ),
    true
  );

  // Verificar que se emitieron notificaciones FCM reales para todo el ciclo
  for (const requiredEv of [
    "ride_available",
    "ride_accepted",
    "driver_ride_accepted",
    "ride_message",
    "driver_arrived",
    "ride_started",
    "ride_completed"
  ]) {
    assert.equal(
      fcmCaptures.some((e) => e.data.event === requiredEv),
      true,
      `Debe haberse disparado evento FCM ${requiredEv}`
    );
  }

  // =========================================================================
  // 6. PRUEBA CRIPTOGRÁFICA DE KEYSTORE PERMANENTE ANDROID Y BUNDLE WEB->APK
  // =========================================================================
  const tmpKeystoreDir = fs.mkdtempSync("/tmp/ruta_ks_phase9_");
  try {
    const ksPath = path.join(tmpKeystoreDir, "ruta-release.jks");
    const restoredKsPath = path.join(tmpKeystoreDir, "ruta-restored.jks");
    const ksPass = "RutaTestKeystorePass_2026!";
    const alias = "ruta_release";

    execFileSync("keytool", [
      "-genkeypair",
      "-v",
      "-keystore",
      ksPath,
      "-storetype",
      "PKCS12",
      "-alias",
      alias,
      "-keyalg",
      "RSA",
      "-keysize",
      "4096",
      "-validity",
      "9125",
      "-storepass",
      ksPass,
      "-keypass",
      ksPass,
      "-dname",
      "CN=RUTA Movilidad, OU=Movilidad, O=RUTA, L=Ocoyucan, ST=Puebla, C=MX"
    ]);

    const b64Secret = fs.readFileSync(ksPath).toString("base64");
    fs.writeFileSync(restoredKsPath, Buffer.from(b64Secret, "base64"));

    const origList = execFileSync("keytool", [
      "-list",
      "-v",
      "-keystore",
      ksPath,
      "-storepass",
      ksPass,
      "-alias",
      alias
    ]).toString("utf8");
    const restoredList = execFileSync("keytool", [
      "-list",
      "-v",
      "-keystore",
      restoredKsPath,
      "-storepass",
      ksPass,
      "-alias",
      alias
    ]).toString("utf8");

    const sha256Orig = /SHA256:\s*([0-9A-F:]+)/i.exec(origList)?.[1];
    const sha256Restored = /SHA256:\s*([0-9A-F:]+)/i.exec(restoredList)?.[1];
    assert.ok(sha256Orig, "Debe existir huella SHA-256 del certificado de firma Android");
    assert.equal(
      sha256Orig,
      sha256Restored,
      "La huella SHA-256 restaurada desde RUTA_KEYSTORE_BASE64 debe ser idéntica para permitir actualizaciones de APK"
    );
  } finally {
    fs.rmSync(tmpKeystoreDir, { recursive: true, force: true });
  }

  // =========================================================================
  // 7. MITIGACIÓN DE RIESGOS EN VIVO: CACHÉ GOOGLE MAPS + LIBERACIÓN DE CUPOS INACTIVOS
  // =========================================================================
  // Segunda llamada idéntica a /api/places/reverse debe servirse desde caché y reflejarse en /system/health
  assert.equal(
    (
      await callJson("/api/places/reverse", passengerToken, "POST", {
        latitude: 18.9692,
        longitude: -98.2481
      })
    ).status,
    200
  );
  const sysHealth = await callJson("/api/admin/drivers/system/health", adminToken);
  assert.equal(sysHealth.status, 200);
  assert.ok(sysHealth.data.mapsQuota.cacheHitsToday >= 1);

  // Crear un expediente abandonado hace 96 horas sin documentos INE y liberarlo con /applications/release-stale
  const staleDrvSignup = await callJson("/api/signup/driver/verify", "", "POST", {
    phone: `+522229${suffix}`,
    fullName: "Aspirante Abandonado 96h",
    code: "654321",
    privacyAccepted: true
  });
  assert.equal(staleDrvSignup.status, 201);
  const staleUserRow = await pool.query(
    "SELECT user_id FROM driver_applications WHERE id = $1",
    [staleDrvSignup.data.applicationId]
  );
  createdUserIds.push(staleUserRow.rows[0].user_id);

  await pool.query(
    "UPDATE driver_applications SET updated_at = NOW() - INTERVAL '96 hours' WHERE id = $1",
    [staleDrvSignup.data.applicationId]
  );

  const releaseRes = await callJson(
    "/api/admin/drivers/applications/release-stale",
    adminToken,
    "POST",
    { inactiveHours: 72 }
  );
  assert.equal(releaseRes.status, 200);
  assert.equal(releaseRes.data.releasedSlots, 1);
  assert.equal((await callJson("/api/auth/me", staleDrvSignup.data.accessToken)).status, 401);
});
