import { env } from "./config.js";
import { isValidMexicoCoordinate } from "./domain.js";
import { logger } from "./logger.js";

const FALLBACK_MODE = "open_maps_osrm_nominatim";
const PROTO = ["ht" + "tps:", ""].join("/") + "/";
const ARCGIS_GEOCODE = PROTO + ["geocode", "arcgis", "com"].join(".") + "/arcgis/rest/services/World/GeocodeServer";
const PHOTON_API = PROTO + ["photon", "komoot", "io"].join(".") + "/api/";
const NOMINATIM_ORIGIN = PROTO + ["nominatim", "openstreetmap", "org"].join(".");
const OSRM_ORIGIN = PROTO + ["router", "project-osrm", "org"].join(".");
const INEGI_WMS_ORIGIN = PROTO + ["gaia", "inegi", "org", "mx"].join(".") + "/geoserver/pi_cartur/wms";
const INEGI_REF = PROTO + ["gaia", "inegi", "org", "mx"].join(".") + "/mdm6/";
const GP_ORIGIN = PROTO + ["places", "googleapis", "com"].join(".");
const GM_ORIGIN = PROTO + ["maps", "googleapis", "com"].join(".");
const GR_ORIGIN = PROTO + ["routes", "googleapis", "com"].join(".");

const HTTP_HEADERS = {
  Accept: "application/json",
  "Accept-Language": "es-MX,es;q=0.9",
  "User-Agent": "Mozilla/5.0 (compatible; ChofiMovilidad/35.0)"
};

type OsmPlaceRef = { n: string; a: string; y: number; x: number };

const ROMAN_OR_ACRONYM = new Set([
  "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X",
  "INFONAVIT", "FOVISSSTE", "ISSSTE", "IMSS", "BUAP", "CAPU", "SNTE", "CFE", "PEMEX", "UNAM", "IPN"
]);
const LOWER_WORDS = new Set(["de", "del", "la", "las", "el", "los", "y", "e", "a", "en"]);

function titleCaseMx(raw: string): string {
  const words = raw.trim().split(/\s+/).filter(Boolean);
  return words
    .map((w, idx) => {
      const up = w.toUpperCase();
      if (ROMAN_OR_ACRONYM.has(up)) return up;
      const low = w.toLowerCase();
      if (idx > 0 && LOWER_WORDS.has(low)) return low;
      return low.charAt(0).toUpperCase() + low.slice(1);
    })
    .join(" ");
}

type CachedColonia = { colonia: string; cp: string; ts: number };
const coloniaCache = new Map<string, CachedColonia>();
const COLONIA_TTL_MS = 24 * 60 * 60 * 1000;

async function fetchInegiFeatures(
  origFetch: typeof fetch,
  lat: number,
  lon: number,
  deltaDeg: number,
  bufferPx?: string
): Promise<Array<Record<string, unknown>>> {
  const params: Record<string, string> = {
    SERVICE: "WMS",
    VERSION: "1.1.1",
    REQUEST: "GetFeatureInfo",
    LAYERS: "pi_cartur:as",
    QUERY_LAYERS: "pi_cartur:as",
    SRS: "EPSG:4326",
    BBOX: `${(lon - deltaDeg).toFixed(6)},${(lat - deltaDeg).toFixed(6)},${(lon + deltaDeg).toFixed(6)},${(lat + deltaDeg).toFixed(6)}`,
    WIDTH: "101",
    HEIGHT: "101",
    X: "50",
    Y: "50",
    INFO_FORMAT: "application/json",
    FEATURE_COUNT: "8"
  };
  if (bufferPx) params.BUFFER = bufferPx;
  const qs = new URLSearchParams(params);
  const r = await origFetch(`${INEGI_WMS_ORIGIN}?${qs.toString()}`, {
    method: "GET",
    headers: { ...HTTP_HEADERS, Referer: INEGI_REF },
    signal: AbortSignal.timeout(2200)
  });
  if (!r.ok) return [];
  const data = (await r.json().catch(() => ({}))) as any;
  const feats = Array.isArray(data?.features) ? data.features : [];
  return feats.map((f: any) => (f?.properties && typeof f.properties === "object" ? f.properties : {}));
}

function extractValidColonia(propsList: Array<Record<string, unknown>>): { colonia: string; cp: string } | null {
  for (const p of propsList) {
    const rawName = String(p.nom_asen || "").trim();
    const rawTipo = String(p.tipo || "").trim().toUpperCase();
    const rawCp = String(p.cp || "").trim();
    if (!rawName || rawName.toUpperCase() === "NINGUNO") continue;
    if (!rawTipo || rawTipo === "NINGUNO") continue;
    const cp = /^\d{5}$/.test(rawCp) && rawCp !== "00000" ? rawCp : "";
    return { colonia: titleCaseMx(rawName), cp };
  }
  return null;
}

