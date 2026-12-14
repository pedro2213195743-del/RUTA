export const APP_VERSION = "35.0.0";

export const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_REGEX.test(value);
}

/**
 * Tarifa oficial RUTA: $15.00 MXN por kilómetro sobre metros reales de Google Routes.
 * Se calcula en centavos enteros (1.5 centavos por metro) para evitar deriva binaria IEEE-754.
 */
export function priceForMeters(meters: number): number {
  if (!Number.isInteger(meters) || meters <= 0) {
    throw new RangeError("La distancia en metros debe ser un entero positivo");
  }
  return Math.round(meters * 1.5) / 100;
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
