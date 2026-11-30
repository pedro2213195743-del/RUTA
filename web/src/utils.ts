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
