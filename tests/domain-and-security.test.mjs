import { execFileSync } from "node:child_process";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

async function importTypeScriptModule(relPath) {
  const fullPath = path.join(rootDir, relPath);
  const tsSource = fs.readFileSync(fullPath, "utf8");
  const transpiled = ts.transpileModule(tsSource, {
    compilerOptions: {
      module: ts.ModuleKind.ES2022,
      target: ts.ScriptTarget.ES2022
    }
  }).outputText;
  const dataUrl = `data:text/javascript;base64,${Buffer.from(transpiled, "utf8").toString("base64")}`;
  return import(dataUrl);
}

async function loadDomainModule() {
  const distPath = path.join(rootDir, "dist", "domain.js");
  if (fs.existsSync(distPath)) {
    return import(distPath);
  }
  return importTypeScriptModule("src/domain.ts");
}

async function loadLoggerModule() {
  const distPath = path.join(rootDir, "dist", "logger.js");
  if (fs.existsSync(distPath)) {
    return import(distPath);
  }
  throw new Error("Compila primero con npm run build para verificar dist/logger.js");
}

async function loadWebUtilsModule() {
  return importTypeScriptModule("web/src/utils.ts");
}

test("Tarifa RUTA ($15 MXN/km) coincide con redondeo exacto en centavos sin deriva flotante", async () => {
  const { priceForMeters } = await loadDomainModule();
  assert.equal(priceForMeters(1000), 15.0);
  assert.equal(priceForMeters(1001), 15.02);
  assert.equal(priceForMeters(2500), 37.5);
  assert.equal(priceForMeters(3333), 50.0);
  assert.equal(priceForMeters(7435), 111.53); // 7435 * 0.015 = 111.525 -> 111.53
  assert.equal(priceForMeters(1), 0.02);

  for (let m = 1; m <= 2000; m++) {
    const jsPrice = priceForMeters(m);
    const thousandths = m * 15;
    const cents = Math.floor((thousandths + 5) / 10);
    assert.equal(Math.round(jsPrice * 100), cents, `Discrepancia en ${m} metros`);
  }

  assert.throws(() => priceForMeters(0), RangeError);
  assert.throws(() => priceForMeters(-100), RangeError);
  assert.throws(() => priceForMeters(12.5), RangeError);
});

test("Normalización de teléfonos celulares mexicanos E.164 (+52)", async () => {
  const { normalizeMexicanPhone } = await loadDomainModule();
  assert.equal(normalizeMexicanPhone("2213195743"), "+522213195743");
  assert.equal(normalizeMexicanPhone("221 319 5743"), "+522213195743");
  assert.equal(normalizeMexicanPhone("(221) 319-5743"), "+522213195743");
  assert.equal(normalizeMexicanPhone("+522213195743"), "+522213195743");
  assert.equal(normalizeMexicanPhone("52 221 319 5743"), "+522213195743");
  assert.equal(normalizeMexicanPhone("12345"), null);
  assert.equal(normalizeMexicanPhone("+14155552671"), null);
  assert.equal(normalizeMexicanPhone(null), null);
});

test("Validación de firmas binarias reales (magic bytes) para fotografías INE", async () => {
  const { detectImageType } = await loadDomainModule();
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0]);
  const heic = Buffer.from("00000018667479706865696300000000", "hex");
  const fakeExe = Buffer.from("MZ executable spoofed as image/jpeg", "utf8");

  assert.equal(detectImageType(jpeg), "image/jpeg");
  assert.equal(detectImageType(png), "image/png");
  assert.equal(detectImageType(heic), "image/heic");
  assert.equal(detectImageType(fakeExe), null);
  assert.equal(detectImageType(Buffer.alloc(2)), null);
});

test("Validación UUID, escape HTML y transición documental de INE", async () => {
  const { isUuid, escapeHtml, computeApplicationDocStatus } = await loadDomainModule();
  assert.equal(isUuid("550e8400-e29b-41d4-a716-446655440000"), true);
  assert.equal(isUuid("not-a-uuid"), false);
  assert.equal(isUuid("550e8400-e29b-41d4-a716-44665544000Z"), false);

  assert.equal(
    escapeHtml(`<script>alert("xss" & '1')</script>`),
    "&lt;script&gt;alert(&quot;xss&quot; &amp; &#39;1&#39;)&lt;/script&gt;"
  );

  assert.equal(computeApplicationDocStatus(["approved", "pending"]), "under_review");
  assert.equal(
    computeApplicationDocStatus(["correction_required", "approved"]),
    "correction_required"
  );
  assert.equal(computeApplicationDocStatus(["approved", "approved"]), "under_review");
});

