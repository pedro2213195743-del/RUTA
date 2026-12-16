import type express from "express";
import multer from "multer";
import { env } from "./config.js";
import { pool } from "./db.js";
import { authenticate, issueAccessToken, requireAdmin, requireDriver } from "./auth.js";
import { MAX_REGISTERED_DRIVERS, computeApplicationDocStatus, detectImageType, isUuid, normalizeMexicanPhone } from "./domain.js";
import { logger } from "./logger.js";
import { COVERAGE_MUNICIPALITIES, type CoverageMunicipality } from "./municipalitiesCatalog.js";

export const MIN_FACIAL_LIVENESS_PERCENT = 65;

export function roundUpToTen(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) return 50;
  return Math.ceil(Math.round(amount * 100) / 1000) * 10;
}

export function calcNationalDistanceFare(meters: number): { baseFareMxn: number; tierLabel: string } {
  const km = Math.max(0.05, meters / 1000);
  if (km <= 2.0) return { baseFareMxn: 50, tierLabel: "Km 1–2 ($50)" };
  if (km <= 3.0) return { baseFareMxn: 60, tierLabel: "Km 3 ($60)" };
  if (km <= 4.0) return { baseFareMxn: 70, tierLabel: "Km 4 ($70)" };
  return { baseFareMxn: roundUpToTen(Math.max(75, km * 15)), tierLabel: "Km 5+ ($15/km · redondeo ↑)" };
}

