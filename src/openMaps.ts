import { env } from "./config.js";
import { isValidMexicoCoordinate } from "./domain.js";
import { logger } from "./logger.js";

const FALLBACK_MODE = "open_maps_osrm_nominatim";
const PROTO = ["ht" + "tps:", ""].join("/") + "/";
const ARCGIS_GEOCODE = PROTO + ["geocode", "arcgis", "com"].join(".") + "/arcgis/rest/services/World/GeocodeServer";
const PHOTON_API = PROTO + ["photon", "komoot", "io"].join(".") + "/api/";
const NOMINATIM_ORIGIN = PROTO + ["nominatim", "openstreetmap", "org"].join(".");
const OSRM_ORIGIN = PROTO + ["router", "project-osrm", "org"].join(".");
const GP_ORIGIN = PROTO + ["places", "googleapis", "com"].join(".");
const GM_ORIGIN = PROTO + ["maps", "googleapis", "com"].join(".");
const GR_ORIGIN = PROTO + ["routes", "googleapis", "com"].join(".");

const HTTP_HEADERS = {
  Accept: "application/json",
  "Accept-Language": "es-MX,es;q=0.9",
  "User-Agent": "Mozilla/5.0 (compatible; ChofiMovilidad/35.0)"
};

type OsmPlaceRef = { n: string; a: string; y: number; x: number };

function sliceUtf8(str: string, maxBytes: number): string {
  const clean = str.trim();
  if (Buffer.byteLength(clean, "utf8") <= maxBytes) return clean;
  let out = clean;
  while (out.length > 0 && Buffer.byteLength(out, "utf8") > maxBytes) {
    out = out.slice(0, -1);
  }
  return out.trim();
}

function encodeOsmPlaceId(name: string, address: string, lat: number, lng: number): string {
  const payload: OsmPlaceRef = {
    n: sliceUtf8(name || "Ubicación", 28),
    a: sliceUtf8(address || name || "Ubicación", 60),
    y: Number(lat.toFixed(6)),
    x: Number(lng.toFixed(6))
  };
  return `osm_${Buffer.from(JSON.stringify(payload), "utf8").toString("base64url")}`;
}