test("Frontend utils: decodificación de polilínea, proyección SVG, duraciones y protección CSV", async () => {
  const {
    decodePolyline,
    projectPolylineToSvg,
    formatDurationLabel,
    sanitizeCsvCell
  } = await loadWebUtilsModule();

  const pts = decodePolyline("_p~iF~ps|U_ulLnnqC_mqNvxq`@");
  assert.equal(pts.length, 3);
  assert.ok(Math.abs(pts[0][0] - 38.5) < 1e-4);
  assert.ok(Math.abs(pts[0][1] - -120.2) < 1e-4);
  assert.ok(Math.abs(pts[2][0] - 43.252) < 1e-4);

  const svg = projectPolylineToSvg(pts);
  assert.ok(svg && svg.path.startsWith("M"));

  assert.equal(formatDurationLabel("785s"), "13 min");
  assert.equal(formatDurationLabel("4500s"), "1 h 15 min");
  assert.equal(formatDurationLabel("15s"), "1 min");

  assert.equal(sanitizeCsvCell("=1+1"), `"'=1+1"`);
  assert.equal(sanitizeCsvCell("  +CMD|' /C calc'!A0"), `"'  +CMD|' /C calc'!A0"`);
  assert.equal(sanitizeCsvCell("@SUM(A1:A5)"), `"'@SUM(A1:A5)"`);
  assert.equal(sanitizeCsvCell('-2+3"quote'), `"'-2+3""quote"`);
  assert.equal(sanitizeCsvCell(150.25), `"150.25"`);
});

test("Integridad estructural de migraciones SQL (000 a 021) y configuración CI/Netlify", () => {
  const migrationsDir = path.join(rootDir, "migrations");
  const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort();
  assert.equal(files.length, 22, "Deben existir exactamente las migraciones 000 a 021");
  files.forEach((file, idx) => {
    const prefix = String(idx).padStart(3, "0");
    assert.ok(file.startsWith(`${prefix}_`), `Orden numérico esperado ${prefix}_ en ${file}`);
  });

  const netlifyToml = fs.readFileSync(path.join(rootDir, "netlify.toml"), "utf8");
  assert.match(netlifyToml, /base\s*=\s*"web"/);
  assert.match(netlifyToml, /publish\s*=\s*"dist"/);
  assert.match(netlifyToml, /X-Content-Type-Options\s*=\s*"nosniff"/);
  assert.match(netlifyToml, /Strict-Transport-Security/);
});

test("Fase 2 — Alineación estricta de versiones entre Backend, Frontend, Android y CI", async () => {
  const { APP_VERSION } = await loadDomainModule();
  const rootPkg = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf8"));
  const webPkg = JSON.parse(fs.readFileSync(path.join(rootDir, "web", "package.json"), "utf8"));
  const webHtml = fs.readFileSync(path.join(rootDir, "web", "index.html"), "utf8");
  const gradleKts = fs.readFileSync(
    path.join(rootDir, "android", "app", "build.gradle.kts"),
    "utf8"
  );

  assert.equal(rootPkg.version, APP_VERSION);
  assert.equal(webPkg.version, APP_VERSION);
  assert.ok(webHtml.includes(`v${APP_VERSION}`));

  const versionNameMatch = /versionName\s*=\s*"([^"]+)"/.exec(gradleKts);
  const versionCodeMatch = /versionCode\s*=\s*(\d+)/.exec(gradleKts);
  assert.ok(versionNameMatch);
  assert.ok(versionCodeMatch);
  assert.equal(versionNameMatch[1], APP_VERSION);
  assert.ok(Number(versionCodeMatch[1]) >= 18);
});

