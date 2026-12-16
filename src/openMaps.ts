import { env } from "./config.js";
import { isValidMexicoCoordinate } from "./domain.js";
import { logger } from "./logger.js";

const FALLBACK_MODE = "open_maps_osrm_nominatim";
const NOMINATIM_ORIGIN = "https://nominatim.openstreetmap.org";
const OSRM_ORIGIN = "https://router.project-osrm.org";
const OSM_HEADERS = {
  Accept: "application/json",
  "Accept-Language": "es-MX,es;q=0.9",
  "User-Agent": "ChofiMovilidad/35.0.0"
};

type OsmPlaceRef = { n: string; a: string; y: number; x: number };

function encodeOsmPlaceId(name: string, address: string, lat: number, lng: number): string {
  const payload: OsmPlaceRef = {
    n: (name || "Ubicación").trim().slice(0, 30),
    a: (address || name || "Ubicación").trim().slice(0, 68),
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

async function nominatimSearch(
  origFetch: typeof fetch,
  query: string,
  center?: { latitude?: number; longitude?: number }
): Promise<any[]> {
  const hasCenter =
    typeof center?.latitude === "number" &&
    typeof center?.longitude === "number" &&
    isValidMexicoCoordinate(center.latitude, center.longitude);
  const viewbox = hasCenter
    ? `${(center!.longitude! - 1.2).toFixed(2)},${(center!.latitude! + 1.0).toFixed(2)},${(center!.longitude! + 1.2).toFixed(2)},${(center!.latitude! - 1.0).toFixed(2)}`
    : "-118.40,32.72,-86.70,14.53";

  const run = async (q: string) => {
    const qs = new URLSearchParams({
      format: "jsonv2",
      countrycodes: "mx",
      "accept-language": "es",
      limit: "6",
      viewbox,
      bounded: "0",
      q
    });
    const r = await origFetch(`${NOMINATIM_ORIGIN}/search?${qs.toString()}`, {
      method: "GET",
      headers: OSM_HEADERS,
      signal: AbortSignal.timeout(6500)
    });
    if (!r.ok) return [];
    const arr = await r.json().catch(() => []);
    return Array.isArray(arr) ? arr : [];
  };

  let items = await run(query);
  if (!items.length && query.includes(",")) {
    const parts = query.split(",").map((s) => s.trim()).filter(Boolean);
    if (parts.length >= 2) {
      items = await run(`${parts[0]}, ${parts[parts.length - 1]}`);
    }
    if (!items.length && parts[0] && parts[0].length >= 3) {
      items = await run(`${parts[0]}, México`);
    }
  }
  return items.filter((it) => isValidMexicoCoordinate(Number(it?.lat), Number(it?.lon)));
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

    if (urlStr.startsWith("https://places.googleapis.com/v1/places:autocomplete")) {
      const body = JSON.parse(String(init?.body || "{}"));
      const items = await nominatimSearch(origFetch, String(body.input || ""), body?.locationBias?.circle?.center);
      const suggestions = items.map((it) => {
        const lat = Number(it.lat);
        const lng = Number(it.lon);
        const full = String(it.display_name || it.name || "Ubicación");
        const main = String(it.name || full.split(",")[0] || "Ubicación").trim();
        const secondary = full.startsWith(main) ? full.slice(main.length).replace(/^,\s*/, "") : full;
        return {
          placePrediction: {
            placeId: encodeOsmPlaceId(main, full, lat, lng),
            text: { text: full },
            structuredFormat: {
              mainText: { text: main },
              secondaryText: { text: secondary }
            },
            types: [String(it.type || it.category || "geocode")]
          }
        };
      });
      return jsonResponse({ suggestions });
    }

    if (urlStr.startsWith("https://places.googleapis.com/v1/places:searchText")) {
      const body = JSON.parse(String(init?.body || "{}"));
      const items = await nominatimSearch(origFetch, String(body.textQuery || ""), body?.locationBias?.circle?.center);
      const places = items.map((it) => {
        const lat = Number(it.lat);
        const lng = Number(it.lon);
        const full = String(it.display_name || it.name || "Ubicación");
        const main = String(it.name || full.split(",")[0] || "Ubicación").trim();
        return {
          id: encodeOsmPlaceId(main, full, lat, lng),
          displayName: { text: main },
          formattedAddress: full,
          shortFormattedAddress: main,
          location: { latitude: lat, longitude: lng },
          types: [String(it.type || it.category || "geocode")]
        };
      });
      return jsonResponse({ places });
    }

    if (urlStr.startsWith("https://places.googleapis.com/v1/places/")) {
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

    if (urlStr.startsWith("https://maps.googleapis.com/maps/api/geocode/json")) {
      const urlObj = new URL(urlStr);
      const [lat, lon] = (urlObj.searchParams.get("latlng") || "").split(",");
      const qs = new URLSearchParams({
        format: "jsonv2",
        "accept-language": "es",
        zoom: "18",
        lat: lat || "",
        lon: lon || ""
      });
      const r = await origFetch(`${NOMINATIM_ORIGIN}/reverse?${qs.toString()}`, {
        method: "GET",
        headers: OSM_HEADERS,
        signal: AbortSignal.timeout(5500)
      });
      const d = (await r.json().catch(() => ({}))) as any;
      if (r.ok && typeof d?.display_name === "string" && d.display_name.trim()) {
        return jsonResponse({ status: "OK", results: [{ formatted_address: d.display_name.trim() }] });
      }
      return jsonResponse({ status: "ZERO_RESULTS", results: [] });
    }

    if (urlStr.startsWith("https://routes.googleapis.com/directions/v2:computeRoutes")) {
      const body = JSON.parse(String(init?.body || "{}"));
      const o = body?.origin?.location?.latLng;
      const d = body?.destination?.location?.latLng;
      const coords = `${Number(o.longitude)},${Number(o.latitude)};${Number(d.longitude)},${Number(d.latitude)}`;
      const r = await origFetch(
        `${OSRM_ORIGIN}/route/v1/driving/${coords}?alternatives=true&overview=full&geometries=polyline`,
        { method: "GET", headers: OSM_HEADERS, signal: AbortSignal.timeout(7000) }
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
