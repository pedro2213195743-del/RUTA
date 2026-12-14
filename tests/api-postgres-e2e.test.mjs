import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

if (!globalThis.crypto) {
  globalThis.crypto = crypto.webcrypto;
}

if (!process.env.DATABASE_URL) {
  throw new Error("Define DATABASE_URL apuntando a una base PostgreSQL de pruebas descartable.");
}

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

test("Flujo integral HTTP + PostgreSQL (salud, X-Request-Id, /auth/me, monitoreo admin, CORS, revocación JWT, viaje completo, GPS, chat, SOS, calificaciones y reportes)", async (t) => {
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
    await pool.end();
  });

  // 1. Health, readiness, X-Request-Id & aligned version
  const healthRes = await fetch(`${baseUrl}/api/health/ready`);
  assert.equal(healthRes.status, 200);
  assert.ok(healthRes.headers.get("x-request-id"), "Debe emitir cabecera X-Request-Id");
  const healthBody = await healthRes.json();
  assert.equal(healthBody.status, "ok");
  assert.equal(healthBody.database, "connected");
  assert.equal(healthBody.version, APP_VERSION);

  // 2. CORS origin check (403 on unauthorized origin, 200 on allowed origin)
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

  // 3b. Fase 3: Verificación de identidad de sesión GET /api/auth/me y monitoreo GET /api/admin/drivers/system/health
  const unauthMe = await apiCall("/api/auth/me", "");
  assert.equal(unauthMe.status, 401);

  const passMe = await apiCall("/api/auth/me", passengerToken);
  assert.equal(passMe.status, 200);
  assert.equal(passMe.data.user.role, "passenger");
  assert.equal(passMe.data.user.phone, phone1);

  const nonAdminSysHealth = await apiCall("/api/admin/drivers/system/health", driverToken);
  assert.equal(nonAdminSysHealth.status, 403);

  const adminSysHealth = await apiCall("/api/admin/drivers/system/health", adminToken);
  assert.equal(adminSysHealth.status, 200);
  assert.equal(adminSysHealth.data.database, "connected");
  assert.equal(adminSysHealth.data.storage.bucket, "ruta-private-documents");
  assert.equal(adminSysHealth.data.metrics.http5xxCount, 0);

  // 4. Validación UUID en rutas parametrizadas (400 en lugar de 500)
  const badUuid = await apiCall("/api/rides/not-a-valid-uuid", passengerToken);
  assert.equal(badUuid.status, 400);

  // 5. Expediente de conductor + revisión documental e historial por administrador
  const createdApp = await apiCall("/api/driver/applications", driverToken, "POST", {});
  assert.equal(createdApp.status, 201);
  const applicationId = createdApp.data.applicationId;

  const unauthDriverRides = await apiCall("/api/driver/rides/available", driverToken);
  assert.equal(unauthDriverRides.status, 403);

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

  const mineDocs = await apiCall("/api/driver/applications/mine", driverToken);
  assert.equal(mineDocs.status, 200);
  assert.equal(mineDocs.data.documents.length, 2);
  assert.ok(mineDocs.data.documents.every((d) => typeof d.id === "string"));

  const v1 = await apiCall(`/api/admin/drivers/documents/${docFront}/verify`, adminToken, "POST", {
    decision: "correction_required"
  });
  assert.equal(v1.status, 200);
  assert.equal(v1.data.applicationStatus, "correction_required");

  const v2 = await apiCall(`/api/admin/drivers/documents/${docBack}/verify`, adminToken, "POST", {
    decision: "approved"
  });
  assert.equal(v2.status, 200);
  assert.equal(v2.data.applicationStatus, "correction_required");

  const v3 = await apiCall(`/api/admin/drivers/documents/${docFront}/verify`, adminToken, "POST", {
    decision: "approved"
  });
  assert.equal(v3.status, 200);
  assert.equal(v3.data.applicationStatus, "under_review");

  const approved = await apiCall(
    `/api/admin/drivers/applications/${applicationId}/approve`,
    adminToken,
    "POST",
    {}
  );
  assert.equal(approved.status, 200);
  assert.equal(approved.data.status, "authorized");

  const driverMeAfterApprove = await apiCall("/api/auth/me", driverToken);
  assert.equal(driverMeAfterApprove.status, 200);
  assert.equal(driverMeAfterApprove.data.user.driverApplication.status, "authorized");

  const appDetail = await apiCall(`/api/admin/drivers/applications/${applicationId}`, adminToken);
  assert.equal(appDetail.status, 200);
  assert.equal(appDetail.data.full_name, "Conductor E2E");
  assert.ok(Array.isArray(appDetail.data.history) && appDetail.data.history.length >= 4);

  // 6. Cotización y creación de viaje por pasajero + bloqueo de viaje duplicado
  const quoteId = (
    await pool.query(
      `INSERT INTO route_quotes(user_id, origin_label, destination_label, origin_lat, origin_lng,
         destination_lat, destination_lng, route_polyline, route_meters, price_mxn, expires_at)
       VALUES($1, 'San Bernabé Temoxtitla', 'Angelópolis', 18.9692, -98.2481, 19.0163, -98.2314, '_p~iF~ps|U_ulLnnqC', 4500, 67.50, NOW() + INTERVAL '10 minutes')
       RETURNING id`,
      [passengerUser]
    )
  ).rows[0].id;

  const quoteId2 = (
    await pool.query(
      `INSERT INTO route_quotes(user_id, origin_label, destination_label, origin_lat, origin_lng,
         destination_lat, destination_lng, route_polyline, route_meters, price_mxn, expires_at)
       VALUES($1, 'San Bernabé Temoxtitla', 'CAPU', 18.9692, -98.2481, 19.0748, -98.2045, '_p~iF~ps|U_ulLnnqC', 5000, 75.00, NOW() + INTERVAL '10 minutes')
       RETURNING id`,
      [passengerUser]
    )
  ).rows[0].id;

  const createdRide = await apiCall("/api/rides", passengerToken, "POST", {
    quoteId,
    passengerCount: 2
  });
  assert.equal(createdRide.status, 201);
  const rideId = createdRide.data.id;

  const duplicateRide = await apiCall("/api/rides", passengerToken, "POST", {
    quoteId: quoteId2,
    passengerCount: 1
  });
  assert.equal(duplicateRide.status, 409);
  assert.equal(duplicateRide.data.activeRideId, rideId);

  const activePassenger = await apiCall("/api/passenger/rides/active", passengerToken);
  assert.equal(activePassenger.status, 200);
  assert.equal(activePassenger.data.ride.id, rideId);

  // 7. Ciclo completo del conductor
  const availList = await apiCall("/api/driver/rides/available", driverToken);
  assert.equal(availList.status, 200);
  assert.ok(availList.data.rides.some((r) => r.id === rideId));

  const acceptedRide = await apiCall(`/api/driver/rides/${rideId}/accept`, driverToken, "POST", {});
  assert.equal(acceptedRide.status, 200);

  const prematureStart = await apiCall(
    `/api/driver/rides/${rideId}/start`,
    driverToken,
    "POST",
    {}
  );
  assert.equal(prematureStart.status, 409);

  const gps1 = await apiCall(`/api/rides/${rideId}/location`, driverToken, "POST", {
    latitude: 18.9695,
    longitude: -98.2479
  });
  assert.equal(gps1.status, 201);

  const gps2 = await apiCall(`/api/rides/${rideId}/location`, driverToken, "POST", {
    latitude: 18.9701,
    longitude: -98.2471
  });
  assert.equal(gps2.status, 429);

  const passengerLoc = await apiCall(`/api/rides/${rideId}/location`, passengerToken);
  assert.equal(passengerLoc.status, 200);
  assert.equal(passengerLoc.data.location.latitude, 18.9695);
  assert.equal("user_id" in passengerLoc.data.location, false);

  const arrived = await apiCall(`/api/driver/rides/${rideId}/arrived`, driverToken, "POST", {});
  assert.equal(arrived.status, 200);

  const started = await apiCall(`/api/driver/rides/${rideId}/start`, driverToken, "POST", {});
  assert.equal(started.status, 200);

  const msgSent = await apiCall(`/api/rides/${rideId}/messages`, passengerToken, "POST", {
    body: "Estoy afuera de la entrada principal."
  });
  assert.equal(msgSent.status, 201);

  const msgList = await apiCall(`/api/rides/${rideId}/messages`, driverToken);
  assert.equal(msgList.status, 200);
  assert.equal(msgList.data.messages.length, 1);
  assert.equal(msgList.data.messages[0].is_mine, false);

  const shared = await apiCall(`/api/rides/${rideId}/share`, passengerToken, "POST", {});
  assert.equal(shared.status, 201);
  const sharePath = new URL(shared.data.url).pathname;
  const pubRes = await fetch(`${baseUrl}${sharePath}`);
  assert.equal(pubRes.status, 200);
  assert.match(pubRes.headers.get("cache-control") || "", /no-store/);

  const revoked = await apiCall(
    `/api/rides/${rideId}/share/${shared.data.id}`,
    passengerToken,
    "DELETE"
  );
  assert.equal(revoked.status, 200);
  const pubAfterRevoke = await fetch(`${baseUrl}${sharePath}`);
  assert.equal(pubAfterRevoke.status, 404);

  const sos1 = await apiCall(`/api/rides/${rideId}/sos`, passengerToken, "POST", {
    location: { latitude: 18.99, longitude: -98.24 }
  });
  assert.equal(sos1.status, 201);
  const sos2 = await apiCall(`/api/rides/${rideId}/sos`, passengerToken, "POST", {});
  assert.equal(sos2.status, 429);

  const completed = await apiCall(`/api/driver/rides/${rideId}/complete`, driverToken, "POST", {});
  assert.equal(completed.status, 200);

  const pRate = await apiCall(`/api/rides/${rideId}/ratings`, passengerToken, "POST", {
    stars: 5,
    comment: "Excelente servicio"
  });
  assert.equal(pRate.status, 201);

  const dupRate = await apiCall(`/api/rides/${rideId}/ratings`, passengerToken, "POST", {
    stars: 4,
    comment: "Duplicado"
  });
  assert.equal(dupRate.status, 409);

  // 8. Panel administrativo y reportes America/Mexico_City
  const dash = await apiCall("/api/admin/drivers/dashboard/summary", adminToken);
  assert.equal(dash.status, 200);
  assert.ok(dash.data.rides.completed_today >= 1);

  const todayMx = formatIsoDateInTimeZone(new Date(), "America/Mexico_City");
  const report = await apiCall(
    `/api/admin/drivers/reports?from=${todayMx}&to=${todayMx}&groupBy=day`,
    adminToken
  );
  assert.equal(report.status, 200);
  assert.ok(Number(report.data.totals.completed) >= 1);
  assert.ok(Number(report.data.totals.gross_driver_fare_mxn) >= 67.5);

  // 9. Revocación inmediata de sesión (v15)
  await pool.query("UPDATE auth_phone_identities SET is_active=FALSE WHERE user_id=$1", [
    passengerUser
  ]);
  const revokedSession = await apiCall(`/api/rides/${rideId}`, passengerToken);
  assert.equal(revokedSession.status, 401);
});