test("Fase 2 — Seguridad Android, firma permanente vía GitHub Secrets y ausencia de contraseñas fijas", () => {
  const ciYml = fs.readFileSync(path.join(rootDir, ".github", "workflows", "ci.yml"), "utf8");
  const gradleKts = fs.readFileSync(
    path.join(rootDir, "android", "app", "build.gradle.kts"),
    "utf8"
  );
  const rootGitignore = fs.readFileSync(path.join(rootDir, ".gitignore"), "utf8");
  const androidGitignore = fs.readFileSync(
    path.join(rootDir, "android", ".gitignore"),
    "utf8"
  );
  const manifestXml = fs.readFileSync(
    path.join(rootDir, "android", "app", "src", "main", "AndroidManifest.xml"),
    "utf8"
  );
  const netSecXml = fs.readFileSync(
    path.join(
      rootDir,
      "android",
      "app",
      "src",
      "main",
      "res",
      "xml",
      "network_security_config.xml"
    ),
    "utf8"
  );
  const extractionXml = fs.readFileSync(
    path.join(
      rootDir,
      "android",
      "app",
      "src",
      "main",
      "res",
      "xml",
      "data_extraction_rules.xml"
    ),
    "utf8"
  );
  const mainActivityKt = fs.readFileSync(
    path.join(
      rootDir,
      "android",
      "app",
      "src",
      "main",
      "java",
      "mx",
      "ruta",
      "movilidad",
      "MainActivity.kt"
    ),
    "utf8"
  );
  const nativeBridgeKt = fs.readFileSync(
    path.join(
      rootDir,
      "android",
      "app",
      "src",
      "main",
      "java",
      "mx",
      "ruta",
      "movilidad",
      "RutaNativeBridge.kt"
    ),
    "utf8"
  );

  assert.doesNotMatch(ciYml, /keytool\s+-genkeypair/);
  assert.doesNotMatch(ciYml, /-storepass\s+\S+/);
  assert.doesNotMatch(ciYml, /-keypass\s+\S+/);
  assert.doesNotMatch(ciYml, /POSTGRES_PASSWORD:/);
  assert.doesNotMatch(ciYml, /\.zip/);
  assert.match(ciYml, /secrets\.RUTA_KEYSTORE_BASE64/);
  assert.match(ciYml, /secrets\.RUTA_KEYSTORE_PASSWORD/);
  assert.match(ciYml, /secrets\.RUTA_KEY_ALIAS/);
  assert.match(ciYml, /secrets\.RUTA_KEY_PASSWORD/);

  assert.doesNotMatch(gradleKts, /signingConfigs\.getByName\("debug"\)/);
  assert.match(gradleKts, /throw GradleException/);
  assert.match(gradleKts, /isMinifyEnabled\s*=\s*true/);

  for (const pattern of ["*.jks", "*.keystore", "*.p12", "*.pem", "*.key", "google-services.json", "ruta.properties"]) {
    assert.ok(rootGitignore.includes(pattern));
    assert.ok(androidGitignore.includes(pattern));
  }

  assert.match(manifestXml, /android:allowBackup="false"/);
  assert.match(manifestXml, /android:fullBackupContent="false"/);
  assert.match(manifestXml, /android:dataExtractionRules="@xml\/data_extraction_rules"/);
  assert.match(manifestXml, /android:networkSecurityConfig="@xml\/network_security_config"/);
  assert.match(manifestXml, /android:usesCleartextTraffic="false"/);
  assert.match(manifestXml, /android:windowSoftInputMode="adjustResize"/);
  assert.match(netSecXml, /cleartextTrafficPermitted="false"/);
  assert.match(extractionXml, /exclude domain="sharedpref"/);

  assert.match(mainActivityKt, /WebView\.setWebContentsDebuggingEnabled\(BuildConfig\.DEBUG\)/);
  assert.match(mainActivityKt, /WindowInsetsCompat\.Type\.ime\(\)/);
  assert.match(mainActivityKt, /MIXED_CONTENT_NEVER_ALLOW/);
  assert.match(mainActivityKt, /FLAG_SECURE/);
  assert.match(nativeBridgeKt, /FirebaseApp\.getApps\(context\)\.isEmpty\(\)/);
  assert.match(nativeBridgeKt, /VISIBILITY_PRIVATE/);
});