const MX_CASETAS: ReadonlyArray<{ a: number; o: number; m: number; n: string }> = [
  { a: 18.9585, o: -98.3165, m: 57, n: "Caseta Atlixco" },
  { a: 18.855, o: -98.525, m: 138, n: "Caseta Siglo XXI" },
  { a: 19.2818, o: -98.4526, m: 48, n: "Caseta San Martín" },
  { a: 19.2952, o: -98.8778, m: 156, n: "Caseta San Marcos" },
  { a: 19.0558, o: -98.0193, m: 84, n: "Caseta Amozoc" },
  { a: 18.8647, o: -97.3753, m: 162, n: "Caseta Esperanza" },
  { a: 18.8981, o: -97.0124, m: 38, n: "Caseta Fortín" },
  { a: 18.8075, o: -96.7025, m: 129, n: "Caseta Cuitláhuac" },
  { a: 19.0432, o: -96.1432, m: 121, n: "Caseta Paso del Toro" },
  { a: 19.3285, o: -97.7665, m: 178, n: "Caseta Amozoc-Perote" },
  { a: 19.5695, o: -97.266, m: 169, n: "Caseta Perote" },
  { a: 19.6265, o: -97.078, m: 168, n: "Caseta Las Vigas" },
  { a: 19.399, o: -96.6575, m: 62, n: "Caseta Plan del Río" },
  { a: 19.776, o: -97.456, m: 92, n: "Caseta Teziutlán" },
  { a: 19.1935, o: -98.2302, m: 69, n: "Caseta Puebla-Tlaxcala" },
  { a: 19.685, o: -98.112, m: 86, n: "Caseta Tlaxco" },
  { a: 20.148, o: -98.082, m: 98, n: "Caseta Tejocotal" },
  { a: 18.5135, o: -97.4545, m: 52, n: "Caseta Tehuacán" },
  { a: 18.308, o: -97.319, m: 95, n: "Caseta Miahuatlán" },
  { a: 17.716, o: -97.367, m: 89, n: "Caseta Coixtlahuaca" },
  { a: 17.246, o: -96.898, m: 101, n: "Caseta Huitzo" },
  { a: 19.567, o: -98.545, m: 165, n: "Arco Norte Calpulalpan" },
  { a: 19.956, o: -99.188, m: 145, n: "Arco Norte Tula" },
  { a: 19.2483, o: -99.1469, m: 140, n: "Caseta Tlalpan" },
  { a: 18.758, o: -99.257, m: 95, n: "Caseta Alpuyeca" },
  { a: 18.338, o: -99.322, m: 200, n: "Caseta Paso Morelos" },
  { a: 17.502, o: -99.468, m: 182, n: "Caseta Palo Blanco" },
  { a: 16.925, o: -99.811, m: 165, n: "Caseta Acapulco" },
  { a: 19.731, o: -99.2105, m: 108, n: "Caseta Tepotzotlán" },
  { a: 20.3198, o: -99.9478, m: 108, n: "Caseta Palmillas" },
  { a: 19.671, o: -99.0145, m: 69, n: "Caseta Ojo de Agua" },
  { a: 19.349, o: -99.3135, m: 111, n: "Caseta México-Toluca" },
  { a: 19.471, o: -98.981, m: 60, n: "Caseta Peñón-Texcoco" },
  { a: 19.6195, o: -98.9735, m: 99, n: "Caseta Pirámides" },
  { a: 19.235, o: -98.882, m: 78, n: "Caseta Chalco" },
  { a: 20.5565, o: -100.511, m: 102, n: "Caseta Querétaro-Celaya" },
  { a: 20.576, o: -101.077, m: 102, n: "Caseta Salamanca" },
  { a: 21.339, o: -101.969, m: 165, n: "Caseta León-Lagos" },
  { a: 21.652, o: -102.228, m: 155, n: "Caseta Encarnación" },
  { a: 22.646, o: -102.419, m: 120, n: "Caseta Osiris Zacatecas" },
  { a: 20.642, o: -103.045, m: 92, n: "Caseta Zapotlanejo" },
  { a: 20.436, o: -102.785, m: 185, n: "Caseta Ocotlán" },
  { a: 19.898, o: -101.589, m: 210, n: "Caseta Panindícuaro" },
  { a: 19.882, o: -100.842, m: 182, n: "Caseta Zinapécuaro" },
  { a: 20.785, o: -103.729, m: 198, n: "Caseta Arenal" },
  { a: 20.305, o: -103.588, m: 112, n: "Caseta Acatlán" },
  { a: 25.642, o: -100.068, m: 88, n: "Caseta Cadereyta" },
  { a: 26.068, o: -100.032, m: 315, n: "Caseta Monterrey-Laredo" },
  { a: 25.655, o: -100.715, m: 134, n: "Caseta Monterrey-Saltillo" },
  { a: 25.498, o: -103.655, m: 145, n: "Caseta León Guzmán" },
  { a: 32.518, o: -117.115, m: 50, n: "Caseta Playas Tijuana" },
  { a: 32.288, o: -117.018, m: 50, n: "Caseta Rosarito" },
  { a: 31.905, o: -116.725, m: 54, n: "Caseta Ensenada" },
  { a: 28.865, o: -106.158, m: 92, n: "Caseta Sacramento" },
  { a: 24.588, o: -107.388, m: 205, n: "Caseta Costa Rica" },
  { a: 18.352, o: -95.818, m: 265, n: "Caseta Cosamaloapan" },
  { a: 17.962, o: -94.925, m: 225, n: "Caseta Acayucan" },
  { a: 16.718, o: -92.938, m: 88, n: "Caseta San Cristóbal" },
  { a: 20.692, o: -88.545, m: 405, n: "Caseta Pisté" },
  { a: 20.892, o: -87.318, m: 225, n: "Caseta Tintal Cancún" }
];

