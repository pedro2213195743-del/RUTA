import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

// Carga dist/domain.js si ya fue compilado por tsc; de lo contrario evalúa los módulos fuente transpiliándolos ligeros para validación local sin dependencias externas.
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
  assert.equal(priceForMeters(1001), 15.02); // 15.015 -> 15.02 half-up
  assert.equal(priceForMeters(2500), 37.5);
  assert.equal(priceForMeters(3333), 50.0); // 3333 * 0.015 = 49.995 -> 50.00
  assert.equal(priceForMeters(1), 0.02); // 0.015 -> 0.02

  for (let m = 1; m <= 2000; m++) {
    const jsPrice = priceForMeters(m);
    // Equivalente decimal exacto de ROUND(m * 0.015, 2) en PostgreSQL para enteros positivos:
    // m * 15 milésimas => redondear a centésimas (half-up)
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

  // Polilínea clásica de referencia Google: (38.5, -120.2), (40.7, -120.95), (43.252, -126.453)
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

  // Neutralización de fórmulas CSV en Excel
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
});