test("Fase 3 — Infraestructura Real: eliminación total de ntfy.sh/demoApi/localStorage provisional, lockfiles y redacción de logs", async () => {
  const webSrcDir = path.join(rootDir, "web", "src");

  for (const removedFile of ["proSync.ts", "proTypes.ts", "demoApi.ts"]) {
    assert.equal(fs.existsSync(path.join(webSrcDir, removedFile)), false);
  }

  const webFiles = fs
    .readdirSync(webSrcDir)
    .filter((f) => f.endsWith(".ts") || f.endsWith(".tsx"));
  assert.ok(webFiles.length >= 7);

  for (const file of webFiles) {
    const content = fs.readFileSync(path.join(webSrcDir, file), "utf8");
    assert.doesNotMatch(content, /ntfy\.sh|ruta_puebla_v/i);
    assert.doesNotMatch(content, /EXPECTED_K2|unlockAdmin/);
    assert.doesNotMatch(content, /demoApi|isDemoMode/);
    assert.doesNotMatch(content, /localStorage/);
    assert.doesNotMatch(content, /project-osrm|calcOsrm/);
    assert.doesNotMatch(content, /roundUpToTen|calcRutaFare/);
  }

  for (const viewFile of ["App.tsx", "AuthView.tsx", "PassengerView.tsx", "ProDriverView.tsx", "AdminPanel.tsx"]) {
    const content = fs.readFileSync(path.join(webSrcDir, viewFile), "utf8");
    assert.match(content, /from\s+"\.\/api"/);
  }

  assert.equal(fs.existsSync(path.join(rootDir, "package-lock.json")), true);
  assert.equal(fs.existsSync(path.join(rootDir, "web", "package-lock.json")), true);

  const { redactSensitiveText } = await loadLoggerModule();
  const masked = redactSensitiveText(
    "Error con Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig para +522213195743"
  );
  assert.doesNotMatch(masked, /eyJhbGciOiJIUzI1NiJ9/);
  assert.doesNotMatch(masked, /221319/);
  assert.match(masked, /Bearer \[REDACTED\]/);
  assert.match(masked, /\+52\*{6}5743/);
});

test("Fase 4 — Validación geográfica de México, precisión GPS y transferencia exacta de coordenadas a Google Maps y Waze", async () => {
  const {
    SAN_BERNABE_TEMOXTITLA_CENTER,
    isValidMexicoCoordinate,
    separationMetersBetweenPoints
  } = await loadDomainModule();
  const {
    classifyGpsAccuracy,
    createPlacesSessionToken,
    buildGoogleMapsNavigationUrl,
    buildWazeNavigationUrl
  } = await loadWebUtilsModule();

  // 1. Centro inicial en San Bernabé Temoxtitla, Ocoyucan, Puebla y límites de México
  assert.equal(
    isValidMexicoCoordinate(
      SAN_BERNABE_TEMOXTITLA_CENTER.latitude,
      SAN_BERNABE_TEMOXTITLA_CENTER.longitude
    ),
    true
  );
  assert.equal(isValidMexicoCoordinate(19.0414, -98.2063), true); // Puebla
  assert.equal(isValidMexicoCoordinate(19.3182, -98.2375), true); // Tlaxcala
  assert.equal(isValidMexicoCoordinate(0, 0), false); // Null Island bloqueado
  assert.equal(isValidMexicoCoordinate(40.7128, -74.006), false); // Fuera de México bloqueado
  assert.equal(isValidMexicoCoordinate(Number.NaN, -98.2), false);

  // 2. Separación mínima entre origen y destino
  assert.equal(separationMetersBetweenPoints(18.9692, -98.2481, 18.9692, -98.2481), 0);
  assert.ok(separationMetersBetweenPoints(18.9692, -98.2481, 19.0312, -98.2326) > 6500);

  // 3. Clasificación de precisión GPS visible al usuario
  assert.equal(classifyGpsAccuracy(12).tier, "high");
  assert.equal(classifyGpsAccuracy(42).tier, "medium");
  assert.equal(classifyGpsAccuracy(135).tier, "low");
  assert.equal(classifyGpsAccuracy(null).tier, "unknown");

  // 4. Token UUID v4 para sesiones de Google Places Autocomplete
  const tok = createPlacesSessionToken();
  assert.match(tok, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);

  // 5. Transferencia exacta de coordenadas de origen y destino hacia Google Maps y Waze
  const gmapsUrl = buildGoogleMapsNavigationUrl({
    originLat: 18.9692,
    originLng: -98.2481,
    destinationLat: 19.0312,
    destinationLng: -98.2326,
    destinationLabel: "Centro Comercial Angelópolis"
  });
  const parsedGmaps = new URL(gmapsUrl);
  assert.equal(parsedGmaps.hostname, "www.google.com");
  assert.equal(parsedGmaps.searchParams.get("origin"), "18.969200,-98.248100");
  assert.equal(parsedGmaps.searchParams.get("destination"), "19.031200,-98.232600");
  assert.equal(parsedGmaps.searchParams.get("travelmode"), "driving");

  const wazeUrl = buildWazeNavigationUrl({
    originLat: 18.9692,
    originLng: -98.2481,
    destinationLat: 19.0312,
    destinationLng: -98.2326,
    destinationLabel: "Centro Comercial Angelópolis"
  });
  const parsedWaze = new URL(wazeUrl);
  assert.equal(parsedWaze.hostname, "waze.com");
  assert.equal(parsedWaze.searchParams.get("ll"), "19.031200,-98.232600");
  assert.equal(parsedWaze.searchParams.get("from"), "18.969200,-98.248100");
  assert.equal(parsedWaze.searchParams.get("navigate"), "yes");
});