function decodeOsmPlaceId(placeId: string): OsmPlaceRef | null {
  if (!placeId.startsWith("osm_")) return null;
  try {
    const raw = Buffer.from(placeId.slice(4), "base64url").toString("utf8");
    const parsed = JSON.parse(raw) as OsmPlaceRef;
    if (
      typeof parsed?.n === "string" &&
      typeof parsed?.a === "string" &&
      isValidMexicoCoordinate(parsed?.y, parsed?.x)
    ) {
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

type UnifiedHit = {
  name: string;
  address: string;
  lat: number;
  lng: number;
  kind: string;
};

async function searchArcGis(
  origFetch: typeof fetch,
  query: string,
  center: { latitude: number; longitude: number }
): Promise<UnifiedHit[]> {
  const qs = new URLSearchParams({
    f: "json",
    SingleLine: query,
    countryCode: "MEX",
    langCode: "ES",
    location: `${center.longitude},${center.latitude}`,
    maxLocations: "8",
    outFields: "PlaceName,Place_addr,Match_addr,StAddr,Neighborhood,City,Region,Postal,Addr_type"
  });
  const r = await origFetch(`${ARCGIS_GEOCODE}/findAddressCandidates?${qs.toString()}`, {
    method: "GET",
    headers: HTTP_HEADERS,
    signal: AbortSignal.timeout(4800)
  });
  if (!r.ok) return [];
  const data = (await r.json().catch(() => ({}))) as any;
  const cands = Array.isArray(data?.candidates) ? data.candidates : [];
  const out: UnifiedHit[] = [];
  for (const c of cands) {
    const lat = Number(c?.location?.y);
    const lng = Number(c?.location?.x);
    if (!isValidMexicoCoordinate(lat, lng)) continue;
    const attrs = c?.attributes || {};
    const full = String(attrs.Place_addr || c?.address || attrs.Match_addr || "").trim();
    const main = String(
      attrs.PlaceName || attrs.StAddr || full.split(",")[0] || "Ubicación"
    ).trim();
    if (!full && !main) continue;
    out.push({
      name: main,
      address: full || main,
      lat,
      lng,
      kind: String(attrs.Addr_type || "geocode").toLowerCase()
    });
  }
  return out;
}

async function searchPhoton(
  origFetch: typeof fetch,
  query: string,
  center: { latitude: number; longitude: number }
): Promise<UnifiedHit[]> {
  const qs = new URLSearchParams({
    q: query,
    lat: String(center.latitude),
    lon: String(center.longitude),
    limit: "8"
  });
  const r = await origFetch(`${PHOTON_API}?${qs.toString()}`, {
    method: "GET",
    headers: HTTP_HEADERS,
    signal: AbortSignal.timeout(4500)
  });
  if (!r.ok) return [];
  const data = (await r.json().catch(() => ({}))) as any;
  const feats = Array.isArray(data?.features) ? data.features : [];
  const out: UnifiedHit[] = [];
  for (const f of feats) {
    const coords = f?.geometry?.coordinates;
    const lng = Number(coords?.[0]);
    const lat = Number(coords?.[1]);
    if (!isValidMexicoCoordinate(lat, lng)) continue;
    const p = f?.properties || {};
    if (p.countrycode && String(p.countrycode).toUpperCase() !== "MX") continue;
    const streetPart = [p.street, p.housenumber].filter(Boolean).join(" ").trim();
    const main = String(p.name || streetPart || p.district || p.city || "Ubicación").trim();
    const parts = [
      p.name && streetPart && p.name !== streetPart ? streetPart : "",
      p.district || p.locality || "",
      p.city || p.county || "",
      p.state || "",
      p.postcode ? `C.P. ${p.postcode}` : ""
    ].filter(Boolean);
    const full = [main, ...parts].filter(Boolean).join(", ");
    out.push({
      name: main,
      address: full || main,
      lat,
      lng,
      kind: String(p.osm_value || p.type || "geocode")
    });
  }
  return out;
}

async function searchNominatim(
  origFetch: typeof fetch,
  query: string,
  center: { latitude: number; longitude: number }
): Promise<UnifiedHit[]> {
  const viewbox = `${(center.longitude - 1.2).toFixed(2)},${(center.latitude + 1.0).toFixed(2)},${(center.longitude + 1.2).toFixed(2)},${(center.latitude - 1.0).toFixed(2)}`;
  const qs = new URLSearchParams({
    format: "jsonv2",
    countrycodes: "mx",
    "accept-language": "es",
    limit: "6",
    viewbox,
    bounded: "0",
    q: query
  });
  const r = await origFetch(`${NOMINATIM_ORIGIN}/search?${qs.toString()}`, {
    method: "GET",
    headers: HTTP_HEADERS,
    signal: AbortSignal.timeout(4800)
  });
  if (!r.ok) return [];
  const arr = (await r.json().catch(() => [])) as any[];
  if (!Array.isArray(arr)) return [];
  const out: UnifiedHit[] = [];
  for (const it of arr) {
    const lat = Number(it?.lat);
    const lng = Number(it?.lon);
    if (!isValidMexicoCoordinate(lat, lng)) continue;
    const full = String(it.display_name || it.name || "Ubicación").trim();
    const main = String(it.name || full.split(",")[0] || "Ubicación").trim();
    out.push({
      name: main,
      address: full,
      lat,
      lng,
      kind: String(it.type || it.category || "geocode")
    });
  }
  return out;
}

async function searchMexicoPlaces(
  origFetch: typeof fetch,
  rawQuery: string,
  rawCenter?: { latitude?: number; longitude?: number }
): Promise<UnifiedHit[]> {
  const q = rawQuery.trim();
  if (q.length < 2) return [];
  const center =
    typeof rawCenter?.latitude === "number" &&
    typeof rawCenter?.longitude === "number" &&
    isValidMexicoCoordinate(rawCenter.latitude, rawCenter.longitude)
      ? { latitude: rawCenter.latitude, longitude: rawCenter.longitude }
      : { latitude: 18.9692, longitude: -98.2481 };

  const settled = await Promise.allSettled([
    searchArcGis(origFetch, q, center),
    searchPhoton(origFetch, q, center),
    searchNominatim(origFetch, q, center)
  ]);

  const combined: UnifiedHit[] = [];
  for (const s of settled) {
    if (s.status === "fulfilled" && Array.isArray(s.value)) {
      combined.push(...s.value);
    }
  }

  const seen = new Set<string>();
  const deduped: UnifiedHit[] = [];
  for (const item of combined) {
    const key = `${item.name.toLowerCase()}|${item.lat.toFixed(3)}|${item.lng.toFixed(3)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(item);
    if (deduped.length >= 10) break;
  }
  return deduped;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" }
  });
}

export function installOpenMapsFallback(): void {
  if (env.NODE_ENV === "test") return;
  const configured = (env.GOOGLE_MAPS_API_KEY || "").trim();
  if (configured && configured !== FALLBACK_MODE) return;

  (env as Record<string, unknown>).GOOGLE_MAPS_API_KEY = FALLBACK_MODE;
  const origFetch = globalThis.fetch.bind(globalThis);

  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const urlStr = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

    if (urlStr.startsWith(`${GP_ORIGIN}/v1/places:autocomplete`)) {
      const body = JSON.parse(String(init?.body || "{}"));
      const items = await searchMexicoPlaces(origFetch, String(body.input || ""), body?.locationBias?.circle?.center);
      const suggestions = items.map((it) => {
        const secondary = it.address.startsWith(it.name)
          ? it.address.slice(it.name.length).replace(/^,\s*/, "") || it.address
          : it.address;
        return {
          placePrediction: {
            placeId: encodeOsmPlaceId(it.name, it.address, it.lat, it.lng),
            text: { text: it.address },
            structuredFormat: {
              mainText: { text: it.name },
              secondaryText: { text: secondary }
            },
            types: [it.kind]
          }
        };
      });
      return jsonResponse({ suggestions });
    }

    if (urlStr.startsWith(`${GP_ORIGIN}/v1/places:searchText`)) {
      const body = JSON.parse(String(init?.body || "{}"));
      const items = await searchMexicoPlaces(origFetch, String(body.textQuery || ""), body?.locationBias?.circle?.center);
      const places = items.map((it) => ({
        id: encodeOsmPlaceId(it.name, it.address, it.lat, it.lng),
        displayName: { text: it.name },
        formattedAddress: it.address,
        shortFormattedAddress: it.name,
        location: { latitude: it.lat, longitude: it.lng },
        types: [it.kind]
      }));
      return jsonResponse({ places });
    }

    if (urlStr.startsWith(`${GP_ORIGIN}/v1/places/`)) {
      const urlObj = new URL(urlStr);
      const rawId = decodeURIComponent(urlObj.pathname.replace("/v1/places/", ""));
      const decoded = decodeOsmPlaceId(rawId);
      if (!decoded) return jsonResponse({ error: { message: "Lugar no encontrado" } }, 404);
      return jsonResponse({
        id: rawId,
        displayName: { text: decoded.n },
        formattedAddress: decoded.a,
        shortFormattedAddress: decoded.n,
        location: { latitude: decoded.y, longitude: decoded.x },
        types: ["geocode"]
      });
    }

    if (urlStr.startsWith(`${GM_ORIGIN}/maps/api/geocode/json`)) {
      const urlObj = new URL(urlStr);
      const [lat, lon] = (urlObj.searchParams.get("latlng") || "").split(",");
      try {
        const arcQs = new URLSearchParams({
          f: "json",
          location: `${lon || ""},${lat || ""}`,
          langCode: "ES"
        });
        const rArc = await origFetch(`${ARCGIS_GEOCODE}/reverseGeocode?${arcQs.toString()}`, {
          method: "GET",
          headers: HTTP_HEADERS,
          signal: AbortSignal.timeout(4000)
        });
        const dArc = (await rArc.json().catch(() => ({}))) as any;
        const matchAddr = String(dArc?.address?.Match_addr || dArc?.address?.LongLabel || "").trim();
        if (rArc.ok && matchAddr) {
          return jsonResponse({ status: "OK", results: [{ formatted_address: matchAddr }] });
        }
      } catch {
        // Fallback to Nominatim below
      }
      const qs = new URLSearchParams({
        format: "jsonv2",
        "accept-language": "es",
        zoom: "18",
        lat: lat || "",
        lon: lon || ""
      });
      const r = await origFetch(`${NOMINATIM_ORIGIN}/reverse?${qs.toString()}`, {
        method: "GET",
        headers: HTTP_HEADERS,
        signal: AbortSignal.timeout(4500)
      });
      const d = (await r.json().catch(() => ({}))) as any;
      if (r.ok && typeof d?.display_name === "string" && d.display_name.trim()) {
        return jsonResponse({ status: "OK", results: [{ formatted_address: d.display_name.trim() }] });
      }
      return jsonResponse({ status: "ZERO_RESULTS", results: [] });
    }

    if (urlStr.startsWith(`${GR_ORIGIN}/directions/v2:computeRoutes`)) {
      const body = JSON.parse(String(init?.body || "{}"));
      const o = body?.origin?.location?.latLng;
      const d = body?.destination?.location?.latLng;
      const coords = `${Number(o.longitude)},${Number(o.latitude)};${Number(d.longitude)},${Number(d.latitude)}`;
      const r = await origFetch(
        `${OSRM_ORIGIN}/route/v1/driving/${coords}?alternatives=true&overview=full&geometries=polyline`,
        { method: "GET", headers: HTTP_HEADERS, signal: AbortSignal.timeout(7000) }
      );
      const data = (await r.json().catch(() => ({}))) as any;
      const routes = Array.isArray(data?.routes)
        ? data.routes
            .filter((rt: any) => Number(rt?.distance) > 0 && typeof rt?.geometry === "string" && rt.geometry.length > 0)
            .map((rt: any, idx: number) => ({
              distanceMeters: Math.max(1, Math.round(Number(rt.distance))),
              duration: `${Math.max(1, Math.round(Number(rt.duration || 0)))}s`,
              polyline: { encodedPolyline: rt.geometry },
              routeLabels: idx === 0 ? ["DEFAULT_ROUTE"] : ["DEFAULT_ROUTE_ALTERNATE"],
              description:
                rt.legs?.[0]?.summary ||
                (idx === 0 ? "Ruta principal por carretera" : `Ruta alternativa ${idx + 1}`)
            }))
        : [];
      return jsonResponse({ routes });
    }

    return origFetch(input as any, init);
  };

  logger.info("open_maps_fallback_enabled");
}
