import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

async function loadDomainModule() {
  const distPath = path.join(rootDir, "dist", "domain.js");
  if (fs.existsSync(distPath)) {
    return import(distPath);
  }
  const tsSource = fs.readFileSync(path.join(rootDir, "src", "domain.ts"), "utf8");
  const jsSource = tsSource
    .replace(/: ReadonlyArray<string>/g, "")
    .replace(/: "image\/jpeg" \| "image\/png" \| "image\/heic" \| null/g, "")
    .replace(/: "correction_required" \| "under_review"/g, "")
    .replace(/: value is string/g, "")
    .replace(/: Buffer/g, "")
    .replace(/: number/g, "")
    .replace(/: string \| null/g, "")
    .replace(/: string/g, "")
    .replace(/: unknown/g, "");
  const dataUrl = `data:text/javascript;base64,${Buffer.from(jsSource, "utf8").toString("base64")}`;
  return import(dataUrl);
}

async function loadLoggerModule() {
  const distPath = path.join(rootDir, "dist", "logger.js");
  if (fs.existsSync(distPath)) {
    return import(distPath);
  }
  throw new Error("Compila primero con npm run build para verificar dist/logger.js");
}

async function loadWebUtilsModule() {
  const tsSource = fs.readFileSync(path.join(rootDir, "web", "src", "utils.ts"), "utf8");
  const jsSource = tsSource
    .replace(/:\s*ReadonlyArray<\[number,\s*number\]>/g, "")
    .replace(/:\s*Array<\[number,\s*number\]>/g, "")
    .replace(/:\s*\{\s*path:\s*string;\s*start:\s*\{\s*x:\s*number;\s*y:\s*number\s*\};\s*end:\s*\{\s*x:\s*number;\s*y:\s*number\s*\};\s*\}\s*\|\s*null/g, "")
    .replace(/\?:\s*string\s*\|\s*null/g, "")
    .replace(/:\s*string\s*\|\s*null/g, "")
    .replace(/:\s*string/g, "")
    .replace(/:\s*number/g, "")
    .replace(/:\s*unknown/g, "");
  const dataUrl = `data:text/javascript;base64,${Buffer.from(jsSource, "utf8").toString("base64")}`;
  return import(dataUrl);
}

test("Tarifa RUTA ($15 MXN/km) coincide con redondeo exacto en centavos sin deriva flotante", async () => {
  const { priceForMeters } = await loadDomainModule();
  assert.equal(priceForMeters(1000), 15.0);
  assert.equal(priceForMeters(1001), 15.02);
  assert.equal(priceForMeters(2500), 37.5);
  assert.equal(priceForMeters(3333), 50.0);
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

test("Integridad estructural de migraciones SQL (000 a 017) y configuración CI/Netlify", () => {
  const migrationsDir = path.join(rootDir, "migrations");
  const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort();
  assert.equal(files.length, 18, "Deben existir exactamente las migraciones 000 a 017");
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

  // 1. Archivos provisionales eliminados definitivamente
  for (const removedFile of ["proSync.ts", "proTypes.ts", "demoApi.ts"]) {
    assert.equal(
      fs.existsSync(path.join(webSrcDir, removedFile)),
      false,
      `${removedFile} debe haber sido eliminado en Fase 3`
    );
  }

  // 2. Cero rastros de ntfy.sh, hash maestro cliente EXPECTED_K2, localStorage provisional, OSRM o redondeo de tarifas en web/src
  const webFiles = fs
    .readdirSync(webSrcDir)
    .filter((f) => f.endsWith(".ts") || f.endsWith(".tsx"));
  assert.ok(webFiles.length >= 7);

  for (const file of webFiles) {
    const content = fs.readFileSync(path.join(webSrcDir, file), "utf8");
    assert.doesNotMatch(content, /ntfy\.sh|ruta_puebla_v/i, `Prohibido ntfy.sh en ${file}`);
    assert.doesNotMatch(content, /EXPECTED_K2|unlockAdmin/, `Prohibido hash admin cliente en ${file}`);
    assert.doesNotMatch(content, /demoApi|isDemoMode/, `Prohibido modo demo en ${file}`);
    assert.doesNotMatch(content, /localStorage/, `Prohibido localStorage provisional en ${file}`);
    assert.doesNotMatch(content, /project-osrm|calcOsrm/, `Prohibido OSRM/Haversine en ${file}`);
    assert.doesNotMatch(content, /roundUpToTen|calcRutaFare/, `Prohibida tarifa escalonada/redondeada en ${file}`);
  }

  // 3. Todas las vistas principales consumen exclusivamente ./api
  for (const viewFile of ["App.tsx", "AuthView.tsx", "PassengerView.tsx", "ProDriverView.tsx", "AdminPanel.tsx"]) {
    const content = fs.readFileSync(path.join(webSrcDir, viewFile), "utf8");
    assert.match(content, /from\s+"\.\/api"/, `${viewFile} debe conectarse a ./api`);
  }

  // 4. Lockfiles reproducibles presentes
  assert.equal(fs.existsSync(path.join(rootDir, "package-lock.json")), true);
  assert.equal(fs.existsSync(path.join(rootDir, "web", "package-lock.json")), true);

  // 5. Redacción automática de PII y tokens en el logger estructurado
  const { redactSensitiveText } = await loadLoggerModule();
  const masked = redactSensitiveText(
    "Error con Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig para +522213195743"
  );
  assert.doesNotMatch(masked, /eyJhbGciOiJIUzI1NiJ9/);
  assert.doesNotMatch(masked, /221319/);
  assert.match(masked, /Bearer \[REDACTED\]/);
  assert.match(masked, /\+52\*{6}5743/);
});