test("Fase 5 — Reglas Comerciales Obligatorias: constantes inmutables (10000 conductores, 5 pasajeros, $15 MXN/km sin redondear km)", async () => {
  const {
    MAX_REGISTERED_DRIVERS,
    MAX_PASSENGERS_PER_VEHICLE,
    TARIFF_MXN_PER_KM,
    priceForMeters
  } = await loadDomainModule();

  assert.equal(MAX_REGISTERED_DRIVERS, 10000);
  assert.equal(MAX_PASSENGERS_PER_VEHICLE, 5);
  assert.equal(TARIFF_MXN_PER_KM, 15);

  // Misma tarifa dentro y fuera del municipio, sin redondear kilómetros hacia arriba:
  // 1,050 m (1.05 km en San Bernabé Temoxtitla) => 1050 * 0.015 = $15.75 MXN (jamás 2 km = $30.00)
  assert.equal(priceForMeters(1050), 15.75);
  // 1,401 m => 1401 * 0.015 = $21.015 => $21.02 MXN
  assert.equal(priceForMeters(1401), 21.02);
  // 42,875 m (viaje intermunicipal Ocoyucan -> Tlaxcala) => 42875 * 0.015 = $643.125 => $643.13 MXN
  assert.equal(priceForMeters(42875), 643.13);
});

test("Fase 6 — Sistema de Viajes: disponibilidad en línea en BD, notificaciones persistentes, asignación atómica e historial", () => {
  const mig019 = fs.readFileSync(
    path.join(rootDir, "migrations", "019_ride_system_availability_notifications_history.sql"),
    "utf8"
  );
  const mobilityTs = fs.readFileSync(path.join(rootDir, "src", "routes", "mobility.ts"), "utf8");

  assert.match(mig019, /ADD COLUMN IF NOT EXISTS is_online BOOLEAN NOT NULL DEFAULT TRUE/);
  assert.match(mig019, /CREATE TABLE IF NOT EXISTS ride_notification_events/);
  assert.match(mig019, /trg_ruta_accept_requires_authorized_online_driver/);

  assert.match(mobilityTs, /"\/driver\/availability"/);
  assert.match(mobilityTs, /"\/notifications\/inbox"/);
  assert.match(mobilityTs, /"\/rides\/history"/);
  assert.match(mobilityTs, /notifyAvailableAuthorizedDrivers/);
});

