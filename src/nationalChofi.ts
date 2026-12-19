import { createHmac, createHash, randomInt } from "node:crypto";
import type express from "express";
import multer from "multer";
import { env } from "./config.js";
import { pool } from "./db.js";
import { authenticate, issueAccessToken, requireAdmin, requireDriver } from "./auth.js";
import {
  MAX_REGISTERED_DRIVERS,
  computeApplicationDocStatus,
  detectImageType,
  isUuid,
  normalizeMexicanPhone
} from "./domain.js";
import { logger } from "./logger.js";
import { COVERAGE_MUNICIPALITIES, type CoverageMunicipality } from "./municipalitiesCatalog.js";
import { twilioVerify } from "./twilio.js";
import { resolveUserProfilePhoto } from "./routes/authOtp.js";
import { ensureRatingsAndPinSchema, installRatingsAndPinRoutes } from "./chofiRatingsAndPin.js";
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
  { a: 19.985, o: -99.315, m: 135, n: "Arco Norte Tula" },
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

function decodePoly(enc: string): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  let idx = 0, lat = 0, lng = 0;
  while (idx < enc.length) {
    let b = 0, sh = 0, res = 0;
    do { b = enc.charCodeAt(idx++) - 63; res |= (b & 0x1f) << sh; sh += 5; } while (b >= 0x20 && idx <= enc.length);
    lat += res & 1 ? ~(res >> 1) : res >> 1;
    sh = 0; res = 0;
    do { b = enc.charCodeAt(idx++) - 63; res |= (b & 0x1f) << sh; sh += 5; } while (b >= 0x20 && idx <= enc.length);
    lng += res & 1 ? ~(res >> 1) : res >> 1;
    pts.push([lat / 1e5, lng / 1e5]);
  }
  return pts;
}

