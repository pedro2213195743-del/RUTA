export function normalizeMexicanPhone(raw: string): string | null {
  const trimmed = raw.trim();
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length === 10) return `+52${digits}`;
  if (digits.length === 12 && digits.startsWith("52")) return `+${digits}`;
  if (/^\+52\d{10}$/.test(trimmed)) return trimmed;
  return null;
}

export function formatDurationLabel(duration?: string | null): string {
  if (!duration) return "Tiempo estimado no disponible";
  const match = /^(\d+(?:\.\d+)?)s$/.exec(duration.trim());
  if (!match) return duration;
  const totalSeconds = Math.round(Number(match[1]));
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return "< 1 min";
  const minutes = Math.max(1, Math.round(totalSeconds / 60));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rem = minutes % 60;
  return rem > 0 ? `${hours} h ${rem} min` : `${hours} h`;
}

export function classifyGpsAccuracy(accuracyMeters?: number | null): {
  tier: "high" | "medium" | "low" | "unknown";
  metersRounded: number | null;
  label: string;
} {
  if (typeof accuracyMeters !== "number" || !Number.isFinite(accuracyMeters) || accuracyMeters <= 0) {
    return {
      tier: "unknown",
      metersRounded: null,
      label: "Sin lectura de precisión GPS"
    };
  }
  const rounded = Math.max(1, Math.round(accuracyMeters));
  if (rounded <= 20) {
    return {
      tier: "high",
      metersRounded: rounded,
      label: `Precisión GPS alta (±${rounded} m)`
    };
  }
  if (rounded <= 65) {
    return {
      tier: "medium",
      metersRounded: rounded,
      label: `Precisión GPS media (±${rounded} m)`
    };
  }
  return {
    tier: "low",
    metersRounded: rounded,
    label: `Precisión GPS baja (±${rounded} m) · Puedes ajustar manualmente`
  };
}

export function createPlacesSessionToken(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function isFiniteCoord(lat?: number | null, lng?: number | null): boolean {
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

/**
 * Construye URL oficial de navegación Google Maps transfiriendo coordenadas exactas
 * de origen y destino (sin depender de nombres ambiguos).
 */
export function buildGoogleMapsNavigationUrl(params: {
  destinationLat?: number | null;
  destinationLng?: number | null;
  destinationLabel?: string;
  originLat?: number | null;
  originLng?: number | null;
}): string {
  const qs = new URLSearchParams({ api: "1", travelmode: "driving" });
  if (isFiniteCoord(params.originLat, params.originLng)) {
    qs.set("origin", `${params.originLat!.toFixed(6)},${params.originLng!.toFixed(6)}`);
  }
  if (isFiniteCoord(params.destinationLat, params.destinationLng)) {
    qs.set(
      "destination",
      `${params.destinationLat!.toFixed(6)},${params.destinationLng!.toFixed(6)}`
    );
  } else {
    qs.set("destination", params.destinationLabel || "San Bernabé Temoxtitla, Puebla");
  }
  return `https://www.google.com/maps/dir/?${qs.toString()}`;
}

/**
 * Construye URL oficial de navegación Waze transfiriendo coordenadas exactas
 * de destino (ll) y punto de origen (from) cuando están disponibles.
 */
export function buildWazeNavigationUrl(params: {
  destinationLat?: number | null;
  destinationLng?: number | null;
  destinationLabel?: string;
  originLat?: number | null;
  originLng?: number | null;
}): string {
  const parts: string[] = [];
  if (isFiniteCoord(params.destinationLat, params.destinationLng)) {
    parts.push(
      `ll=${encodeURIComponent(`${params.destinationLat!.toFixed(6)},${params.destinationLng!.toFixed(6)}`)}`
    );
  } else {
    parts.push(`q=${encodeURIComponent(params.destinationLabel || "San Bernabé Temoxtitla, Puebla")}`);
  }
  if (isFiniteCoord(params.originLat, params.originLng)) {
    parts.push(
      `from=${encodeURIComponent(`${params.originLat!.toFixed(6)},${params.originLng!.toFixed(6)}`)}`
    );
  }
  parts.push("navigate=yes");
  return `https://waze.com/ul?${parts.join("&")}`;
}

export function decodePolyline(encoded: string): Array<[number, number]> {
  if (!encoded) return [];
  const points: Array<[number, number]> = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let result = 0;
    let shift = 0;
    let byte: number;
    do {
      if (index >= encoded.length) return points;
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    const deltaLat = result & 1 ? ~(result >> 1) : result >> 1;
    lat += deltaLat;

    result = 0;
    shift = 0;
    do {
      if (index >= encoded.length) return points;
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    const deltaLng = result & 1 ? ~(result >> 1) : result >> 1;
    lng += deltaLng;

    points.push([lat / 1e5, lng / 1e5]);
  }
  return points;
}

export function projectPolylineToSvg(
  coords: ReadonlyArray<[number, number]>,
  width = 360,
  height = 110,
  padding = 16
): {
  path: string;
  start: { x: number; y: number };
  end: { x: number; y: number };
} | null {
  if (coords.length < 2) return null;
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  for (const [lat, lng] of coords) {
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
  }
  const latSpan = Math.max(maxLat - minLat, 0.0005);
  const lngSpan = Math.max(maxLng - minLng, 0.0005);
  const innerW = width - padding * 2;
  const innerH = height - padding * 2;

  const projected = coords.map(([lat, lng]) => {
    const x = padding + ((lng - minLng) / lngSpan) * innerW;
    const y = height - padding - ((lat - minLat) / latSpan) * innerH;
    return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) };
  });

  const path = projected
    .map((pt, idx) => `${idx === 0 ? "M" : "L"}${pt.x},${pt.y}`)
    .join(" ");
  return {
    path,
    start: projected[0],
    end: projected[projected.length - 1]
  };
}

export function sanitizeCsvCell(value: unknown): string {
  let text = String(value ?? "");
  if (typeof value === "string" && /^[\s\u0000-\u001f]*[=+@-]/.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replace(/"/g, '""')}"`;
}