test("Fase 7 — Cobertura Geográfica Oficial INEGI: 217 municipios de Puebla, 60 de Tlaxcala y punto inicial San Bernabé Temoxtitla", async () => {
  const catalog = await import("../dist/municipalitiesCatalog.js");

  assert.equal(catalog.PUEBLA_MUNICIPALITY_COUNT, 217);
  assert.equal(catalog.TLAXCALA_MUNICIPALITY_COUNT, 60);
  assert.equal(catalog.TOTAL_COVERAGE_MUNICIPALITY_COUNT, 277);
  assert.equal(catalog.COVERAGE_MUNICIPALITIES.length, 277);

  // Sincronía exacta entre catálogo de backend y catálogo del selector frontend
  const backendRaw = fs.readFileSync(path.join(rootDir, "src", "municipalitiesCatalog.ts"), "utf8");
  const frontendRaw = fs.readFileSync(
    path.join(rootDir, "web", "src", "municipalitiesCatalog.ts"),
    "utf8"
  );
  assert.equal(backendRaw, frontendRaw);

  // Verificar las 217 claves INEGI continuas de Puebla (21001..21217) y 60 de Tlaxcala (29001..29060)
  for (let i = 1; i <= 217; i++) {
    const code = `21${String(i).padStart(3, "0")}`;
    const mun = catalog.getMunicipalityByCode(code);
    assert.ok(mun, `Falta clave INEGI de Puebla ${code}`);
    assert.equal(mun.stateName, "Puebla");
  }
  for (let i = 1; i <= 60; i++) {
    const code = `29${String(i).padStart(3, "0")}`;
    const mun = catalog.getMunicipalityByCode(code);
    assert.ok(mun, `Falta clave INEGI de Tlaxcala ${code}`);
    assert.equal(mun.stateName, "Tlaxcala");
  }

  // Punto de operación inicial: San Bernabé Temoxtitla, Ocoyucan, Puebla (21106)
  assert.equal(catalog.INITIAL_OPERATING_HUB.inegiCode, "21106");
  assert.equal(catalog.INITIAL_OPERATING_HUB.municipalityName, "Ocoyucan");
  assert.equal(catalog.INITIAL_OPERATING_HUB.locality, "San Bernabé Temoxtitla");

  const defaultOrder = catalog.searchCoverageMunicipalities();
  assert.equal(defaultOrder.length, 277);
  assert.equal(defaultOrder[0].inegiCode, "21106");

  // Búsqueda sin acentos por nombre, localidad inicial o cabecera municipal
  assert.equal(
    catalog.searchCoverageMunicipalities({ query: "san bernabe temoxtitla" })[0]?.inegiCode,
    "21106"
  );
  assert.equal(
    catalog.searchCoverageMunicipalities({ query: "ciudad serdan" })[0]?.inegiCode,
    "21045"
  );
  assert.equal(catalog.searchCoverageMunicipalities({ query: "zacatlan" })[0]?.inegiCode, "21208");
  assert.equal(catalog.searchCoverageMunicipalities({ query: "apizaco" })[0]?.inegiCode, "29005");
  assert.equal(
    catalog.searchCoverageMunicipalities({ query: "zitlaltepec" })[0]?.inegiCode,
    "29037"
  );
  assert.equal(
    catalog.searchCoverageMunicipalities({ query: "ziltlaltepec" })[0]?.inegiCode,
    "29037"
  );
  assert.equal(
    catalog.searchCoverageMunicipalities({ state: "Puebla" }).length,
    217
  );
  assert.equal(
    catalog.searchCoverageMunicipalities({ state: "Tlaxcala" }).length,
    60
  );
});

test("Fase 8 — Firebase Cloud Messaging y Chat Privado: 6 categorías FCM, puente nativo Kotlin y candado PostgreSQL", () => {
  const mig021 = fs.readFileSync(
    path.join(rootDir, "migrations", "021_fcm_notifications_and_chat_privacy.sql"),
    "utf8"
  );
  const notifTs = fs.readFileSync(path.join(rootDir, "src", "notifications.ts"), "utf8");
  const pushTs = fs.readFileSync(path.join(rootDir, "src", "routes", "push.ts"), "utf8");
  const fcmKt = fs.readFileSync(
    path.join(
      rootDir,
      "android",
      "app",
      "src",
      "main",
      "java",
      "mx",
      "ruta",
      "movilidad",
      "RutaFirebaseMessagingService.kt"
    ),
    "utf8"
  );
  const dispatcherKt = fs.readFileSync(
    path.join(
      rootDir,
      "android",
      "app",
      "src",
      "main",
      "java",
      "mx",
      "ruta",
      "movilidad",
      "RutaPushDispatcher.kt"
    ),
    "utf8"
  );
  const mainActKt = fs.readFileSync(
    path.join(
      rootDir,
      "android",
      "app",
      "src",
      "main",
      "java",
      "mx",
      "ruta",
      "movilidad",
      "MainActivity.kt"
    ),
    "utf8"
  );

  assert.match(mig021, /trg_ruta_ride_chat_privacy_and_integrity/);
  assert.match(mig021, /driver_ride_accepted/);
  assert.match(notifTs, /visibility:\s*"private"/);
  assert.match(notifTs, /channelId:\s*"ruta_updates"/);
  assert.match(pushTs, /"\/revoke-all"/);
  assert.match(pushTs, /"\/status"/);
  assert.match(fcmKt, /RutaPushDispatcher\.dispatch\(eventType,\s*rideId\)/);
  assert.match(dispatcherKt, /object RutaPushDispatcher/);
  assert.match(mainActKt, /window\.__onRutaPushEvent/);
});