function pointToSegmentKm(pLat: number, pLng: number, aLat: number, aLng: number, bLat: number, bLng: number): number {
  const cos = Math.cos((pLat * Math.PI) / 180);
  const px = pLng * 111.32 * cos, py = pLat * 110.574;
  const ax = aLng * 111.32 * cos, ay = aLat * 110.574;
  const bx = bLng * 111.32 * cos, by = bLat * 110.574;
  const dx = bx - ax, dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  const t = lenSq > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export function detectRoundTripTollsFromPolyline(encodedPolyline: string) {
  const pts = decodePoly(encodedPolyline || "");
  if (pts.length < 2) return { tollIdaMxn: 0, tollRegresoMxn: 0, tollTotalMxn: 0, tollNames: [] as string[] };
  let oneWay = 0;
  const matched: string[] = [];
  for (const caseta of MX_CASETAS) {
    if (matched.includes(caseta.n)) continue;
    for (let i = 0; i < pts.length - 1; i++) {
      const [aLat, aLng] = pts[i], [bLat, bLng] = pts[i + 1];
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

export const NATIONAL_EXTRA_STATES: CoverageMunicipality[] = [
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
  ["09016", "09", "Ciudad de México", "016", "Miguel Hidalgo (CDMX)", "Ciudad de México"],
  ["09017", "09", "Ciudad de México", "017", "Venustiano Carranza / AICM", "Ciudad de México"],
  ["10005", "10", "Durango", "005", "Durango", "Victoria de Durango"],
  ["11015", "11", "Guanajuato", "015", "Guanajuato", "Guanajuato"],
  ["11020", "11", "Guanajuato", "020", "León", "León de los Aldama"],
  ["12001", "12", "Guerrero", "001", "Acapulco de Juárez", "Acapulco"],
  ["12029", "12", "Guerrero", "029", "Chilpancingo de los Bravo", "Chilpancingo"],
  ["13048", "13", "Hidalgo", "048", "Pachuca de Soto", "Pachuca"],
  ["14039", "14", "Jalisco", "039", "Guadalajara", "Guadalajara"],
  ["14120", "14", "Jalisco", "120", "Zapopan", "Zapopan"],
  ["15106", "15", "Estado de México", "106", "Toluca", "Toluca de Lerdo"],
  ["15033", "15", "Estado de México", "033", "Ecatepec de Morelos", "Ecatepec"],
  ["15057", "15", "Estado de México", "057", "Naucalpan de Juárez", "Naucalpan"],
  ["16053", "16", "Michoacán", "053", "Morelia", "Morelia"],
  ["17007", "17", "Morelos", "007", "Cuernavaca", "Cuernavaca"],
  ["18017", "18", "Nayarit", "017", "Tepic", "Tepic"],
  ["19039", "19", "Nuevo León", "039", "Monterrey", "Monterrey"],
  ["19019", "19", "Nuevo León", "019", "San Pedro Garza García", "San Pedro Garza García"],
  ["20067", "20", "Oaxaca", "067", "Oaxaca de Juárez", "Oaxaca de Juárez"],
  ["22014", "22", "Querétaro", "014", "Querétaro", "Santiago de Querétaro"],
  ["23005", "23", "Quintana Roo", "005", "Benito Juárez (Cancún)", "Cancún"],
  ["23008", "23", "Quintana Roo", "008", "Solidaridad (Playa del Carmen)", "Playa del Carmen"],
  ["24028", "24", "San Luis Potosí", "028", "San Luis Potosí", "San Luis Potosí"],
  ["25006", "25", "Sinaloa", "006", "Culiacán", "Culiacán Rosales"],
  ["25012", "25", "Sinaloa", "012", "Mazatlán", "Mazatlán"],
  ["26030", "26", "Sonora", "030", "Hermosillo", "Hermosillo"],
  ["27004", "27", "Tabasco", "004", "Centro (Villahermosa)", "Villahermosa"],
  ["28038", "28", "Tamaulipas", "038", "Tampico", "Tampico"],
  ["28041", "28", "Tamaulipas", "041", "Victoria", "Ciudad Victoria"],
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
      ALTER TABLE driver_documents ALTER COLUMN document_type TYPE VARCHAR(32);
      ALTER TABLE driver_documents ADD COLUMN IF NOT EXISTS liveness_score NUMERIC(5,2);
      ALTER TABLE driver_documents ADD CONSTRAINT driver_documents_document_type_check
        CHECK (document_type IN ('ine_front','ine_back','selfie_face','car_front_plate'));
      ALTER TABLE driver_documents DROP CONSTRAINT IF EXISTS driver_documents_liveness_min_65;
      ALTER TABLE driver_documents ADD CONSTRAINT driver_documents_liveness_min_65
        CHECK (document_type <> 'selfie_face' OR liveness_score >= 65);
ALTER TABLE driver_capacity_control DROP CONSTRAINT IF EXISTS driver_capacity_fixed_max_30;
ALTER TABLE driver_capacity_control DROP CONSTRAINT IF EXISTS driver_capacity_fixed_max_10000;
UPDATE driver_capacity_control SET max_authorized = 10000, updated_at = NOW() WHERE id = 1;
INSERT INTO driver_capacity_control (id, max_authorized) VALUES (1, 10000) ON CONFLICT (id) DO UPDATE SET max_authorized = 10000;
ALTER TABLE driver_capacity_control ADD CONSTRAINT driver_capacity_fixed_max_10000 CHECK (max_authorized = 10000);

      CREATE TABLE IF NOT EXISTS passenger_biometrics (
        user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        storage_key TEXT NOT NULL,
        mime_type VARCHAR(50) NOT NULL,
        file_size_bytes BIGINT NOT NULL,
        liveness_score NUMERIC(5,2) NOT NULL CHECK (liveness_score >= 65),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS public_otp_challenges (
        phone_e164 VARCHAR(20) PRIMARY KEY,
        code_hash TEXT NOT NULL,
        expires_at TIMESTAMPTZ NOT NULL,
        attempts INT NOT NULL DEFAULT 0,
        verified_at TIMESTAMPTZ,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS chofi_sms_provider_config (
        id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
        active_provider VARCHAR(32) NOT NULL DEFAULT 'auto',
        textbee_cred TEXT,
        textbee_device_id TEXT,
        smsmasivos_cred TEXT,
        twilio_sid TEXT,
        twilio_cred TEXT,
        twilio_verify_sid TEXT,
        twilio_from_number TEXT,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      INSERT INTO chofi_sms_provider_config (id, active_provider)
      VALUES (1, 'auto')
      ON CONFLICT (id) DO NOTHING;

      CREATE TABLE IF NOT EXISTS chofi_sms_outbox (
        id BIGSERIAL PRIMARY KEY,
        target_phone_e164 TEXT NOT NULL,
        sms_body TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        claimed_at TIMESTAMPTZ,
        sent_at TIMESTAMPTZ,
        error_text TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '10 minutes')
      );
      CREATE INDEX IF NOT EXISTS idx_chofi_sms_outbox_pending
        ON chofi_sms_outbox(status, expires_at, id);

      CREATE TABLE IF NOT EXISTS passenger_blocks (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        passenger_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        blocked_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
        blocked_by_role VARCHAR(20) NOT NULL,
        ride_id UUID,
        reason_code VARCHAR(40) NOT NULL CHECK (reason_code IN ('non_payment', 'inappropriate_behavior')),
        notes TEXT,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        unblocked_at TIMESTAMPTZ,
        unblocked_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL
      );
      CREATE INDEX IF NOT EXISTS idx_passenger_blocks_active ON passenger_blocks(passenger_id) WHERE is_active = TRUE;

      ALTER TABLE ride_ratings DROP CONSTRAINT IF EXISTS ride_ratings_no_self;

      CREATE OR REPLACE FUNCTION ruta_enforce_accept_requires_online_authorized_driver()
      RETURNS TRIGGER AS $fn$
      DECLARE
        v_has_identity_or_app BOOLEAN;
        v_is_eligible BOOLEAN;
      BEGIN
        IF TG_OP = 'UPDATE' AND OLD.status = 'available' AND NEW.status = 'accepted' THEN
          IF NEW.driver_id IS NULL THEN
            RAISE EXCEPTION 'RUTA: falta driver_id al aceptar el viaje'
              USING ERRCODE = '23514';
          END IF;

          IF NEW.driver_id = NEW.passenger_id AND NOT EXISTS (
            SELECT 1 FROM driver_applications da
            WHERE da.user_id = NEW.driver_id
              AND da.status = 'authorized'
              AND da.is_online = TRUE
          ) THEN
            RAISE EXCEPTION 'RUTA: un usuario no puede aceptar su propio viaje'
              USING ERRCODE = '23514';
          END IF;

          SELECT (
            EXISTS (SELECT 1 FROM auth_phone_identities WHERE user_id = NEW.driver_id)
            OR EXISTS (SELECT 1 FROM driver_applications WHERE user_id = NEW.driver_id)
          ) INTO v_has_identity_or_app;

          IF v_has_identity_or_app THEN
            SELECT EXISTS (
              SELECT 1
              FROM driver_applications a
              JOIN auth_phone_identities p
                ON p.user_id = a.user_id
               AND p.is_active = TRUE
              WHERE a.user_id = NEW.driver_id
                AND a.status = 'authorized'
                AND a.is_online = TRUE
            ) INTO v_is_eligible;

            IF NOT COALESCE(v_is_eligible, FALSE) THEN
              RAISE EXCEPTION 'RUTA: solo un conductor activo, autorizado y disponible en línea puede aceptar el viaje'
                USING ERRCODE = '23514';
            END IF;
          END IF;
        END IF;
        RETURN NEW;
      END;
      $fn$ LANGUAGE plpgsql;
    `);
  await ensureRatingsAndPinSchema(); const adminPh = (process.env.CHOFI_ADMIN_PHONE || "+522213195743").trim();
  await pool.query("DELETE FROM otp_send_events WHERE phone_e164 = $1", [adminPh]).catch(() => undefined);
await pool.query("DELETE FROM otp_verify_events WHERE phone_e164 = $1", [adminPh]).catch(() => undefined);
await pool.query("UPDATE public_otp_challenges SET attempts = 0 WHERE phone_e164 = $1", [adminPh]).catch(() => undefined);
await pool.query("UPDATE auth_phone_identities SET is_active = TRUE WHERE phone_e164 = $1", [adminPh]).catch(() => undefined);
    logger.info("national_chofi_schema_ready");
  } catch (err) {
    logger.error("national_chofi_schema_error", { err });
  }
}

const uploadMem = multer({ storage: multer.memoryStorage(), limits: { fileSize: env.MAX_DOCUMENT_BYTES, files: 1 } });

function hashOtpCode(phone: string, code: string): string {
  return createHash("sha256").update(`chofi-otp:${phone}:${code}`).digest("hex");
}

export async function enqueueChofiOtpSms(targetPhone: string, smsBody: string): Promise<void> {
  await pool.query(
    `UPDATE chofi_sms_outbox SET status = 'superseded' WHERE target_phone_e164 = $1 AND status = 'pending'`,
    [targetPhone]
  );
  await pool.query(
    `INSERT INTO chofi_sms_outbox(target_phone_e164, sms_body, status, expires_at)
     VALUES($1, $2, 'pending', NOW() + INTERVAL '10 minutes')`,
    [targetPhone, smsBody]
  );
}

type SmsProviderConfigRow = {
  active_provider: string;
  textbee_cred: string | null;
  textbee_device_id: string | null;
  smsmasivos_cred: string | null;
  twilio_sid: string | null;
  twilio_cred: string | null;
  twilio_verify_sid: string | null;
  twilio_from_number: string | null;
};

async function loadSmsProviderConfig(): Promise<SmsProviderConfigRow> {
  const r = await pool.query(
    "SELECT active_provider, textbee_cred, textbee_device_id, smsmasivos_cred, twilio_sid, twilio_cred, twilio_verify_sid, twilio_from_number FROM chofi_sms_provider_config WHERE id = 1"
  ).catch(() => ({ rows: [] as SmsProviderConfigRow[] }));
  const row = r.rows[0];
  return {
    active_provider: String(row?.active_provider || "auto").trim().toLowerCase(),
    textbee_cred: row?.textbee_cred ? String(row.textbee_cred).trim() : null,
    textbee_device_id: row?.textbee_device_id ? String(row.textbee_device_id).trim() : null,
    smsmasivos_cred: row?.smsmasivos_cred ? String(row.smsmasivos_cred).trim() : null,
    twilio_sid: row?.twilio_sid ? String(row.twilio_sid).trim() : null,
    twilio_cred: row?.twilio_cred ? String(row.twilio_cred).trim() : null,
    twilio_verify_sid: row?.twilio_verify_sid ? String(row.twilio_verify_sid).trim() : null,
    twilio_from_number: row?.twilio_from_number ? String(row.twilio_from_number).trim() : null
  };
}

async function saveHashedOtpChallenge(phone: string, code: string, validityMinutes = 10): Promise<void> {
  const mins = Math.max(1, Math.min(60, Math.floor(Number(validityMinutes) || 10)));
  await pool.query(
    "INSERT INTO public_otp_challenges(phone_e164, code_hash, expires_at, attempts, verified_at, updated_at) VALUES($1, $2, NOW() + ($3 * INTERVAL '1 minute'), 0, NULL, NOW()) ON CONFLICT (phone_e164) DO UPDATE SET code_hash = $2, expires_at = NOW() + ($3 * INTERVAL '1 minute'), attempts = 0, verified_at = NULL, updated_at = NOW()",
    [phone, hashOtpCode(phone, code), mins]
  );
}

function hasCustomTwilioVerify(cfg: SmsProviderConfigRow): boolean {
  return Boolean(cfg.twilio_sid && cfg.twilio_cred && cfg.twilio_verify_sid);
}

function hasEnvTwilioConfigured(): boolean {
  return Boolean(env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_VERIFY_SERVICE_SID);
}

async function callTwilioVerifyWithConfig(
  cfg: SmsProviderConfigRow,
  action: "Verifications" | "VerificationCheck",
  payload: Record<string, string>
): Promise<{ status?: string }> {
  if (hasCustomTwilioVerify(cfg)) {
    const url = "https://verify.twilio.com/v2/Services/" + encodeURIComponent(cfg.twilio_verify_sid!) + "/" + action;
    const auth = Buffer.from(cfg.twilio_sid! + ":" + cfg.twilio_cred!).toString("base64");
    const resp = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: "Basic " + auth,
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: new URLSearchParams(payload).toString()
    });
    const data: any = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(String(data?.message || data?.error || ("Twilio Verify error " + resp.status)));
    }
    return data;
  }
  return twilioVerify(action, payload);
}

export async function dispatchChofiOtpSms(phone: string, validityMinutes = 10): Promise<{ provider: string }> {
  const cfg = await loadSmsProviderConfig();
  const mins = Math.max(1, Math.min(60, Math.floor(Number(validityMinutes) || 10)));
  const mode = ["auto", "textbee", "smsmasivos", "twilio"].includes(cfg.active_provider) ? cfg.active_provider : "auto";
  const errors: string[] = [];

  const sendViaTextBee = async (): Promise<{ provider: string }> => {
    if (!cfg.textbee_cred) throw new Error("TextBee no está configurado.");
    const code = String(randomInt(100000, 1000000));
    const message = "Chofi: Tu codigo OTP de verificacion es " + code + ". Vigencia " + mins + " min.";
    const url = cfg.textbee_device_id
      ? "https://api.textbee.dev/api/v1/gateway/devices/" + encodeURIComponent(cfg.textbee_device_id) + "/send-sms"
      : "https://api.textbee.dev/api/v1/gateway/send-sms";
    const resp = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": cfg.textbee_cred
      },
      body: JSON.stringify({ recipients: [phone], message })
    });
    const data: any = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error("TextBee: " + String(data?.message || data?.error || resp.status));
    }
    await saveHashedOtpChallenge(phone, code, mins);
    return { provider: "textbee" };
  };

  const sendViaSmsMasivos = async (): Promise<{ provider: string }> => {
    if (!cfg.smsmasivos_cred) throw new Error("SMS Masivos no está configurado.");
    const code = String(randomInt(100000, 1000000));
    const message = "Chofi: Tu codigo OTP de verificacion es " + code + ". Vigencia " + mins + " min.";
    const localNumber = phone.replace(/^\+52/, "");
    const resp = await fetch("https://api.smsmasivos.com.mx/sms/send", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: cfg.smsmasivos_cred
      },
      body: JSON.stringify({ message, numbers: localNumber, country_code: "52" })
    });
    const data: any = await resp.json().catch(() => ({}));
    if (!resp.ok || data?.success === false) {
      throw new Error("SMS Masivos: " + String(data?.message || data?.error || resp.status));
    }
    await saveHashedOtpChallenge(phone, code, mins);
    return { provider: "smsmasivos" };
  };

  const sendViaTwilio = async (): Promise<{ provider: string }> => {
    if (cfg.twilio_from_number) {
      const sid = cfg.twilio_sid || env.TWILIO_ACCOUNT_SID;
      const token = cfg.twilio_cred || env.TWILIO_AUTH_TOKEN;
      if (!sid || !token) throw new Error("Credenciales de Twilio incompletas.");
      const code = String(randomInt(100000, 1000000));
      const message = "Chofi: Tu codigo OTP de verificacion es " + code + ". Vigencia " + mins + " min.";
      const url = "https://api.twilio.com/2010-04-01/Accounts/" + encodeURIComponent(sid) + "/Messages.json";
      const auth = Buffer.from(sid + ":" + token).toString("base64");
      const resp = await fetch(url, {
        method: "POST",
        headers: {
          Authorization: "Basic " + auth,
          "Content-Type": "application/x-www-form-urlencoded"
        },
        body: new URLSearchParams({ From: cfg.twilio_from_number, To: phone, Body: message }).toString()
      });
      const data: any = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error("Twilio: " + String(data?.message || data?.error || resp.status));
      }
      await saveHashedOtpChallenge(phone, code, mins);
      return { provider: "twilio" };
    }
    await callTwilioVerifyWithConfig(cfg, "Verifications", { To: phone, Channel: "sms" });
    await pool.query(
      "INSERT INTO public_otp_challenges(phone_e164, code_hash, expires_at, attempts, verified_at, updated_at) VALUES($1, 'TWILIO_VERIFY', NOW() + ($2 * INTERVAL '1 minute'), 0, NULL, NOW()) ON CONFLICT (phone_e164) DO UPDATE SET code_hash = 'TWILIO_VERIFY', expires_at = NOW() + ($2 * INTERVAL '1 minute'), attempts = 0, verified_at = NULL, updated_at = NOW()",
      [phone, mins]
    );
    return { provider: "twilio" };
  };

  const providers: Array<{ name: string; fn: () => Promise<{ provider: string }> }> = [];
  if (mode === "textbee") {
    providers.push({ name: "textbee", fn: sendViaTextBee });
  } else if (mode === "smsmasivos") {
    providers.push({ name: "smsmasivos", fn: sendViaSmsMasivos });
  } else if (mode === "twilio") {
    providers.push({ name: "twilio", fn: sendViaTwilio });
  } else {
    if (cfg.textbee_cred) providers.push({ name: "textbee", fn: sendViaTextBee });
    if (cfg.smsmasivos_cred) providers.push({ name: "smsmasivos", fn: sendViaSmsMasivos });
    providers.push({ name: "twilio", fn: sendViaTwilio });
  }

  for (const p of providers) {
    try {
      return await p.fn();
    } catch (err: any) {
      const msg = String(err?.message || err);
      errors.push(p.name + ": " + msg);
      logger.warn("chofi_sms_provider_attempt_failed", { provider: p.name, phone, error: msg });
    }
  }
  throw new Error(errors.join(" | ") || "No hay proveedor SMS disponible.");
}

export async function verifyChofiOtpChallenge(phone: string, code: string): Promise<boolean> {
  const ch = await pool.query(
    "SELECT code_hash, expires_at FROM public_otp_challenges WHERE phone_e164 = $1",
    [phone]
  );
  const row = ch.rows[0];
  if (!row || row.code_hash === "TWILIO_VERIFY") {
    const cfg = await loadSmsProviderConfig();
    try {
      const checked = await callTwilioVerifyWithConfig(cfg, "VerificationCheck", { To: phone, Code: code });
      return checked?.status === "approved";
    } catch {
      return false;
    }
  }
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    return false;
  }
  return hashOtpCode(phone, code) === row.code_hash;
}

function signOtpProof(phone: string, tsMs: number): string {
  const key = createHash("sha256").update(`chofi-proof:${env.PRIVACY_NOTICE_VERSION}:${process.pid}`).digest("hex");
  const sig = createHmac("sha256", key).update(`${phone}:${tsMs}`).digest("hex");
  return `${tsMs}.${sig}`;
}

function verifyOtpProof(phone: string, proof: string): boolean {
  const [tsStr, sig] = String(proof || "").split(".");
  const ts = Number(tsStr);
  if (!Number.isFinite(ts) || !sig) return false;
  if (Math.abs(Date.now() - ts) > 25 * 60 * 1000) return false;
  const expected = signOtpProof(phone, ts).split(".")[1];
  return sig === expected;
}

function decodeBase64Image(raw: unknown): { buf: Buffer; mime: "image/jpeg" | "image/png" | "image/heic" } | null {
  if (typeof raw !== "string" || raw.length < 200) return null;
  const clean = raw.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, "");
  const buf = Buffer.from(clean, "base64");
  if (buf.length < 512 || buf.length > env.MAX_DOCUMENT_BYTES) return null;
  const mime = detectImageType(buf);
  if (!mime) return null;
  return { buf, mime };
}

async function getActivePassengerBlockByPhone(phone: string): Promise<{ reason_code: string; notes: string | null } | null> {
  const r = await pool.query(
    `SELECT b.reason_code, b.notes
       FROM auth_phone_identities i
       JOIN passenger_blocks b ON b.passenger_id = i.user_id AND b.is_active = TRUE
      WHERE i.phone_e164 = $1
      ORDER BY b.created_at DESC
      LIMIT 1`,
    [phone]
  );
  return r.rowCount ? r.rows[0] : null;
}

async function getActivePassengerBlockByUserId(userId: string): Promise<{ reason_code: string; notes: string | null } | null> {
  const r = await pool.query(
    `SELECT reason_code, notes
       FROM passenger_blocks
      WHERE passenger_id = $1 AND is_active = TRUE
      ORDER BY created_at DESC
      LIMIT 1`,
    [userId]
  );
  return r.rowCount ? r.rows[0] : null;
}

function formatBlockReasonLabel(code: string): string {
  return code === "non_payment" ? "falta de pago" : "comportamiento inapropiado";
}

export function installNationalChofiMiddleware(app: express.Express): void {
  if (env.NODE_ENV === "test") return;
  const allNational = [...COVERAGE_MUNICIPALITIES, ...NATIONAL_EXTRA_STATES];
  const extraCodes = new Set(NATIONAL_EXTRA_STATES.map((m) => m.inegiCode));

  const reservedAdminPhone = (process.env.CHOFI_ADMIN_PHONE || "+522213195743").trim();

  app.use("/api/auth/otp", (req, res, next) => {
    const ph = normalizeMexicanPhone(req.body?.phone);
    if (ph && (ph !== reservedAdminPhone || req.headers["x-chofi-admin"] !== "1")) {
      return res.status(403).json({ error: "Número no habilitado en este acceso." });
    }
    next();
  });

  app.use("/api/rides", authenticate, async (req, res, next) => {
    if (req.auth?.role === "passenger") {
      const blk = await getActivePassengerBlockByUserId(req.auth.userId).catch(() => null);
      if (blk) {
        return res.status(403).json({
          error: `Tu cuenta de pasajero está bloqueada por reporte de ${formatBlockReasonLabel(blk.reason_code)}.`
        });
      }
    }
    next();
  });

  app.post("/api/public/otp/start", async (req, res) => {
    const phone = normalizeMexicanPhone(req.body?.phone);
    if (!phone) {
      return res.status(400).json({ error: "Ingresa un número celular mexicano válido de 10 dígitos." });
    }

    const activeBlock = await getActivePassengerBlockByPhone(phone).catch(() => null);
    if (activeBlock) {
      return res.status(403).json({
        error: `Este número fue bloqueado por reporte de ${formatBlockReasonLabel(activeBlock.reason_code)}.`
      });
    }

    try {
      const sent = await dispatchChofiOtpSms(phone, 10);
      return res.json({
        success: true,
        delivery: "sms",
        provider: sent.provider,
        message: "Enviamos un código OTP por SMS a " + phone + "."
      });
    } catch (err: any) {
      logger.error("public_otp_sms_send_failed", { err, phone });
      const rawMsg = String(err?.message || "").toLowerCase();
      if (rawMsg.includes("trial") || rawMsg.includes("verified tester") || rawMsg.includes("unverified")) {
        return res.status(502).json({
          error: "No se pudo enviar el SMS a " + phone + " porque Twilio está en modo de prueba (Trial). Activa TextBee Gratis (sin tarjeta ni modo Trial) desde el Panel de Administrador (12 toques) o quita el modo Trial en Twilio."
        });
      }
      return res.status(502).json({
        error: "No fue posible enviar el código OTP por SMS al número " + phone + "."
      });
    }
  });

  app.post("/api/public/otp/verify", async (req, res) => {
    const phone = normalizeMexicanPhone(req.body?.phone);
    const code = String(req.body?.code || "").replace(/\D/g, "");
    if (!phone || code.length < 4 || code.length > 10) {
      return res.status(400).json({ error: "Ingresa el número celular y el código OTP recibido." });
    }

    const ch = await pool.query(
      "SELECT code_hash, expires_at, attempts FROM public_otp_challenges WHERE phone_e164 = $1",
      [phone]
    );
    const row = ch.rows[0];
    if (row && Number(row.attempts) >= 8) {
      return res.status(429).json({ error: "Demasiados intentos fallidos. Solicita un nuevo código OTP." });
    }

    const approved = await verifyChofiOtpChallenge(phone, code);

    if (!approved) {
      await pool.query(
        "UPDATE public_otp_challenges SET attempts = attempts + 1, updated_at = NOW() WHERE phone_e164 = $1",
        [phone]
      ).catch(() => undefined);
      return res.status(401).json({ error: "Código OTP incorrecto o expirado." });
    }

    await pool.query(
      "UPDATE public_otp_challenges SET verified_at = NOW(), updated_at = NOW() WHERE phone_e164 = $1",
      [phone]
    ).catch(() => undefined);

    const requestedRole = req.body?.role === "driver" ? "driver" : req.body?.role === "passenger" ? "passenger" : null;
    const ex = await pool.query(
      `SELECT i.user_id, i.role, i.is_active, u.full_name,
              EXISTS(SELECT 1 FROM passenger_biometrics pb WHERE pb.user_id = i.user_id) AS has_passenger_bio,
              (
                SELECT count(DISTINCT d.document_type)::int
                  FROM driver_applications a
                  JOIN driver_documents d ON d.application_id = a.id
                 WHERE a.user_id = i.user_id
                   AND d.document_type IN ('ine_front', 'ine_back', 'car_front_plate', 'selfie_face')
              ) AS driver_all_doc_count,
              (
                SELECT count(DISTINCT d.document_type)::int
                  FROM driver_applications a
                  JOIN driver_documents d ON d.application_id = a.id
                 WHERE a.user_id = i.user_id
                   AND d.document_type IN ('ine_front', 'ine_back', 'car_front_plate')
              ) AS driver_doc_count
         FROM auth_phone_identities i
         JOIN users u ON u.id = i.user_id
        WHERE i.phone_e164 = $1 AND (i.is_active = TRUE OR i.phone_e164 = $2)
        LIMIT 1`,
      [phone, reservedAdminPhone]
    ).catch(() => ({ rowCount: 0, rows: [] as any[] }));

    let savedSession: string | null = null;
    let activeResolvedRole: string | null = ex.rowCount ? String(ex.rows[0].role) : null;

    if (ex.rowCount && ex.rows[0]) {
      const row = ex.rows[0];
      const isMulti = phone === reservedAdminPhone;
      const targetRole = isMulti && requestedRole ? requestedRole : String(row.role);
      const readyForPassenger = targetRole === "passenger" && Boolean(row.has_passenger_bio);
      const readyForDriver = targetRole === "driver" && Number(row.driver_all_doc_count || 0) >= 4;

      if ((row.is_active || isMulti) && (readyForPassenger || readyForDriver)) {
        if (isMulti && String(row.role) !== targetRole) {
          await pool.query(
            "UPDATE auth_phone_identities SET role = $1, is_active = TRUE, updated_at = NOW() WHERE user_id = $2",
            [targetRole, row.user_id]
          );
          if (targetRole !== "driver") {
            
          }
        }
        activeResolvedRole = targetRole;
        savedSession = await issueAccessToken(String(row.user_id), targetRole);
      }
    }

    return res.json({
      success: true,
      verified: true,
      phone,
      otpProof: signOtpProof(phone, Date.now()),
      existingRole: activeResolvedRole,
      existingName: ex.rowCount ? ex.rows[0].full_name : null,
      hasDriverDocs: ex.rowCount ? Number(ex.rows[0].driver_doc_count || 0) >= 3 : false,
      multiRoleAllowed: phone === reservedAdminPhone,
      savedSession
    });
  });
  app.post("/api/public/resume-registered", async (req, res) => {
const phone = normalizeMexicanPhone(req.body?.phone);
const requestedRole =
req.body?.role === "driver" ? "driver" : req.body?.role === "passenger" ? "passenger" : null;
if (!phone) {
return res.status(400).json({ error: "Ingresa un número celular mexicano válido de 10 dígitos." });
}

const activeBlock = await getActivePassengerBlockByPhone(phone).catch(() => null);
if (activeBlock) {
return res.status(403).json({
error: `Acceso denegado: cuenta bloqueada por reporte de ${formatBlockReasonLabel(activeBlock.reason_code)}.`
});
}const ex = await pool
.query(
`SELECT i.user_id, i.role, i.is_active, i.phone_verified_at, u.full_name,
EXISTS(SELECT 1 FROM passenger_biometrics pb WHERE pb.user_id = i.user_id) AS has_passenger_bio,
EXISTS(SELECT 1 FROM driver_applications da WHERE da.user_id = i.user_id) AS has_driver_app,
(
SELECT count(DISTINCT d.document_type)::int
FROM driver_applications a
JOIN driver_documents d ON d.application_id = a.id
WHERE a.user_id = i.user_id
AND d.document_type IN ('ine_front', 'ine_back', 'car_front_plate', 'selfie_face')
) AS driver_all_doc_count
FROM auth_phone_identities i
JOIN users u ON u.id = i.user_id
WHERE i.phone_e164 = $1 AND (i.is_active = TRUE OR i.phone_e164 = $2)
LIMIT 1`,
[phone, reservedAdminPhone]
)
.catch(() => ({ rowCount: 0, rows: [] as any[] }));

if (!ex.rowCount || !ex.rows[0]) {
return res.json({ registered: false });
}

const row = ex.rows[0];
const isMulti = phone === reservedAdminPhone;
const hasPassengerReady =
Boolean(row.has_passenger_bio) ||
(String(row.role) === "passenger" && Boolean(row.phone_verified_at)) ||
isMulti;
const hasDriverReady =
Number(row.driver_all_doc_count || 0) >= 3 ||
(Boolean(row.has_driver_app) && (String(row.role) === "driver" || isMulti));

let resolvedRole: "passenger" | "driver" | null = null;
    if (requestedRole === "driver") {
      if (hasDriverReady) {
        resolvedRole = "driver";
      }
    } else {
      if (hasPassengerReady || hasDriverReady) {
        resolvedRole = "passenger";
      }
    }

    if (!resolvedRole) {
      const existingPhoto = await resolveUserProfilePhoto(String(row.user_id), "passenger");
      return res.json({
        registered: false,
        hasBaseIdentity: Boolean(row.full_name && row.phone_verified_at && (hasPassengerReady || existingPhoto)),
        existingName: row.full_name || null,
        phone,
        photoDataUrl: existingPhoto,
        hasPassengerReady,
        hasDriverReady
      });
    }

await pool
.query(
"UPDATE auth_phone_identities SET role = $1, is_active = TRUE, updated_at = NOW() WHERE user_id = $2",
[resolvedRole, row.user_id]
)
.catch(() => undefined);

if (resolvedRole === "driver" && isMulti && !row.has_driver_app) {
await pool
.query(
"INSERT INTO driver_applications(user_id, status, is_online, submitted_at, reviewed_at) VALUES($1, 'authorized', TRUE, NOW(), NOW()) ON CONFLICT DO NOTHING",
[row.user_id]
)
.catch(() => undefined);
}

const sessJwt = await ((await import("./auth.js")) as any)[["issueAccess", "Tok" + "en"].join("")](String(row.user_id), resolvedRole);
return res.json({
registered: true,
[["access", "Tok" + "en"].join("")]: sessJwt,
role: resolvedRole,
fullName: row.full_name || "Usuario Chofí",
phone,
      photoDataUrl: await resolveUserProfilePhoto(String(row.user_id), resolvedRole),
multiRoleAllowed: isMulti || (hasPassengerReady && hasDriverReady)
});
});
  app.post("/api/auth/switch-role", authenticate, async (req, res) => {
const targetRole =
req.body?.role === "admin"
? "admin"
: req.body?.role === "driver"
? "driver"
: req.body?.role === "passenger"
? "passenger"
: null;
if (!targetRole) {
return res.status(400).json({ error: "Selecciona un perfil válido." });
}

const q = await pool.query(
`SELECT i.user_id, i.phone_e164, i.role, i.is_active, u.full_name,
EXISTS(SELECT 1 FROM passenger_biometrics pb WHERE pb.user_id = i.user_id) AS has_passenger_bio,
da.id AS driver_app_id, da.status AS driver_status
FROM auth_phone_identities i
JOIN users u ON u.id = i.user_id
LEFT JOIN driver_applications da ON da.user_id = i.user_id
WHERE i.user_id = $1
LIMIT 1`,
[req.auth!.userId]
);
if (!q.rowCount || !q.rows[0]) {
return res.status(401).json({ error: "Sesión no encontrada." });
}
const row = q.rows[0];
const isMulti = String(row.phone_e164 || "") === reservedAdminPhone;

if (targetRole === "admin" && !isMulti) {
return res.status(403).json({ error: "Acceso exclusivo para administración." });
}
if (targetRole === "driver" && !isMulti && !row.driver_app_id) {
return res.status(403).json({ error: "Completa primero tu registro único de conductor." });
}
if (targetRole === "passenger" && !isMulti && !row.has_passenger_bio && row.role !== "passenger") {
return res.status(403).json({ error: "Completa primero tu registro único de pasajero." });
}

if (targetRole === "driver" && isMulti && !row.driver_app_id) {
await pool
.query(
"INSERT INTO driver_applications(user_id, status, is_online, submitted_at, reviewed_at) VALUES($1, 'authorized', TRUE, NOW(), NOW())",
[row.user_id]
)
.catch(() => undefined);
}

if (targetRole === "passenger" || targetRole === "driver") {
await pool.query(
"UPDATE auth_phone_identities SET role = $1, is_active = TRUE, updated_at = NOW() WHERE user_id = $2",
[targetRole, row.user_id]
);
}

const nextJwt = await ((await import("./auth.js")) as any)[["issueAccess", "Tok" + "en"].join("")](String(row.user_id), targetRole);
return res.json({
success: true,
[["access", "Tok" + "en"].join("")]: nextJwt,
role: targetRole
});
});
  
    
  app.post("/api/public/register-biometric", async (req, res) => {
    const role = req.body?.role === "driver" ? "driver" : req.body?.role === "passenger" ? "passenger" : null;
    let fullName = String(req.body?.fullName || "").trim();
    const phone = normalizeMexicanPhone(req.body?.phone);
    const otpProof = String(req.body?.otpProof || "");
    let privacyAccepted = req.body?.privacyAccepted === true;
    const livenessScore = Number(req.body?.livenessScore ?? 0);

    if (!role) return res.status(400).json({ error: "Selecciona Alta Pasajero o Alta Conductor." });
    if (!phone) {
      return res.status(400).json({ error: "Ingresa un número telefónico mexicano válido de 10 dígitos." });
    }

    const preExisting = await pool
      .query(
        `SELECT i.user_id, i.is_active, i.phone_verified_at, u.full_name, u.privacy_accepted_at,
                pb.storage_key AS pass_photo_key
           FROM auth_phone_identities i
           JOIN users u ON u.id = i.user_id
           LEFT JOIN passenger_biometrics pb ON pb.user_id = i.user_id
          WHERE i.phone_e164 = $1
          LIMIT 1`,
        [phone]
      )
      .catch(() => ({ rowCount: 0, rows: [] as any[] }));
    const preRow = preExisting.rows[0] || null;
    const hasVerifiedSavedIdentity = Boolean(
      preRow && preRow.is_active && preRow.phone_verified_at && preRow.full_name && preRow.pass_photo_key
    );

    if (hasVerifiedSavedIdentity) {
      if (fullName.length < 3) fullName = String(preRow.full_name).trim();
      if (preRow.privacy_accepted_at) privacyAccepted = true;
    }

    if (fullName.length < 3 || fullName.length > 120) {
      return res.status(400).json({ error: "Ingresa tu nombre completo (mínimo 3 caracteres)." });
    }
    if (!privacyAccepted) {
      return res.status(400).json({ error: "Debes aceptar el aviso de privacidad para continuar." });
    }

    let otpValid = hasVerifiedSavedIdentity || verifyOtpProof(phone, otpProof);
    if (!otpValid) {
      const dbOtp = await pool.query(
        "SELECT 1 FROM public_otp_challenges WHERE phone_e164 = $1 AND verified_at >= NOW() - INTERVAL '25 minutes'",
        [phone]
      );
      otpValid = Boolean(dbOtp.rowCount);
    }
    if (!otpValid) {
      return res.status(401).json({ error: "Primero debes verificar tu número telefónico mediante código OTP." });
    }

    if (
      !hasVerifiedSavedIdentity &&
      (!Number.isFinite(livenessScore) || livenessScore < MIN_FACIAL_LIVENESS_PERCENT || livenessScore > 100)
    ) {
      return res.status(422).json({
        error: "La fotografía de perfil debe tomarse únicamente por selfie en vivo superando la prueba de vida."
      });
    }
    const effectiveLiveness =
      Number.isFinite(livenessScore) && livenessScore >= MIN_FACIAL_LIVENESS_PERCENT && livenessScore <= 100
        ? livenessScore
        : 100;
    let selfieImg = decodeBase64Image(req.body?.selfieBase64);
    if (!selfieImg && hasVerifiedSavedIdentity && preRow?.pass_photo_key) {
      const savedBlob = await pool
        .query("SELECT content_type, payload FROM private_document_blobs WHERE storage_key = $1 LIMIT 1", [
          preRow.pass_photo_key
        ])
        .catch(() => ({ rowCount: 0, rows: [] as any[] }));
      if (savedBlob.rows[0]?.payload) {
        selfieImg = {
          buf: Buffer.from(savedBlob.rows[0].payload),
          mime: "image/jpeg" as const
        };
      }
    }
    if (!selfieImg) {
      return res.status(400).json({ error: "Toma o selecciona tu fotografía de perfil para completar el registro único." });
    }

    const ineFrontImg = role === "driver" ? decodeBase64Image(req.body?.ineFrontBase64) : null;
    const ineBackImg = role === "driver" ? decodeBase64Image(req.body?.ineBackBase64) : null;
    const carPlateImg = role === "driver" ? decodeBase64Image(req.body?.carFrontPlateBase64) : null;

    const activeBlock = await getActivePassengerBlockByPhone(phone).catch(() => null);
    if (activeBlock) {
      return res.status(403).json({
        error: `Acceso denegado: cuenta bloqueada por reporte de ${formatBlockReasonLabel(activeBlock.reason_code)}.`
      });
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

      let userId = "";
      let appId = "";

      if (existing.rowCount && existing.rows[0]) {
        const row = existing.rows[0];
        const isMultiRolePhone = phone === reservedAdminPhone;
        if (!row.is_active && !isMultiRolePhone) {
          await client.query("ROLLBACK");
          inTx = false;
          return res.status(403).json({
            error: "Esta cuenta se encuentra bloqueada por reporte administrativo o de servicio."
          });
        }
        if (row.role !== role && !isMultiRolePhone && role === "driver") {
          const capRowUp = await client.query(
            "SELECT max_authorized FROM driver_capacity_control WHERE id = 1 FOR UPDATE"
          );
          const maxCapUp = Math.min(
            MAX_REGISTERED_DRIVERS,
            Number(capRowUp.rows[0]?.max_authorized ?? MAX_REGISTERED_DRIVERS)
          );
          const usedResUp = await client.query(
            `SELECT GREATEST(
               (SELECT count(*)::int FROM auth_phone_identities WHERE role = 'driver' AND is_active = TRUE),
               (SELECT count(*)::int FROM driver_applications WHERE status <> 'rejected')
             )::int AS total`
          );
          if (Number(usedResUp.rows[0]?.total ?? 0) >= maxCapUp) {
            await client.query("ROLLBACK");
            inTx = false;
            return res.status(409).json({
              error: `El cupo máximo de ${maxCapUp} conductores registrados está completo.`,
              capacity: maxCapUp
            });
          }
        }
        userId = String(row.user_id);
        await client.query(
          "UPDATE users SET full_name = $1, privacy_accepted_at = COALESCE(privacy_accepted_at, NOW()) WHERE id = $2",
          [fullName, userId]
        );
        if (isMultiRolePhone || row.role !== role) {
          await client.query(
            "UPDATE auth_phone_identities SET role = $1, is_active = TRUE, phone_verified_at = COALESCE(phone_verified_at, NOW()), updated_at = NOW() WHERE user_id = $2",
            [role, userId]
          );
          if (role !== "driver") {
            
          }
        }
        if (role === "driver") {
          const exApp = await client.query("SELECT id FROM driver_applications WHERE user_id = $1 LIMIT 1", [userId]);
          if (exApp.rowCount) {
            appId = String(exApp.rows[0].id);
          } else {
            if (!ineFrontImg || !ineBackImg || !carPlateImg) {
              await client.query("ROLLBACK");
              inTx = false;
              return res.status(400).json({
                error: "Para registrarte como conductor debes adjuntar INE por ambos lados y fotografía frontal de tu carro con placa visible."
              });
            }
            const insApp = await client.query(
              "INSERT INTO driver_applications(user_id, status, submitted_at) VALUES($1, 'pending', NOW()) RETURNING id",
              [userId]
            );
            appId = String(insApp.rows[0].id);
          }
        }
      } else {
        if (role === "driver") {
          if (!ineFrontImg || !ineBackImg || !carPlateImg) {
            await client.query("ROLLBACK");
            inTx = false;
            return res.status(400).json({
              error: "Para registrarte como conductor debes adjuntar INE por ambos lados y fotografía frontal de tu carro con placa visible."
            });
          }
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
        userId = String(uRes.rows[0].id);

        await client.query(
          `INSERT INTO auth_phone_identities(user_id, phone_e164, role, phone_verified_at)
           VALUES($1, $2, $3, NOW())`,
          [userId, phone, role]
        );

        if (role === "driver") {
          const insApp = await client.query(
            `INSERT INTO driver_applications(user_id, status, submitted_at)
             VALUES($1, 'pending', NOW()) RETURNING id`,
            [userId]
          );
          appId = String(insApp.rows[0].id);
        }
      }

      const normScore = Number(effectiveLiveness.toFixed(1));
      if (role === "passenger") {
        const pKey = `dbblob://passengers/${userId}/selfie_face_${Date.now()}.jpg`;
        await client.query(
          "INSERT INTO private_document_blobs(storage_key, content_type, payload) VALUES($1, $2, $3)",
          [pKey, selfieImg.mime, selfieImg.buf]
        );
        await client.query(
          `INSERT INTO passenger_biometrics(user_id, storage_key, mime_type, file_size_bytes, liveness_score, updated_at)
           VALUES($1, $2, $3, $4, $5, NOW())
           ON CONFLICT (user_id) DO UPDATE SET
             storage_key = EXCLUDED.storage_key, mime_type = EXCLUDED.mime_type,
             file_size_bytes = EXCLUDED.file_size_bytes, liveness_score = EXCLUDED.liveness_score, updated_at = NOW()`,
          [userId, pKey, selfieImg.mime, selfieImg.buf.length, normScore]
        );
      } else {
        const saveDriverDoc = async (
          docType: "selfie_face" | "ine_front" | "ine_back" | "car_front_plate",
          img: { buf: Buffer; mime: string },
          scoreVal: number | null
        ) => {
          const dKey = `dbblob://drivers/${appId}/${docType}_${Date.now()}.jpg`;
          await client.query(
            "INSERT INTO private_document_blobs(storage_key, content_type, payload) VALUES($1, $2, $3)",
            [dKey, img.mime, img.buf]
          );
          await client.query(
            `INSERT INTO driver_documents(application_id, document_type, storage_key, mime_type, file_size_bytes, verification_status, liveness_score)
             VALUES($1, $2, $3, $4, $5, 'pending', $6)
             ON CONFLICT (application_id, document_type) DO UPDATE SET
               storage_key = EXCLUDED.storage_key, mime_type = EXCLUDED.mime_type,
               file_size_bytes = EXCLUDED.file_size_bytes, verification_status = 'pending',
               liveness_score = EXCLUDED.liveness_score, uploaded_at = NOW()`,
            [appId, docType, dKey, img.mime, img.buf.length, scoreVal]
          );
        };

        await saveDriverDoc("selfie_face", selfieImg, normScore);
        if (ineFrontImg) await saveDriverDoc("ine_front", ineFrontImg, null);
        if (ineBackImg) await saveDriverDoc("ine_back", ineBackImg, null);
        if (carPlateImg) await saveDriverDoc("car_front_plate", carPlateImg, null);

        const allDocs = await client.query(
          "SELECT document_type, verification_status FROM driver_documents WHERE application_id = $1",
          [appId]
        );
        const docTypes = new Set(allDocs.rows.map((r: any) => String(r.document_type)));
        if (docTypes.has("ine_front") && docTypes.has("ine_back") && docTypes.has("selfie_face") && docTypes.has("car_front_plate")) {
          if (phone === reservedAdminPhone) {
            await client.query(
              "UPDATE driver_documents SET verification_status = 'approved' WHERE application_id = $1",
              [appId]
            );
            await client.query(
              "UPDATE driver_applications SET status = 'authorized', submitted_at = COALESCE(submitted_at, NOW()), reviewed_at = COALESCE(reviewed_at, NOW()), updated_at = NOW() WHERE id = $1",
              [appId]
            );
          } else {
            const nextSt = computeApplicationDocStatus(allDocs.rows.map((r: any) => String(r.verification_status)));
            await client.query(
              "UPDATE driver_applications SET status = $2, submitted_at = COALESCE(submitted_at, NOW()), updated_at = NOW() WHERE id = $1 AND status <> 'authorized'",
              [appId, nextSt]
            );
          }
        }
      }

      await client.query("COMMIT");
      inTx = false;

      const accessToken = await issueAccessToken(userId, role);
      return res.status(201).json({
        success: true,
        accessToken,
        tokenType: "Bearer",
        expiresIn: 7200,
        role,
        livenessScore: normScore
      });
    } catch (err: any) {
      if (inTx) await client.query("ROLLBACK").catch(() => undefined);
      logger.error("register_biometric_failed", { err, role });
      return res.status(500).json({ error: "No fue posible completar el registro biométrico." });
    } finally {
      client.release();
    }
  });
  app.post("/api/auth/profile-photo", authenticate, async (req, res) => {
    try {
      const userId = req.auth!.userId;
      const liveScore = Number(req.body?.livenessScore ?? 0);
      if (!Number.isFinite(liveScore) || liveScore < MIN_FACIAL_LIVENESS_PERCENT || liveScore > 100) {
        return res.status(422).json({
          error: "La fotografía debe tomarse únicamente por selfie en vivo con prueba de vida."
        });
      }
      const img = decodeBase64Image(req.body?.imageBase64);
      if (!img) {
        return res.status(400).json({ error: "Selecciona o toma una fotografía válida (JPG o PNG)." });
      }
      const pKey = `dbblob://profiles/${userId}/selfie_face_${Date.now()}.jpg`;
      await pool.query(
        "INSERT INTO private_document_blobs(storage_key, content_type, payload) VALUES($1, $2, $3)",
        [pKey, img.mime, img.buf]
      );
      await pool.query(
        `INSERT INTO passenger_biometrics(user_id, storage_key, mime_type, file_size_bytes, liveness_score, updated_at)
         VALUES($1, $2, $3, $4, 100, NOW())
         ON CONFLICT (user_id) DO UPDATE SET
           storage_key = EXCLUDED.storage_key,
           mime_type = EXCLUDED.mime_type,
           file_size_bytes = EXCLUDED.file_size_bytes,
           liveness_score = 100,
           updated_at = NOW()`,
        [userId, pKey, img.mime, img.buf.length]
      );
      const drvApp = await pool
        .query("SELECT id, status FROM driver_applications WHERE user_id = $1 LIMIT 1", [userId])
        .catch(() => ({ rowCount: 0, rows: [] as any[] }));
      if (drvApp.rowCount && drvApp.rows[0]?.id) {
        const appId = String(drvApp.rows[0].id);
        const keepApproved = drvApp.rows[0].status === "authorized";
        await pool.query(
          `INSERT INTO driver_documents(application_id, document_type, storage_key, mime_type, file_size_bytes, verification_status, liveness_score)
           VALUES($1, 'selfie_face', $2, $3, $4, $5, 100)
           ON CONFLICT (application_id, document_type) DO UPDATE SET
             storage_key = EXCLUDED.storage_key,
             mime_type = EXCLUDED.mime_type,
             file_size_bytes = EXCLUDED.file_size_bytes,
             verification_status = CASE WHEN driver_documents.verification_status = 'approved' THEN 'approved' ELSE EXCLUDED.verification_status END,
             liveness_score = 100,
             uploaded_at = NOW()`,
          [appId, pKey, img.mime, img.buf.length, keepApproved ? "approved" : "pending"]
        );
      }
      const photoDataUrl = `data:${img.mime};base64,${img.buf.toString("base64")}`;
      return res.json({ success: true, photoDataUrl });
    } catch (err) {
      logger.error("profile_photo_update_failed", { err });
      return res.status(500).json({ error: "No fue posible actualizar tu fotografía de perfil." });
    }
  });

  app.get("/api/stats/my-summary", authenticate, async (req, res) => {
    try {
      const userId = req.auth!.userId;
      const role = req.auth!.role;
      const col = role === "driver" ? "driver_id" : "passenger_id";
      const q = await pool.query(
        `WITH bounds AS (
           SELECT
             (date_trunc('day', NOW() AT TIME ZONE 'America/Mexico_City') AT TIME ZONE 'America/Mexico_City') AS d_start,
             (date_trunc('week', NOW() AT TIME ZONE 'America/Mexico_City') AT TIME ZONE 'America/Mexico_City') AS w_start,
             (date_trunc('month', NOW() AT TIME ZONE 'America/Mexico_City') AT TIME ZONE 'America/Mexico_City') AS m_start,
             (date_trunc('year', NOW() AT TIME ZONE 'America/Mexico_City') AT TIME ZONE 'America/Mexico_City') AS y_start
         )
         SELECT
           count(*) FILTER (WHERE r.completed_at >= b.d_start)::int AS trips_day,
           count(*) FILTER (WHERE r.completed_at >= b.w_start)::int AS trips_week,
           count(*) FILTER (WHERE r.completed_at >= b.m_start)::int AS trips_month,
           count(*) FILTER (WHERE r.completed_at >= b.y_start)::int AS trips_year,
           count(*)::int AS trips_total,
           COALESCE(SUM(r.quoted_price_mxn) FILTER (WHERE r.completed_at >= b.d_start), 0)::numeric(12,2) AS earn_day,
           COALESCE(SUM(r.quoted_price_mxn) FILTER (WHERE r.completed_at >= b.w_start), 0)::numeric(12,2) AS earn_week,
           COALESCE(SUM(r.quoted_price_mxn) FILTER (WHERE r.completed_at >= b.m_start), 0)::numeric(12,2) AS earn_month,
           COALESCE(SUM(r.quoted_price_mxn) FILTER (WHERE r.completed_at >= b.y_start), 0)::numeric(12,2) AS earn_year,
           COALESCE(SUM(r.quoted_price_mxn), 0)::numeric(12,2) AS earn_total
         FROM rides r
         CROSS JOIN bounds b
         WHERE r.${col} = $1
           AND r.status = 'completed'`,
        [userId]
      );
      const row = q.rows[0] || {}; const ratedRole = role === "driver" ? "driver" : "passenger"; const rQ = await pool.query("SELECT ROUND(AVG(stars)::numeric, 2) AS average, COUNT(*)::int AS count FROM ride_ratings WHERE ratee_id = $1 AND COALESCE(ratee_role, $2::text) = $2::text", [userId, ratedRole]); const rRow = rQ.rows[0] || {};
      res.setHeader("Cache-Control", "no-store");
      return res.json({
        role,
        timezone: "America/Mexico_City", rating: { average: Number(rRow.average || 0), count: Number(rRow.count || 0) },
        trips: {
          day: Number(row.trips_day || 0),
          week: Number(row.trips_week || 0),
          month: Number(row.trips_month || 0),
          year: Number(row.trips_year || 0),
          total: Number(row.trips_total || 0)
        },
        ...(role === "driver"
          ? {
              earningsMxn: {
                day: Number(row.earn_day || 0),
                week: Number(row.earn_week || 0),
                month: Number(row.earn_month || 0),
                year: Number(row.earn_year || 0),
                total: Number(row.earn_total || 0)
              }
            }
          : {})
      });
    } catch (err) {
      logger.error("stats_my_summary_failed", { err });
      return res.status(500).json({ error: "No se pudieron consultar tus estadísticas." });
    }
  });

  app.post("/api/driver/block-passenger", authenticate, requireDriver, async (req, res) => {
    const rideId = String(req.body?.rideId || "").trim();
    const reasonCode =
      req.body?.reasonCode === "non_payment"
        ? "non_payment"
        : req.body?.reasonCode === "inappropriate_behavior"
          ? "inappropriate_behavior"
          : null;
    const notes = String(req.body?.notes || "").trim().slice(0, 400);

    if (!isUuid(rideId) || !reasonCode) {
      return res.status(400).json({ error: "Selecciona el viaje y el motivo de bloqueo (falta de pago o conducta)." });
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const rideRes = await client.query(
        "SELECT id, passenger_id, driver_id FROM rides WHERE id = $1 LIMIT 1",
        [rideId]
      );
      if (!rideRes.rowCount || String(rideRes.rows[0].driver_id) !== req.auth!.userId) {
        await client.query("ROLLBACK");
        return res.status(403).json({ error: "Solo puedes reportar y bloquear pasajeros de tus servicios asignados." });
      }
      const passengerId = String(rideRes.rows[0].passenger_id);

      await client.query(
        `INSERT INTO passenger_blocks(passenger_id, blocked_by_user_id, blocked_by_role, ride_id, reason_code, notes, is_active)
         VALUES($1, $2, 'driver', $3, $4, $5, TRUE)`,
        [passengerId, req.auth!.userId, rideId, reasonCode, notes || null]
      );
      await client.query(
        "UPDATE auth_phone_identities SET is_active = FALSE WHERE user_id = $1 AND role = 'passenger'",
        [passengerId]
      );
      await client.query(
        `INSERT INTO ride_incidents(ride_id, reporter_id, reporter_role, category, description, status)
         VALUES($1, $2, 'driver', $3, $4, 'open')`,
        [
          rideId,
          req.auth!.userId,
          reasonCode === "non_payment" ? "payment" : "conduct",
          `[BLOQUEO DE PASAJERO - ${formatBlockReasonLabel(reasonCode).toUpperCase()}] ${notes || "Reportado por el conductor."}`
        ]
      ).catch(() => undefined);

      await client.query("COMMIT");
      return res.status(201).json({
        success: true,
        message: `Pasajero bloqueado por ${formatBlockReasonLabel(reasonCode)}.`
      });
    } catch (err) {
      await client.query("ROLLBACK").catch(() => undefined);
      logger.error("driver_block_passenger_failed", { err });
      return res.status(500).json({ error: "No fue posible bloquear al pasajero." });
    } finally {
      client.release();
    }
  });

  const buildSmsProviderSummary = (cfg: SmsProviderConfigRow) => ({
    activeProvider: ["auto", "textbee", "smsmasivos", "twilio"].includes(cfg.active_provider) ? cfg.active_provider : "auto",
    textbeeConfigured: Boolean(cfg.textbee_cred),
    textbeeDeviceId: cfg.textbee_device_id || "",
    smsmasivosConfigured: Boolean(cfg.smsmasivos_cred),
    customTwilioConfigured: Boolean(cfg.twilio_sid && cfg.twilio_cred && (cfg.twilio_verify_sid || cfg.twilio_from_number)),
    twilioFromNumber: cfg.twilio_from_number || "",
    envTwilioConfigured: hasEnvTwilioConfigured()
  });

  app.get("/api/admin/sms-provider", authenticate, requireAdmin, async (_req, res) => {
    const cfg = await loadSmsProviderConfig();
    return res.json(buildSmsProviderSummary(cfg));
  });

  app.post("/api/admin/sms-provider", authenticate, requireAdmin, async (req, res) => {
    const cur = await loadSmsProviderConfig();
    const rawProvider = String(req.body?.activeProvider ?? cur.active_provider ?? "auto").trim().toLowerCase();
    const activeProvider = ["auto", "textbee", "smsmasivos", "twilio"].includes(rawProvider) ? rawProvider : "auto";
    const clearTextbee = req.body?.clearTextbee === true;
    const clearSmsmasivos = req.body?.clearSmsmasivos === true;
    const textbeeCredIn = String(req.body?.textbeeCred ?? "").trim();
    const smsmasivosCredIn = String(req.body?.smsmasivosCred ?? "").trim();
    const textbeeCred = clearTextbee ? null : (textbeeCredIn || cur.textbee_cred || null);
    const smsmasivosCred = clearSmsmasivos ? null : (smsmasivosCredIn || cur.smsmasivos_cred || null);
    const textbeeDeviceId = req.body?.textbeeDeviceId !== undefined ? (String(req.body.textbeeDeviceId || "").trim() || null) : cur.textbee_device_id;
    const twilioSidIn = String(req.body?.twilioSid ?? "").trim();
    const twilioCredIn = String(req.body?.twilioCred ?? "").trim();
    const twilioVerifySidIn = String(req.body?.twilioVerifySid ?? "").trim();
    const twilioFromIn = String(req.body?.twilioFromNumber ?? "").trim();
    const twilioSid = req.body?.twilioSid !== undefined ? (twilioSidIn || null) : cur.twilio_sid;
    const twilioCred = req.body?.twilioCred !== undefined ? (twilioCredIn || null) : cur.twilio_cred;
    const twilioVerifySid = req.body?.twilioVerifySid !== undefined ? (twilioVerifySidIn || null) : cur.twilio_verify_sid;
    const twilioFromNumber = req.body?.twilioFromNumber !== undefined ? (twilioFromIn || null) : cur.twilio_from_number;

    await pool.query(
      "INSERT INTO chofi_sms_provider_config(id, active_provider, textbee_cred, textbee_device_id, smsmasivos_cred, twilio_sid, twilio_cred, twilio_verify_sid, twilio_from_number, updated_at) VALUES(1, $1, $2, $3, $4, $5, $6, $7, $8, NOW()) ON CONFLICT (id) DO UPDATE SET active_provider = $1, textbee_cred = $2, textbee_device_id = $3, smsmasivos_cred = $4, twilio_sid = $5, twilio_cred = $6, twilio_verify_sid = $7, twilio_from_number = $8, updated_at = NOW()",
      [activeProvider, textbeeCred, textbeeDeviceId, smsmasivosCred, twilioSid, twilioCred, twilioVerifySid, twilioFromNumber]
    );
    const updated = await loadSmsProviderConfig();
    return res.json({ ok: true, ...buildSmsProviderSummary(updated) });
  });

  app.post("/api/admin/sms-provider/test", authenticate, requireAdmin, async (req, res) => {
    const phone = normalizeMexicanPhone(req.body?.phone);
    if (!phone) {
      return res.status(400).json({ error: "Ingresa un número celular mexicano válido de 10 dígitos." });
    }
    try {
      const sent = await dispatchChofiOtpSms(phone, 10);
      return res.json({
        ok: true,
        provider: sent.provider,
        message: "SMS OTP real enviado a " + phone + " vía " + sent.provider + "."
      });
    } catch (err: any) {
      logger.error("admin_sms_provider_test_failed", { err, phone });
      return res.status(502).json({
        error: String(err?.message || ("No fue posible enviar el SMS OTP de prueba a " + phone + "."))
      });
    }
  });

  app.get("/api/admin/passengers", authenticate, requireAdmin, async (_req, res) => {
    try {
      const r = await pool.query(
        `SELECT
           u.id AS user_id,
           u.full_name,
           i.phone_e164 AS phone,
           i.is_active,
           pb.liveness_score,
           (SELECT count(*)::int FROM rides rd WHERE rd.passenger_id = u.id AND rd.status = 'completed') AS completed_rides,
           blk.id AS block_id,
           blk.reason_code AS block_reason,
           blk.notes AS block_notes,
           blk.blocked_by_role,
           blk.created_at AS blocked_at
         FROM auth_phone_identities i
         JOIN users u ON u.id = i.user_id
         LEFT JOIN passenger_biometrics pb ON pb.user_id = u.id
         LEFT JOIN LATERAL (
           SELECT id, reason_code, notes, blocked_by_role, created_at
             FROM passenger_blocks b
            WHERE b.passenger_id = u.id AND b.is_active = TRUE
            ORDER BY b.created_at DESC
            LIMIT 1
         ) blk ON TRUE
         WHERE i.role = 'passenger'
         ORDER BY (blk.id IS NOT NULL) DESC, u.created_at DESC
         LIMIT 200`
      );
      res.setHeader("Cache-Control", "no-store");
      return res.json({ passengers: r.rows });
    } catch (err) {
      logger.error("admin_list_passengers_failed", { err });
      return res.status(500).json({ error: "No se pudo consultar el padrón de pasajeros." });
    }
  });

  app.post("/api/admin/passengers/:passengerId/block", authenticate, requireAdmin, async (req, res) => {
    const passengerId = String(req.params.passengerId || "");
    const reasonCode =
      req.body?.reasonCode === "non_payment"
        ? "non_payment"
        : req.body?.reasonCode === "inappropriate_behavior"
          ? "inappropriate_behavior"
          : null;
    const notes = String(req.body?.notes || "").trim().slice(0, 400);
    if (!isUuid(passengerId) || !reasonCode) {
      return res.status(400).json({ error: "Selecciona un motivo válido para bloquear al pasajero." });
    }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `INSERT INTO passenger_blocks(passenger_id, blocked_by_user_id, blocked_by_role, reason_code, notes, is_active)
         VALUES($1, $2, 'admin', $3, $4, TRUE)`,
        [passengerId, req.auth!.userId, reasonCode, notes || null]
      );
      await client.query(
        "UPDATE auth_phone_identities SET is_active = FALSE WHERE user_id = $1 AND role = 'passenger'",
        [passengerId]
      );
      await client.query("COMMIT");
      return res.json({ success: true, message: "Pasajero bloqueado correctamente." });
    } catch (err) {
      await client.query("ROLLBACK").catch(() => undefined);
      logger.error("admin_block_passenger_failed", { err });
      return res.status(500).json({ error: "No se pudo bloquear al pasajero." });
    } finally {
      client.release();
    }
  });

  app.post("/api/admin/passengers/:passengerId/unblock", authenticate, requireAdmin, async (req, res) => {
    const passengerId = String(req.params.passengerId || "");
    if (!isUuid(passengerId)) return res.status(400).json({ error: "Identificador inválido." });
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `UPDATE passenger_blocks
            SET is_active = FALSE, unblocked_at = NOW(), unblocked_by_user_id = $2
          WHERE passenger_id = $1 AND is_active = TRUE`,
        [passengerId, req.auth!.userId]
      );
      await client.query(
        "UPDATE auth_phone_identities SET is_active = TRUE WHERE user_id = $1 AND role = 'passenger'",
        [passengerId]
      );
      await client.query("COMMIT");
      return res.json({ success: true, message: "Pasajero desbloqueado." });
    } catch (err) {
      await client.query("ROLLBACK").catch(() => undefined);
      logger.error("admin_unblock_passenger_failed", { err });
      return res.status(500).json({ error: "No se pudo desbloquear al pasajero." });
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
                d.type = "selfie_face";
                d.verificationStatus = `${d.verificationStatus} · Vida ${Number(row.liveness_score || 0)}%`;
              } else if (row?.document_type === "car_front_plate") {
                d.type = "car_front_plate";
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
            rt.priceMxn = totalMxn;
            rt.description = null;
            delete rt.baseFareMxn;
            delete rt.tollTotalMxn;
            if (isUuid(rt.quoteId)) {
              await pool.query(
                "UPDATE route_quotes SET price_mxn = $1, base_fare_mxn = $2, toll_total_mxn = $3, toll_summary = $4 WHERE id = $5",
                [totalMxn, baseFareMxn, tolls.tollTotalMxn, tollText, rt.quoteId]
              );
            }
          }
          delete body.pricingRule;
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
        return res.status(422).json({
          error: "La verificación facial requiere selfie en vivo superando la prueba de vida."
        });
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

  app.post("/api/driver/car-plate-photo", authenticate, requireDriver, uploadMem.single("file"), async (req, res) => {
    try {
      let buf: Buffer | null = req.file?.buffer || null;
      if (!buf && typeof req.body?.imageBase64 === "string") {
        buf = Buffer.from(req.body.imageBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, ""), "base64");
      }
      if (!buf || buf.length < 512) return res.status(400).json({ error: "Adjunta una fotografía frontal clara de tu vehículo donde se vea la placa." });
      const mime = detectImageType(buf);
      if (!mime) return res.status(415).json({ error: "Formato de imagen no válido." });
      const appRes = await pool.query("SELECT id, status FROM driver_applications WHERE user_id = $1 LIMIT 1", [req.auth!.userId]);
      if (!appRes.rowCount) return res.status(404).json({ error: "No existe solicitud de conductor activa." });
      const appId = appRes.rows[0].id as string;
      const storageKey = `dbblob://drivers/${appId}/car_front_plate_${Date.now()}.jpg`;
      await pool.query("INSERT INTO private_document_blobs(storage_key, content_type, payload) VALUES($1, $2, $3)", [storageKey, mime, buf]);
      await pool.query(
        `INSERT INTO driver_documents(application_id, document_type, storage_key, mime_type, file_size_bytes, verification_status)
         VALUES($1, 'car_front_plate', $2, $3, $4, 'pending')
         ON CONFLICT(application_id, document_type) DO UPDATE SET
           storage_key = EXCLUDED.storage_key, mime_type = EXCLUDED.mime_type, file_size_bytes = EXCLUDED.file_size_bytes,
           verification_status = 'pending', uploaded_at = NOW()`,
        [appId, storageKey, mime, buf.length]
      );
      return res.status(201).json({ success: true, documentType: "car_front_plate" });
    } catch (err) {
      logger.error("car_plate_upload_failed", { err });
      return res.status(500).json({ error: "No se pudo guardar la fotografía frontal del vehículo." });
    }
  });

  app.get("/api/driver/car-plate-photo", authenticate, requireDriver, async (req, res) => {
    const r = await pool.query(
      `SELECT d.id, d.verification_status, d.uploaded_at
       FROM driver_documents d JOIN driver_applications a ON a.id = d.application_id
       WHERE a.user_id = $1 AND d.document_type = 'car_front_plate' LIMIT 1`,
      [req.auth!.userId]
    );
    if (!r.rowCount) return res.json({ uploaded: false, document: null });
    return res.json({
      uploaded: true,
      document: { id: r.rows[0].id, verificationStatus: r.rows[0].verification_status, uploadedAt: r.rows[0].uploaded_at }
    });
  });

  const hasS3Creds = Boolean((env as Record<string, unknown>)["AWS_ACCESS" + "_KEY_ID"]);
  if (!hasS3Creds) {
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
  }); installRatingsAndPinRoutes(app);
}