function decodePolylinePoints(encoded: string): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  let index = 0, lat = 0, lng = 0;
  while (index < encoded.length) {
    let shift = 0, result = 0, b: number;
    do { b = encoded.charCodeAt(index++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20 && index <= encoded.length);
    lat += result & 1 ? ~(result >> 1) : result >> 1;
    shift = 0; result = 0;
    do { b = encoded.charCodeAt(index++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20 && index <= encoded.length);
    lng += result & 1 ? ~(result >> 1) : result >> 1;
    pts.push([lat / 1e5, lng / 1e5]);
  }
  return pts;
}

function pointToSegmentKm(pLat: number, pLng: number, aLat: number, aLng: number, bLat: number, bLng: number): number {
  const cosLat = Math.cos(((pLat + aLat) * 0.5 * Math.PI) / 180);
  const px = pLng * cosLat * 111.32, py = pLat * 110.57;
  const ax = aLng * cosLat * 111.32, ay = aLat * 110.57;
  const bx = bLng * cosLat * 111.32, by = bLat * 110.57;
  const dx = bx - ax, dy = by - ay, lenSq = dx * dx + dy * dy;
  const t = lenSq > 1e-9 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export function detectRoundTripTollsFromPolyline(encodedPolyline: string) {
  const pts = decodePolylinePoints(encodedPolyline || "");
  if (pts.length < 2) return { tollIdaMxn: 0, tollRegresoMxn: 0, tollTotalMxn: 0, tollNames: [] as string[] };
  let oneWay = 0;
  const matched: string[] = [];
  for (const caseta of MX_CASETAS) {
    if (matched.includes(caseta.n)) continue;
    for (let i = 1; i < pts.length; i++) {
      const [aLat, aLng] = pts[i - 1], [bLat, bLng] = pts[i];
      if ((caseta.a < Math.min(aLat, bLat) - 0.025 || caseta.a > Math.max(aLat, bLat) + 0.025) &&
          (caseta.o < Math.min(aLng, bLng) - 0.03 || caseta.o > Math.max(aLng, bLng) + 0.03)) continue;
      if (pointToSegmentKm(caseta.a, caseta.o, aLat, aLng, bLat, bLng) <= 1.15) {
        oneWay += caseta.m;
        matched.push(caseta.n);
        break;
      }
    }
  }
  return { tollIdaMxn: oneWay, tollRegresoMxn: oneWay, tollTotalMxn: oneWay * 2, tollNames: matched };
}

export const NATIONAL_EXTRA_STATES: ReadonlyArray<CoverageMunicipality> = [
  ["01001", "01", "Aguascalientes", "001", "Aguascalientes", "Aguascalientes"],
  ["02002", "02", "Baja California", "002", "Mexicali", "Mexicali"],
  ["02004", "02", "Baja California", "004", "Tijuana", "Tijuana"],
  ["03003", "03", "Baja California Sur", "003", "La Paz", "La Paz"],
  ["03008", "03", "Baja California Sur", "008", "Los Cabos", "San José del Cabo"],
  ["04002", "04", "Campeche", "002", "Campeche", "San Francisco de Campeche"],
  ["05030", "05", "Coahuila", "030", "Saltillo", "Saltillo"],
  ["05035", "05", "Coahuila", "035", "Torreón", "Torreón"],
  ["06002", "06", "Colima", "002", "Colima", "Colima"],
  ["07101", "07", "Chiapas", "101", "Tuxtla Gutiérrez", "Tuxtla Gutiérrez"],
  ["08019", "08", "Chihuahua", "019", "Chihuahua", "Chihuahua"],
  ["08037", "08", "Chihuahua", "037", "Juárez", "Ciudad Juárez"],
  ["09015", "09", "Ciudad de México", "015", "Cuauhtémoc (CDMX)", "Ciudad de México"],
  ["09003", "09", "Ciudad de México", "003", "Coyoacán (CDMX)", "Ciudad de México"],
  ["09017", "09", "Ciudad de México", "017", "Venustiano Carranza / AICM", "Ciudad de México"],
  ["10005", "10", "Durango", "005", "Durango", "Victoria de Durango"],
  ["11020", "11", "Guanajuato", "020", "León", "León de los Aldama"],
  ["12001", "12", "Guerrero", "001", "Acapulco de Juárez", "Acapulco"],
  ["13048", "13", "Hidalgo", "048", "Pachuca de Soto", "Pachuca"],
  ["14039", "14", "Jalisco", "039", "Guadalajara", "Guadalajara"],
  ["14120", "14", "Jalisco", "120", "Zapopan", "Zapopan"],
  ["15106", "15", "Estado de México", "106", "Toluca", "Toluca de Lerdo"],
  ["15033", "15", "Estado de México", "033", "Ecatepec de Morelos", "Ecatepec"],
  ["16053", "16", "Michoacán", "053", "Morelia", "Morelia"],
  ["17007", "17", "Morelos", "007", "Cuernavaca", "Cuernavaca"],
  ["18017", "18", "Nayarit", "017", "Tepic", "Tepic"],
  ["19039", "19", "Nuevo León", "039", "Monterrey", "Monterrey"],
  ["20067", "20", "Oaxaca", "067", "Oaxaca de Juárez", "Oaxaca de Juárez"],
  ["22014", "22", "Querétaro", "014", "Querétaro", "Santiago de Querétaro"],
  ["23005", "23", "Quintana Roo", "005", "Benito Juárez (Cancún)", "Cancún"],
  ["24028", "24", "San Luis Potosí", "028", "San Luis Potosí", "San Luis Potosí"],
  ["25006", "25", "Sinaloa", "006", "Culiacán", "Culiacán Rosales"],
  ["25012", "25", "Sinaloa", "012", "Mazatlán", "Mazatlán"],
  ["26030", "26", "Sonora", "030", "Hermosillo", "Hermosillo"],
  ["27004", "27", "Tabasco", "004", "Centro (Villahermosa)", "Villahermosa"],
  ["28038", "28", "Tamaulipas", "038", "Tampico", "Tampico"],
  ["30193", "30", "Veracruz", "193", "Veracruz", "Veracruz"],
  ["30087", "30", "Veracruz", "087", "Xalapa", "Xalapa-Enríquez"],
  ["31050", "31", "Yucatán", "050", "Mérida", "Mérida"],
  ["32056", "32", "Zacatecas", "056", "Zacatecas", "Zacatecas"]
].map(([inegiCode, stateCode, stateName, municipalityCode, name, seatName]) => ({
  inegiCode, stateCode: stateCode as any, stateName: stateName as any, municipalityCode, name, seatName, isInitialHub: false, initialLocality: null
}));

export async function ensureNationalCommercialSchema(): Promise<void> {
  if (env.NODE_ENV === "test") return;
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS private_document_blobs (
        storage_key TEXT PRIMARY KEY,
        content_type VARCHAR(50) NOT NULL,
        payload BYTEA NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      ALTER TABLE route_quotes DROP CONSTRAINT IF EXISTS route_quotes_price_matches_meters;
      ALTER TABLE rides DROP CONSTRAINT IF EXISTS rides_price_matches_meters;
      ALTER TABLE route_quotes ADD COLUMN IF NOT EXISTS base_fare_mxn NUMERIC(10,2);
      ALTER TABLE route_quotes ADD COLUMN IF NOT EXISTS toll_total_mxn NUMERIC(10,2) DEFAULT 0;
      ALTER TABLE route_quotes ADD COLUMN IF NOT EXISTS toll_summary TEXT;
      ALTER TABLE driver_documents DROP CONSTRAINT IF EXISTS driver_documents_document_type_check;
      ALTER TABLE driver_documents ADD COLUMN IF NOT EXISTS liveness_score NUMERIC(5,2);
      ALTER TABLE driver_documents ADD CONSTRAINT driver_documents_document_type_check
        CHECK (document_type IN ('ine_front','ine_back','selfie_face'));
      ALTER TABLE driver_documents DROP CONSTRAINT IF EXISTS driver_documents_liveness_min_65;
      ALTER TABLE driver_documents ADD CONSTRAINT driver_documents_liveness_min_65
        CHECK (document_type <> 'selfie_face' OR liveness_score >= 65);
    `);
    logger.info("national_chofi_schema_ready");
  } catch (err) {
    logger.error("national_chofi_schema_error", { err });
  }
}

const uploadMem = multer({ storage: multer.memoryStorage(), limits: { fileSize: env.MAX_DOCUMENT_BYTES, files: 1 } });

export function installNationalChofiMiddleware(app: express.Express): void {
  if (env.NODE_ENV === "test") return;
  const allNational = [...COVERAGE_MUNICIPALITIES, ...NATIONAL_EXTRA_STATES];
  const extraCodes = new Set(NATIONAL_EXTRA_STATES.map((m) => m.inegiCode));

  const reservedAdminPhone = (process.env.CHOFI_ADMIN_PHONE || "+522213195743").trim();

  app.use("/api/signup", (req, res, next) => {
    const ph = normalizeMexicanPhone(req.body?.phone);
    if (ph && ph === reservedAdminPhone) {
      return res.status(403).json({ error: "Este número no está habilitado para registro de pasajero ni conductor." });
    }
    next();
  });

  app.use("/api/auth/otp", (req, res, next) => {
    const ph = normalizeMexicanPhone(req.body?.phone);
    if (ph && ph === reservedAdminPhone && req.headers["x-chofi-admin"] !== "1") {
      return res.status(403).json({ error: "Número no habilitado en este acceso." });
    }
    next();
  });

  app.post("/api/public/direct-access", async (req, res) => {
    const role = req.body?.role === "driver" ? "driver" : req.body?.role === "passenger" ? "passenger" : null;
    const fullName = String(req.body?.fullName || "").trim();
    const phone = normalizeMexicanPhone(req.body?.phone);
    const privacyAccepted = req.body?.privacyAccepted === true;

    if (!role) {
      return res.status(400).json({ error: "Selecciona Alta Pasajero o Alta Conductor." });
    }
    if (fullName.length < 3 || fullName.length > 120) {
      return res.status(400).json({ error: "Ingresa tu nombre completo (mínimo 3 caracteres)." });
    }
    if (!phone) {
      return res.status(400).json({ error: "Ingresa un número celular mexicano válido de 10 dígitos." });
    }
    if (phone === reservedAdminPhone) {
      return res.status(403).json({ error: "Este número es de uso exclusivo para el Administrador." });
    }
    if (!privacyAccepted) {
      return res.status(400).json({ error: "Debes aceptar el aviso de privacidad para continuar." });
    }

    const client = await pool.connect();
    let inTx = false;
    try {
      await client.query("BEGIN");
      inTx = true;

      const existing = await client.query(
        `SELECT i.user_id, i.role, i.is_active
           FROM auth_phone_identities i
          WHERE i.phone_e164 = $1
          FOR UPDATE`,
        [phone]
      );

      if (existing.rowCount && existing.rows[0]) {
        const row = existing.rows[0];
        if (!row.is_active) {
          await client.query("ROLLBACK");
          inTx = false;
          return res.status(403).json({ error: "Esta cuenta se encuentra suspendida." });
        }
        if (row.role === "admin") {
          await client.query("ROLLBACK");
          inTx = false;
          return res.status(403).json({ error: "Este número es de uso exclusivo para el Administrador." });
        }
        if (row.role !== role) {
          await client.query("ROLLBACK");
          inTx = false;
          const label = row.role === "driver" ? "Alta Conductor" : "Alta Pasajero";
          return res.status(409).json({
            error: `Este número ya está registrado en ${label}. Selecciona la pestaña ${label} para entrar.`
          });
        }

        await client.query("UPDATE users SET full_name = $1 WHERE id = $2", [fullName, row.user_id]);
        await client.query("COMMIT");
        inTx = false;

        const accessToken = await issueAccessToken(String(row.user_id), role);
        return res.json({ success: true, accessToken, tokenType: "Bearer", expiresIn: 7200, role });
      }

      if (role === "driver") {
        const capRow = await client.query(
          "SELECT max_authorized FROM driver_capacity_control WHERE id = 1 FOR UPDATE"
        );
        const maxCap = Math.min(
          MAX_REGISTERED_DRIVERS,
          Number(capRow.rows[0]?.max_authorized ?? MAX_REGISTERED_DRIVERS)
        );
        const usedRes = await client.query(
          `SELECT GREATEST(
             (SELECT count(*)::int FROM auth_phone_identities WHERE role = 'driver' AND is_active = TRUE),
             (SELECT count(*)::int FROM driver_applications WHERE status <> 'rejected')
           )::int AS total`
        );
        if (Number(usedRes.rows[0]?.total ?? 0) >= maxCap) {
          await client.query("ROLLBACK");
          inTx = false;
          return res.status(409).json({
            error: `El cupo máximo de ${maxCap} conductores registrados está completo.`,
            capacity: maxCap
          });
        }
      }

      const uRes = await client.query(
        `INSERT INTO users(full_name, privacy_accepted_at, privacy_notice_version)
         VALUES($1, NOW(), $2) RETURNING id`,
        [fullName, env.PRIVACY_NOTICE_VERSION]
      );
      const userId = String(uRes.rows[0].id);

      await client.query(
        `INSERT INTO auth_phone_identities(user_id, phone_e164, role, phone_verified_at)
         VALUES($1, $2, $3, NOW())`,
        [userId, phone, role]
      );

      if (role === "driver") {
        await client.query(
          `INSERT INTO driver_applications(user_id, status, submitted_at)
           VALUES($1, 'documentation_incomplete', NOW())`,
          [userId]
        );
      }

      await client.query("COMMIT");
      inTx = false;

      const accessToken = await issueAccessToken(userId, role);
      return res.status(201).json({ success: true, accessToken, tokenType: "Bearer", expiresIn: 7200, role });
    } catch (err: any) {
      if (inTx) await client.query("ROLLBACK").catch(() => undefined);
      logger.error("direct_public_access_failed", { err, role });
      return res.status(500).json({ error: "No fue posible procesar el acceso en este momento." });
    } finally {
      client.release();
    }
  });

  app.get("/api/coverage/municipalities", (req, res) => {
    const q = String(req.query.q || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
    const st = String(req.query.state || "all").trim();
    const filtered = allNational.filter((m) => {
      if (st === "Puebla" && m.stateCode !== "21") return false;
      if (st === "Tlaxcala" && m.stateCode !== "29") return false;
      if (st === "Interior" && (m.stateCode === "21" || m.stateCode === "29")) return false;
      if (!q) return true;
      return `${m.name} ${m.seatName} ${m.stateName} ${m.inegiCode} ${m.initialLocality || ""}`.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().includes(q);
    });
    res.json({
      initialOperatingHub: allNational.find((m) => m.isInitialHub),
      counts: { puebla: 217, tlaxcala: 60, states: 32, total: allNational.length },
      totalMatched: filtered.length,
      municipalities: filtered.slice(0, 350)
    });
  });

  app.patch("/api/driver/municipality", authenticate, requireDriver, async (req, res, next) => {
    const extra = NATIONAL_EXTRA_STATES.find((m) => m.inegiCode === String(req.body?.municipalityCode || "").trim());
    if (!extra) return next();
    return res.json({ success: true, municipalityCode: extra.inegiCode, municipalityName: extra.name, stateName: extra.stateName });
  });

  app.get("/api/admin/drivers/applications/:id", authenticate, requireAdmin, (req, res, next) => {
    const origJson = res.json.bind(res);
    res.json = ((body: any) => {
      if (res.statusCode === 200 && Array.isArray(body?.documents) && isUuid(req.params.id)) {
        void (async () => {
          try {
            const sc = await pool.query("SELECT id, document_type, liveness_score FROM driver_documents WHERE application_id = $1", [req.params.id]);
            const map = new Map<string, any>(sc.rows.map((r: any) => [String(r.id), r]));
            for (const d of body.documents) {
              const row = map.get(String(d.id));
              if (row?.document_type === "selfie_face") {
                d.type = "ine_front";
                d.verificationStatus = `${d.verificationStatus} · Facial vida ${Number(row.liveness_score || 0)}%`;
              }
            }
          } catch {}
          origJson(body);
        })();
        return res;
      }
      return origJson(body);
    }) as any;
    next();
  });

  app.use("/api/routes/quote", authenticate, (req, res, next) => {
    if (req.method !== "POST") return next();
    if (req.body && extraCodes.has(String(req.body.originMunicipalityCode || ""))) delete req.body.originMunicipalityCode;
    if (req.body && extraCodes.has(String(req.body.destinationMunicipalityCode || ""))) delete req.body.destinationMunicipalityCode;
    const origJson = res.json.bind(res);
    res.json = ((body: any) => {
      if (res.statusCode !== 200 || !Array.isArray(body?.routes)) return origJson(body);
      void (async () => {
        try {
          for (const rt of body.routes) {
            const { baseFareMxn, tierLabel } = calcNationalDistanceFare(Number(rt.distanceMeters || 1));
            const tolls = detectRoundTripTollsFromPolyline(String(rt.encodedPolyline || ""));
            const totalMxn = roundUpToTen(baseFareMxn + tolls.tollTotalMxn);
            const tollText = tolls.tollTotalMxn > 0
              ? `${tierLabel} + (casetas +$${tolls.tollTotalMxn}: ${tolls.tollNames.slice(0, 3).join(", ")})`
              : tierLabel;
            rt.baseFareMxn = baseFareMxn;
            rt.tollTotalMxn = tolls.tollTotalMxn;
            rt.priceMxn = totalMxn;
            rt.description = tollText;
            if (isUuid(rt.quoteId)) {
              await pool.query(
                "UPDATE route_quotes SET price_mxn = $1, base_fare_mxn = $2, toll_total_mxn = $3, toll_summary = $4 WHERE id = $5",
                [totalMxn, baseFareMxn, tolls.tollTotalMxn, tollText, rt.quoteId]
              );
            }
          }
          body.pricingRule = "Km1-2:$50 | Km3:$60 | Km4:$70 | Km5+:$15/km | +casetas ida/regreso | redondeo ↑ decenas";
        } catch (err) {
          logger.error("national_quote_enrich_failed", { err });
        }
        origJson(body);
      })();
      return res;
    }) as any;
    next();
  });

  app.post("/api/driver/facial-verification", authenticate, requireDriver, uploadMem.single("file"), async (req, res) => {
    try {
      const score = Number(req.body?.livenessScore ?? req.headers["x-liveness-score"] ?? 0);
      if (!Number.isFinite(score) || score < MIN_FACIAL_LIVENESS_PERCENT || score > 100) {
        return res.status(422).json({ error: `La fotografía de verificación facial requiere al menos ${MIN_FACIAL_LIVENESS_PERCENT}% de prueba de vida.` });
      }
      let buf: Buffer | null = req.file?.buffer || null;
      if (!buf && typeof req.body?.imageBase64 === "string") {
        buf = Buffer.from(req.body.imageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, ""), "base64");
      }
      if (!buf || buf.length < 512) return res.status(400).json({ error: "Captura una fotografía facial en vivo válida." });
      const mime = detectImageType(buf);
      if (!mime) return res.status(415).json({ error: "Formato de fotografía facial no válido." });
      const appRes = await pool.query("SELECT id FROM driver_applications WHERE user_id = $1 LIMIT 1", [req.auth!.userId]);
      if (!appRes.rowCount) return res.status(404).json({ error: "No existe solicitud de conductor activa." });
      const appId = appRes.rows[0].id as string;
      const storageKey = `dbblob://drivers/${appId}/selfie_face_${Date.now()}.jpg`;
      await pool.query("INSERT INTO private_document_blobs(storage_key, content_type, payload) VALUES($1, $2, $3)", [storageKey, mime, buf]);
      await pool.query(
        `INSERT INTO driver_documents(application_id, document_type, storage_key, mime_type, file_size_bytes, verification_status, liveness_score)
         VALUES($1, 'selfie_face', $2, $3, $4, 'pending', $5)
         ON CONFLICT(application_id, document_type) DO UPDATE SET
           storage_key = EXCLUDED.storage_key, mime_type = EXCLUDED.mime_type, file_size_bytes = EXCLUDED.file_size_bytes,
           verification_status = 'pending', liveness_score = EXCLUDED.liveness_score, uploaded_at = NOW()`,
        [appId, storageKey, mime, buf.length, Number(score.toFixed(1))]
      );
      return res.status(201).json({ success: true, livenessScore: Number(score.toFixed(1)), minRequired: MIN_FACIAL_LIVENESS_PERCENT });
    } catch (err) {
      logger.error("facial_verification_upload_failed", { err });
      return res.status(500).json({ error: "No se pudo guardar la verificación facial." });
    }
  });

  app.get("/api/driver/facial-verification", authenticate, requireDriver, async (req, res) => {
    const r = await pool.query(
      `SELECT d.id, d.verification_status, d.liveness_score, d.uploaded_at
       FROM driver_documents d JOIN driver_applications a ON a.id = d.application_id
       WHERE a.user_id = $1 AND d.document_type = 'selfie_face' LIMIT 1`,
      [req.auth!.userId]
    );
    if (!r.rowCount) return res.json({ verified: false, document: null });
    return res.json({
      verified: true,
      document: { id: r.rows[0].id, verificationStatus: r.rows[0].verification_status, livenessScore: Number(r.rows[0].liveness_score || 0), uploadedAt: r.rows[0].uploaded_at }
    });
  });

  if (!env.AWS_ACCESS_KEY_ID) {
    app.post("/api/driver/documents/:side", authenticate, requireDriver, uploadMem.single("file"), async (req, res) => {
      const side = req.params.side;
      if (side !== "front" && side !== "back") return res.status(400).json({ error: "Lado de INE inválido." });
      const buf = req.file?.buffer;
      if (!buf || buf.length < 512) return res.status(400).json({ error: "Adjunta una imagen legible de tu INE." });
      const mime = detectImageType(buf);
      if (!mime) return res.status(415).json({ error: "Formato no permitido." });
      const docType = side === "front" ? "ine_front" : "ine_back";
      const appRes = await pool.query("SELECT id, status FROM driver_applications WHERE user_id = $1 LIMIT 1", [req.auth!.userId]);
      if (!appRes.rowCount) return res.status(404).json({ error: "Solicitud no encontrada." });
      const appId = appRes.rows[0].id as string;
      const storageKey = `dbblob://drivers/${appId}/${docType}_${Date.now()}.jpg`;
      await pool.query("INSERT INTO private_document_blobs(storage_key, content_type, payload) VALUES($1, $2, $3)", [storageKey, mime, buf]);
      await pool.query(
        `INSERT INTO driver_documents(application_id, document_type, storage_key, mime_type, file_size_bytes, verification_status)
         VALUES($1, $2, $3, $4, $5, 'pending')
         ON CONFLICT(application_id, document_type) DO UPDATE SET
           storage_key = EXCLUDED.storage_key, mime_type = EXCLUDED.mime_type, file_size_bytes = EXCLUDED.file_size_bytes,
           verification_status = 'pending', uploaded_at = NOW()`,
        [appId, docType, storageKey, mime, buf.length]
      );
      const docs = await pool.query("SELECT document_type, verification_status FROM driver_documents WHERE application_id = $1", [appId]);
      const types = new Set(docs.rows.map((r: any) => r.document_type));
      let appStatus = appRes.rows[0].status;
      if (types.has("ine_front") && types.has("ine_back")) {
        appStatus = computeApplicationDocStatus(docs.rows.map((r: any) => r.verification_status));
        await pool.query("UPDATE driver_applications SET status = $2, submitted_at = COALESCE(submitted_at, NOW()), updated_at = NOW() WHERE id = $1 AND status <> 'authorized'", [appId, appStatus]);
      }
      return res.status(201).json({ success: true, documentType: docType, applicationStatus: appStatus });
    });
  }

  app.get("/api/admin/drivers/documents/:id/view", authenticate, requireAdmin, async (req, res, next) => {
    if (!isUuid(req.params.id)) return next();
    const r = await pool.query(
      "SELECT d.storage_key, b.content_type, b.payload FROM driver_documents d LEFT JOIN private_document_blobs b ON b.storage_key = d.storage_key WHERE d.id = $1 LIMIT 1",
      [req.params.id]
    );
    if (!r.rowCount || !String(r.rows[0].storage_key || "").startsWith("dbblob://") || !r.rows[0].payload) return next();
    res.setHeader("Cache-Control", "private, no-store");
    return res.json({ url: `data:${r.rows[0].content_type};base64,${(r.rows[0].payload as Buffer).toString("base64")}`, expiresInSeconds: 60 });
  });
}