test("Mitigación de Riesgos (Sección F): respaldo cifrado AES-256 PBKDF2 del keystore Android y escudo financiero/caché de Google Maps", async () => {
  // 1. Probar escudo financiero y caché de Google Maps (src/mapsProtection.ts)
  const mp = await import("../dist/mapsProtection.js");
  mp.resetMapsProtectionForTesting();

  mp.setCachedMapsResponse("rev:18.9692:-98.2481", { label: "San Bernabé Temoxtitla" }, 60_000);
  const hit = mp.getCachedMapsResponse("rev:18.9692:-98.2481");
  assert.equal(hit?.label, "San Bernabé Temoxtitla");

  // Límite por usuario por minuto (429)
  mp.acquireMapsExternalCallBudget({ userId: "u1", bucket: "routes", perMinuteLimit: 2, dailyCap: 10 });
  mp.acquireMapsExternalCallBudget({ userId: "u1", bucket: "routes", perMinuteLimit: 2, dailyCap: 10 });
  assert.throws(
    () => mp.acquireMapsExternalCallBudget({ userId: "u1", bucket: "routes", perMinuteLimit: 2, dailyCap: 10 }),
    (err) => err?.statusCode === 429 && err?.reason === "user_rate_limit"
  );

  // Cortacircuitos diario de presupuesto (503)
  mp.acquireMapsExternalCallBudget({ userId: "u2", bucket: "places", perMinuteLimit: 10, dailyCap: 3 });
  assert.throws(
    () => mp.acquireMapsExternalCallBudget({ userId: "u3", bucket: "places", perMinuteLimit: 10, dailyCap: 3 }),
    (err) => err?.statusCode === 503 && err?.reason === "daily_budget_cap"
  );

  const stats = mp.getMapsProtectionStats(3);
  assert.equal(stats.externalCallsToday, 3);
  assert.equal(stats.cacheHitsToday, 1);
  assert.equal(stats.rateLimitedCount, 1);
  assert.equal(stats.budgetBlockedCount, 1);
  mp.resetMapsProtectionForTesting();

  // 2. Probar generación fuera del repo + respaldo cifrado AES-256 PBKDF2 + rechazo de clave errónea + restauración SHA-256
  const tmpVault = fs.mkdtempSync("/tmp/ruta_vault_test_");
  try {
    const helper = path.join(rootDir, "scripts", "android-keystore-helper.sh");
    const origP12 = path.join(tmpVault, "ruta-permanent.p12");
    const encFile = path.join(tmpVault, "ruta-permanent.p12.enc");
    const badOut = path.join(tmpVault, "bad-restored.p12");
    const okOut = path.join(tmpVault, "ok-restored.p12");

    execFileSync("bash", [helper, "generate-permanent", origP12, "ruta_release"], {
      stdio: "pipe"
    });
    assert.equal(fs.existsSync(origP12), true);

    execFileSync("bash", [helper, "encrypt-backup", origP12, encFile], {
      env: { ...process.env, RUTA_BACKUP_PASSPHRASE: "FraseMaestraSecretaRUTA_2026!Ocoyucan" },
      stdio: "pipe"
    });
    assert.equal(fs.existsSync(encFile), true);
    assert.equal(fs.existsSync(`${encFile}.sha256`), true);

    // Con frase incorrecta DEBE fallar el descifrado
    assert.throws(() =>
      execFileSync("bash", [helper, "decrypt-backup", encFile, badOut], {
        env: { ...process.env, RUTA_BACKUP_PASSPHRASE: "FraseIncorrecta" },
        stdio: "pipe"
      })
    );

    // Con la frase correcta restaura bit a bit y verifica SHA-256
    execFileSync("bash", [helper, "decrypt-backup", encFile, okOut], {
      env: { ...process.env, RUTA_BACKUP_PASSPHRASE: "FraseMaestraSecretaRUTA_2026!Ocoyucan" },
      stdio: "pipe"
    });
    assert.equal(
      Buffer.compare(fs.readFileSync(origP12), fs.readFileSync(okOut)),
      0,
      "El keystore restaurado debe ser idéntico bit a bit al original"
    );
  } finally {
    fs.rmSync(tmpVault, { recursive: true, force: true });
  }
});