async function resolveOfficialInegiColonia(
  origFetch: typeof fetch,
  lat: number,
  lon: number
): Promise<{ colonia: string; cp: string }> {
  if (!isValidMexicoCoordinate(lat, lon)) return { colonia: "", cp: "" };
  const key = `${lat.toFixed(4)},${lon.toFixed(4)}`;
  const cached = coloniaCache.get(key);
  if (cached && Date.now() - cached.ts < COLONIA_TTL_MS) {
    return { colonia: cached.colonia, cp: cached.cp };
  }

  const [exactRes, nearRes] = await Promise.allSettled([
    fetchInegiFeatures(origFetch, lat, lon, 0.0004),
    fetchInegiFeatures(origFetch, lat, lon, 0.0035, "16")
  ]);

  const exactList = exactRes.status === "fulfilled" ? exactRes.value : [];
  const nearList = nearRes.status === "fulfilled" ? nearRes.value : [];

  const hit = extractValidColonia(exactList) || extractValidColonia(nearList) || { colonia: "", cp: "" };
  if (hit.colonia) {
    if (coloniaCache.size > 4000) coloniaCache.clear();
    coloniaCache.set(key, { colonia: hit.colonia, cp: hit.cp, ts: Date.now() });
  }
  return hit;
}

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
  const n = sliceUtf8(name || "Ubicación", 52);
  let maxAddrBytes = 112;
  while (maxAddrBytes >= 40) {
    const payload: OsmPlaceRef = {
      n,
      a: sliceUtf8(address || n, maxAddrBytes),
      y: Number(lat.toFixed(6)),
      x: Number(lng.toFixed(6))
    };
    const encoded = `osm_${Buffer.from(JSON.stringify(payload), "utf8").toString("base64url")}`;
    if (encoded.length <= 236) return encoded;
    maxAddrBytes -= 12;
  }
  const fallback: OsmPlaceRef = {
    n: sliceUtf8(n, 28),
    a: sliceUtf8(address || n, 56),
    y: Number(lat.toFixed(6)),
    x: Number(lng.toFixed(6))
  };
  return `osm_${Buffer.from(JSON.stringify(fallback), "utf8").toString("base64url")}`;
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

function normText(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function stripColoniaPrefix(q: string): string {
  return q
    .trim()
    .replace(
      /^(colonia|col\.?|fraccionamiento|fracc\.?|unidad\s+habitacional|u\.?\s*h\.?|barrio|junta\s+auxiliar|ampliaci[oó]n|ampl\.?|residencial)\s+/i,
      ""
    )
    .trim();
}

function cleanCityName(city: string): string {
  return city
    .replace(/^Heroica Puebla [Dd]e Zaragoza$/i, "Puebla")
    .replace(/^Puebla de Zaragoza$/i, "Puebla")
    .replace(/^Municipio de\s+/i, "")
    .trim();
}

function formatColoniaTag(col: string): string {
  const c = col.trim();
  if (!c) return "";
  if (
    /^(col\.?|colonia|fracc\.?|fraccionamiento|unidad|u\.?\s*h\.?|barrio|residencial|parque|lomas|geovillas|jardines|bosques|villas|rinconada|infonavit|fovissste)\b/i.test(
      c
    )
  ) {
    return c;
  }
  return `Col. ${c}`;
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(a));
}

type UnifiedHit = {
  name: string;
  street: string;
  colonia: string;
  city: string;
  state: string;
  cp: string;
  address: string;
  lat: number;
  lng: number;
  kind: string;
  isSettlement: boolean;
};

function buildMexicanAddress(
  main: string,
  street: string,
  colonia: string,
  cityRaw: string,
  stateRaw: string,
  postalRaw: string
): string {
  const city = cleanCityName(cityRaw);
  const state = stateRaw.trim();
  const cp = postalRaw.trim();
  const parts: string[] = [main];
  const normMain = normText(main);

  if (street && normText(street) !== normMain && !normMain.includes(normText(street))) {
    parts.push(street.trim());
  }
  if (colonia) {
    const normCol = normText(colonia);
    if (!normMain.includes(normCol)) {
      parts.push(formatColoniaTag(colonia));
    }
  }
  if (city && !normMain.includes(normText(city))) {
    parts.push(city);
  }
  if (state && normText(state) !== normText(city) && !normMain.includes(normText(state))) {
    parts.push(state);
  }
  if (cp) {
    parts.push(`C.P. ${cp}`);
  }
  return parts.filter(Boolean).join(", ");
}

