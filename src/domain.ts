export const APP_VERSION = "35.0.0";

// Reglas comerciales obligatorias e inmutables de RUTA (Fase 5)
export const MAX_REGISTERED_DRIVERS = 10000;
export const MAX_PASSENGERS_PER_VEHICLE = 5;
export const TARIFF_MXN_PER_KM = 15;

export const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Punto inicial de operación: San Bernabé Temoxtitla, Ocoyucan, Puebla
export const SAN_BERNABE_TEMOXTITLA_CENTER = {
  latitude: 18.9692,
  longitude: -98.2481
};

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_REGEX.test(value);
}

/**
 * Verifica que las coordenadas sean finitas y se ubiquen dentro del territorio nacional mexicano.
 * Bloquea coordenadas nulas (0,0), NaN o fuera de rango antes de cotizar rutas.
 */
export function isValidMexicoCoordinate(latitude: number, longitude: number): boolean {
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= 14.0 &&
    latitude <= 33.5 &&
    longitude >= -118.6 &&
    longitude <= -86.0
  );
}

/**
 * Distancia esférica aproximada en metros usada EXCLUSIVAMENTE para validar separación mínima
 * entre origen y destino (>= 25 m). Jamás se usa para calcular tarifas de viajes.
 */
export function separationMetersBetweenPoints(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const earthRadiusMeters = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * sinLng * sinLng;
  return Math.round(2 * earthRadiusMeters * Math.asin(Math.min(1, Math.sqrt(h))));
}

/**
 * Tarifa oficial única RUTA: $15.00 MXN por kilómetro dentro y fuera del municipio,
 * calculada sobre metros reales por carretera sin redondear kilómetros hacia arriba.
 * Se calcula en milésimas enteras (metros * 15) para coincidir exactamente con ROUND(metros * 0.015, 2) en PostgreSQL.
 */
export function priceForMeters(meters: number): number {
  if (!Number.isInteger(meters) || meters <= 0) {
    throw new RangeError("La distancia en metros debe ser un entero positivo");
  }
  const thousandths = meters * TARIFF_MXN_PER_KM;
  const centsHalfUp = Math.floor((thousandths + 5) / 10);
  return centsHalfUp / 100;
}

/**
 * Normaliza un teléfono celular mexicano a formato E.164 (+52XXXXXXXXXX).
 * Acepta entradas con espacios, guiones o paréntesis, con o sin prefijo +52 / 52.
 */
export function normalizeMexicanPhone(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  const hasPlus = trimmed.startsWith("+");
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length === 10) {
    return `+52${digits}`;
  }
  if (digits.length === 12 && digits.startsWith("52")) {
    return `+${digits}`;
  }
  if (hasPlus && /^\+52\d{10}$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

/**
 * Verifica la firma binaria real (magic bytes) de imágenes permitidas para INE.
 */
export function detectImageType(buf: Buffer): "image/jpeg" | "image/png" | "image/heic" | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "image/jpeg";
  }
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    return "image/png";
  }
  if (
    buf.length >= 12 &&
    buf.toString("ascii", 4, 12).startsWith("ftyp") &&
    /^(heic|heix|hevc|hevx|mif1|msf1)$/.test(buf.toString("ascii", 8, 12))
  ) {
    return "image/heic";
  }
  return null;
}

export function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (char) => {
    switch (char) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      case "'":
        return "&#39;";
      default:
        return char;
    }
  });
}

/**
 * Determina el estado documental de la solicitud considerando todos los lados cargados.
 * Si algún documento sigue marcado como correction_required, la solicitud conserva correction_required.
 */
export function computeApplicationDocStatus(
  verificationStatuses: ReadonlyArray<string>
): "correction_required" | "under_review" {
  return verificationStatuses.some((status) => status === "correction_required")
    ? "correction_required"
    : "under_review";
}