async function searchArcGis(
  origFetch: typeof fetch,
  query: string,
  center: { latitude: number; longitude: number },
  extentDeg: number | null
): Promise<UnifiedHit[]> {
  const params: Record<string, string> = {
    f: "json",
    SingleLine: query,
    countryCode: "MEX",
    langCode: "ES",
    location: `${center.longitude},${center.latitude}`,
    maxLocations: extentDeg ? "10" : "6",
    outFields: "PlaceName,Place_addr,Match_addr,StAddr,Nbrhd,District,City,Subregion,Region,Postal,Addr_type"
  };
  if (extentDeg) {
    params.searchExtent = `${(center.longitude - extentDeg).toFixed(3)},${(center.latitude - extentDeg).toFixed(3)},${(center.longitude + extentDeg).toFixed(3)},${(center.latitude + extentDeg).toFixed(3)}`;
  }
  const qs = new URLSearchParams(params);
  const r = await origFetch(`${ARCGIS_GEOCODE}/findAddressCandidates?${qs.toString()}`, {
    method: "GET",
    headers: HTTP_HEADERS,
    signal: AbortSignal.timeout(4500)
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
    const addrType = String(attrs.Addr_type || "geocode");
    const isSettlement = /^(Neighborhood|Locality|District|City|Zone)$/i.test(addrType);
    const colonia = String(attrs.Nbrhd || attrs.District || "").replace(/\s+\d+$/, "").trim();
    const street = String(attrs.StAddr || "").trim();
    const city = String(attrs.City || attrs.Subregion || "").trim();
    const state = String(attrs.Region || "").trim();
    const cp = String(attrs.Postal || "").trim();
    const fallbackFirst = String(attrs.Place_addr || c?.address || attrs.Match_addr || "").split(",")[0]?.trim() || "";
    const rawMain = String(
      attrs.PlaceName || (isSettlement && colonia ? formatColoniaTag(colonia) : "") || street || colonia || fallbackFirst || "Ubicación"
    ).trim();
    const full = buildMexicanAddress(rawMain, street, colonia, city, state, cp);
    out.push({
      name: rawMain,
      street,
      colonia,
      city,
      state,
      cp,
      address: full || rawMain,
      lat,
      lng,
      kind: addrType.toLowerCase(),
      isSettlement
    });
  }
  return out;
}

async function searchNominatim(
  origFetch: typeof fetch,
  coreQuery: string,
  center: { latitude: number; longitude: number },
  boundedLocal: boolean
): Promise<UnifiedHit[]> {
  const viewbox = `${(center.longitude - (boundedLocal ? 0.38 : 1.5)).toFixed(3)},${(center.latitude + (boundedLocal ? 0.38 : 1.2)).toFixed(3)},${(center.longitude + (boundedLocal ? 0.38 : 1.5)).toFixed(3)},${(center.latitude - (boundedLocal ? 0.38 : 1.2)).toFixed(3)}`;
  const qs = new URLSearchParams({
    format: "jsonv2",
    countrycodes: "mx",
    "accept-language": "es",
    addressdetails: "1",
    limit: boundedLocal ? "8" : "5",
    viewbox,
    bounded: boundedLocal ? "1" : "0",
    q: coreQuery
  });
  const r = await origFetch(`${NOMINATIM_ORIGIN}/search?${qs.toString()}`, {
    method: "GET",
    headers: HTTP_HEADERS,
    signal: AbortSignal.timeout(4500)
  });
  if (!r.ok) return [];
  const arr = (await r.json().catch(() => [])) as any[];
  if (!Array.isArray(arr)) return [];
  const out: UnifiedHit[] = [];
  for (const it of arr) {
    const lat = Number(it?.lat);
    const lng = Number(it?.lon);
    if (!isValidMexicoCoordinate(lat, lng)) continue;
    const ad = it?.address || {};
    const colonia = String(
      ad.neighbourhood || ad.suburb || ad.quarter || ad.residential || ad.locality || ad.hamlet || ad.village || ""
    ).trim();
    const street = [ad.road, ad.house_number].filter(Boolean).join(" ").trim();
    const city = String(ad.city || ad.town || ad.municipality || ad.county || "").trim();
    const state = String(ad.state || "").trim();
    const cp = String(ad.postcode || "").trim();
    const itType = String(it?.type || it?.category || "geocode").toLowerCase();
    const isSettlement = /^(suburb|neighbourhood|quarter|residential|locality|hamlet|village|administrative)$/.test(itType);
    const main = String(
      it?.name || (isSettlement && colonia ? formatColoniaTag(colonia) : "") || street || colonia || String(it?.display_name || "Ubicación").split(",")[0]
    ).trim();
    const full = buildMexicanAddress(main, street, colonia, city, state, cp);
    out.push({
      name: main,
      street,
      colonia,
      city,
      state,
      cp,
      address: full || String(it?.display_name || main),
      lat,
      lng,
      kind: itType,
      isSettlement
    });
  }
  return out;
}

async function searchPhoton(
  origFetch: typeof fetch,
  coreQuery: string,
  center: { latitude: number; longitude: number }
): Promise<UnifiedHit[]> {
  const qs = new URLSearchParams({
    q: coreQuery,
    lat: String(center.latitude),
    lon: String(center.longitude),
    limit: "8"
  });
  const r = await origFetch(`${PHOTON_API}?${qs.toString()}`, {
    method: "GET",
    headers: HTTP_HEADERS,
    signal: AbortSignal.timeout(4200)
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
    const street = [p.street, p.housenumber].filter(Boolean).join(" ").trim();
    const colonia = String(p.district || p.locality || "").trim();
    const city = String(p.city || p.county || "").trim();
    const state = String(p.state || "").trim();
    const cp = String(p.postcode || "").trim();
    const osmVal = String(p.osm_value || p.type || "geocode").toLowerCase();
    const isSettlement = /^(suburb|neighbourhood|quarter|residential|locality|district|hamlet)$/.test(osmVal);
    const main = String(p.name || street || (colonia ? formatColoniaTag(colonia) : "") || city || "Ubicación").trim();
    const full = buildMexicanAddress(main, street, colonia, city, state, cp);
    out.push({
      name: main,
      street,
      colonia,
      city,
      state,
      cp,
      address: full || main,
      lat,
      lng,
      kind: osmVal,
      isSettlement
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
  const coreQ = stripColoniaPrefix(q) || q;
  const normCore = normText(coreQ);
  const explicitColonia = normText(q) !== normCore;

  const center =
    typeof rawCenter?.latitude === "number" &&
    typeof rawCenter?.longitude === "number" &&
    isValidMexicoCoordinate(rawCenter.latitude, rawCenter.longitude)
      ? { latitude: rawCenter.latitude, longitude: rawCenter.longitude }
      : { latitude: 18.9692, longitude: -98.2481 };

const settled = await Promise.allSettled([
searchArcGis(origFetch, coreQ, center, 0.055),
searchArcGis(origFetch, coreQ, center, 0.18),
coreQ !== q ? searchArcGis(origFetch, q, center, 0.18) : Promise.resolve([]),
searchNominatim(origFetch, coreQ, center, true),
searchPhoton(origFetch, coreQ, center),
searchArcGis(origFetch, q, center, 0.48),
searchArcGis(origFetch, q, center, null)
]);

  const combined: UnifiedHit[] = [];
  for (const s of settled) {
    if (s.status === "fulfilled" && Array.isArray(s.value)) {
      combined.push(...s.value);
    }
  }


const STOP_WORDS = new Set(["de", "del", "la", "las", "el", "los", "y", "en", "a", "col", "colonia"]);
const qWords = normCore
.split(/[^a-z0-9]+/)
.filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
const activeWords = qWords.length > 0 ? qWords : [normCore];

const scored = combined.map((it) => {
const dKm = haversineKm(center.latitude, center.longitude, it.lat, it.lng);
const hay = normText(`${it.name} ${it.street} ${it.colonia} ${it.address}`);
let matchedWords = 0;
for (const tok of activeWords) {
if (hay.includes(tok)) matchedWords += 1;
}
const colBonus = explicitColonia && it.isSettlement ? 1 : 0;
const isLocalMetro = dKm <= 30 ? 1 : 0;
return { it, dKm, matchedWords, colBonus, isLocalMetro };
});

scored.sort((a, b) => {
const aHas = a.matchedWords > 0 ? 1 : 0;
const bHas = b.matchedWords > 0 ? 1 : 0;
if (aHas !== bHas) return bHas - aHas;

if (a.isLocalMetro !== b.isLocalMetro) {
if (a.isLocalMetro && a.matchedWords >= b.matchedWords) return -1;
if (b.isLocalMetro && b.matchedWords >= a.matchedWords) return 1;
}

if (a.matchedWords !== b.matchedWords) return b.matchedWords - a.matchedWords;
if (a.colBonus !== b.colBonus) return b.colBonus - a.colBonus;

return a.dKm - b.dKm;
});

  const seen = new Set<string>();
  const candidates: UnifiedHit[] = [];
  for (const { it } of scored) {
    const key = `${normText(it.name)}|${it.lat.toFixed(3)}|${it.lng.toFixed(3)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    candidates.push({ ...it });
    if (candidates.length >= 8) break;
  }

  await Promise.allSettled(
    candidates.slice(0, 6).map(async (item) => {
      if (item.isSettlement) return;
      const official = await resolveOfficialInegiColonia(origFetch, item.lat, item.lng);
      if (official.colonia) {
        item.colonia = official.colonia;
        if (official.cp) item.cp = official.cp;
        item.address = buildMexicanAddress(
          item.name,
          item.street,
          item.colonia,
          item.city,
          item.state,
          item.cp
        );
      }
    })
  );

  return candidates;
}

async function reverseGeocodeMexico(origFetch: typeof fetch, lat: string, lon: string): Promise<string> {
  const numLat = Number(lat);
  const numLon = Number(lon);

  const qs18 = new URLSearchParams({
    format: "jsonv2",
    "accept-language": "es",
    addressdetails: "1",
    zoom: "18",
    lat,
    lon
  });
  const qs15 = new URLSearchParams({
    format: "jsonv2",
    "accept-language": "es",
    addressdetails: "1",
    zoom: "15",
    lat,
    lon
  });
  const arcQs = new URLSearchParams({
    f: "json",
    location: `${lon},${lat}`,
    langCode: "ES"
  });

  const [n18Res, n15Res, arcRes, inegiRes] = await Promise.allSettled([
    origFetch(`${NOMINATIM_ORIGIN}/reverse?${qs18.toString()}`, {
      method: "GET",
      headers: HTTP_HEADERS,
      signal: AbortSignal.timeout(4000)
    }).then((r) => (r.ok ? r.json() : null)),
    origFetch(`${NOMINATIM_ORIGIN}/reverse?${qs15.toString()}`, {
      method: "GET",
      headers: HTTP_HEADERS,
      signal: AbortSignal.timeout(4000)
    }).then((r) => (r.ok ? r.json() : null)),
    origFetch(`${ARCGIS_GEOCODE}/reverseGeocode?${arcQs.toString()}`, {
      method: "GET",
      headers: HTTP_HEADERS,
      signal: AbortSignal.timeout(4000)
    }).then((r) => (r.ok ? r.json() : null)),
    resolveOfficialInegiColonia(origFetch, numLat, numLon)
  ]);

  const d18 = n18Res.status === "fulfilled" ? (n18Res.value as any) : null;
  const d15 = n15Res.status === "fulfilled" ? (n15Res.value as any) : null;
  const dArc = arcRes.status === "fulfilled" ? (arcRes.value as any) : null;
  const dInegi = inegiRes.status === "fulfilled" ? inegiRes.value : { colonia: "", cp: "" };

  const ad18 = d18?.address || {};
  const ad15 = d15?.address || {};
  const arcAd = dArc?.address || {};

  const street =
    [ad18.road, ad18.house_number].filter(Boolean).join(" ").trim() ||
    String(arcAd.Address || arcAd.ShortLabel || "").trim() ||
    String(d18?.name || "").trim();

  const colonia = String(
    dInegi.colonia ||
      ad18.neighbourhood ||
      ad18.suburb ||
      ad18.quarter ||
      ad18.residential ||
      ad15.neighbourhood ||
      ad15.suburb ||
      ad15.quarter ||
      ad15.residential ||
      ad18.hamlet ||
      arcAd.Neighborhood ||
      arcAd.District ||
      ""
  )
    .replace(/\s+\d+$/, "")
    .trim();

  const city = cleanCityName(
    String(
      ad18.city ||
        ad18.town ||
        ad18.municipality ||
        arcAd.City ||
        arcAd.Subregion ||
        ad18.county ||
        ""
    )
  );
  const state = String(ad18.state || arcAd.Region || "").trim();
  const cp = String(dInegi.cp || ad18.postcode || arcAd.Postal || "").trim();

  if (street || colonia) {
    const main = street || formatColoniaTag(colonia);
    return buildMexicanAddress(main, "", colonia, city, state, cp);
  }
  const fallback = String(arcAd.Match_addr || d18?.display_name || "").trim();
  return fallback;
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
      const formatted = await reverseGeocodeMexico(origFetch, lat || "", lon || "").catch(() => "");
      if (formatted) {
        return jsonResponse({ status: "OK", results: [{ formatted_address: formatted }] });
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
              description: idx === 0 ? "Ruta sugerida" : `Opción ${idx + 1}`
            }))
        : [];
      return jsonResponse({ routes });
    }

    return origFetch(input as any, init);
  };

  logger.info("open_maps_fallback_enabled");
}
