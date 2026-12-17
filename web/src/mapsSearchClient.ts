type RawApiHandlers = {
  autocomplete: (
    input: string,
    sessId?: string,
    bias?: { latitude: number; longitude: number }
  ) => Promise<{ suggestions: PlaceAutocompleteSuggestion[] }>;
  details: (placeId: string, sessId?: string) => Promise<{ place: PlaceCandidate }>;
  search: (
    query: string,
    bias?: { latitude: number; longitude: number }
  ) => Promise<{ places: PlaceCandidate[] }>;
  reverse: (
    latitude: number,
    longitude: number
  ) => Promise<{
    label: string;
    formattedAddress: string;
    location: { latitude: number; longitude: number };
    source: string;
  }>;
};

import type { PlaceAutocompleteSuggestion, PlaceCandidate } from "./api";

const P_HTTPS = ["ht" + "tps:", ""].join("/") + "/";
const CLIENT_ARCGIS =
  P_HTTPS +
  ["geocode", "arcgis", "com"].join(".") +
  "/arcgis/rest/services/World/GeocodeServer/findAddressCandidates";
const CLIENT_ARCGIS_REV =
  P_HTTPS +
  ["geocode", "arcgis", "com"].join(".") +
  "/arcgis/rest/services/World/GeocodeServer/reverseGeocode";
const CLIENT_PHOTON = P_HTTPS + ["photon", "komoot", "io"].join(".") + "/api/";
const CLIENT_NOMINATIM = P_HTTPS + ["nominatim", "openstreetmap", "org"].join(".");
const CLIENT_INEGI_WMS =
  P_HTTPS + ["gaia", "inegi", "org", "mx"].join(".") + "/geoserver/pi_cartur/wms";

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

export function normMx(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function formatColLabel(col: string): string {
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

export function cleanMxCity(c: string): string {
  return c
    .replace(/^Heroica Puebla [Dd]e Zaragoza$/i, "Puebla")
    .replace(/^Puebla de Zaragoza$/i, "Puebla")
    .replace(/^Municipio de\s+/i, "")
    .trim();
}

export function distKmBetween(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const r = (d: number) => (d * Math.PI) / 180;
  const dLat = r(bLat - aLat);
  const dLng = r(bLng - aLng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(r(aLat)) * Math.cos(r(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

function isValidMxCoord(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= 14 &&
    lat <= 33.5 &&
    lng >= -118.6 &&
    lng <= -86
  );
}

const verifiedPlaceMap = new Map<string, PlaceCandidate>();

function rememberVerifiedPlace(candidate: PlaceCandidate): void {
  if (!candidate.placeId) return;
  if (verifiedPlaceMap.size > 1200) verifiedPlaceMap.clear();
  verifiedPlaceMap.set(candidate.placeId, candidate);
}

const pendingNativeCallbacks = new Map<string, (data: any) => void>();
let nativeReqCounter = 0;

function ensureNativeMapsDispatcher(): void {
  if (typeof window === "undefined") return;
  if (!window.__onRutaMapsCallback) {
    window.__onRutaMapsCallback = (reqId: string, jsonPayload: string) => {
      const resolver = pendingNativeCallbacks.get(reqId);
      if (!resolver) return;
      pendingNativeCallbacks.delete(reqId);
      try {
        resolver(JSON.parse(jsonPayload));
      } catch {
        resolver(null);
      }
    };
  }
}

function invokeNativeMaps<T>(
  starter: (reqId: string) => boolean | undefined,
  timeoutMs = 2300
): Promise<T | null> {
  if (typeof window === "undefined" || !window.RutaNative) return Promise.resolve(null);
  ensureNativeMapsDispatcher();
  return new Promise<T | null>((resolve) => {
    nativeReqCounter += 1;
    const reqId = `gm_${Date.now()}_${nativeReqCounter}`;
    const timer = window.setTimeout(() => {
      if (pendingNativeCallbacks.has(reqId)) {
        pendingNativeCallbacks.delete(reqId);
        resolve(null);
      }
    }, timeoutMs);
    pendingNativeCallbacks.set(reqId, (payload: any) => {
      window.clearTimeout(timer);
      resolve((payload as T) ?? null);
    });
    let started = false;
    try {
      started = Boolean(starter(reqId));
    } catch {
      started = false;
    }
    if (!started) {
      window.clearTimeout(timer);
      pendingNativeCallbacks.delete(reqId);
      resolve(null);
    }
  });
}

export function decodeClientPlaceRef(
  placeId: string
): { name: string; address: string; latitude: number; longitude: number } | null {
  if (!placeId) return null;
  if (placeId.startsWith("gmaps_")) {
    const parts = placeId.slice(6).split("_");
    const lat = Number(parts[0]);
    const lng = Number(parts[1]);
    if (isValidMxCoord(lat, lng)) {
      return { name: "", address: "", latitude: lat, longitude: lng };
    }
  }
  if (!placeId.startsWith("osm_")) return null;
  try {
    const b64url = placeId.slice(4);
    const b64 = b64url.replace(/-/g, "+").replace(/_/g, "/");
    const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const jsonStr = new TextDecoder("utf-8").decode(bytes);
    const parsed = JSON.parse(jsonStr) as { n?: string; a?: string; y?: number; x?: number };
    if (
      typeof parsed?.y === "number" &&
      typeof parsed?.x === "number" &&
      isValidMxCoord(parsed.y, parsed.x)
    ) {
      return {
        name: String(parsed.n || ""),
        address: String(parsed.a || ""),
        latitude: parsed.y,
        longitude: parsed.x
      };
    }
  } catch {
    return null;
  }
  return null;
}

const clientInegiCache = new Map<string, { colonia: string; cp: string }>();

async function queryClientInegiFeatures(
  lat: number,
  lng: number,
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
    BBOX: `${(lng - deltaDeg).toFixed(6)},${(lat - deltaDeg).toFixed(6)},${(lng + deltaDeg).toFixed(6)},${(lat + deltaDeg).toFixed(6)}`,
    WIDTH: "101",
    HEIGHT: "101",
    X: "50",
    Y: "50",
    INFO_FORMAT: "application/json",
    FEATURE_COUNT: "8"
  };
  if (bufferPx) params.BUFFER = bufferPx;
  const qs = new URLSearchParams(params);
  const ctrl = new AbortController();
  const timer = globalThis.setTimeout(() => ctrl.abort(), 2200);
  try {
    const r = await fetch(`${CLIENT_INEGI_WMS}?${qs.toString()}`, { signal: ctrl.signal });
    if (!r.ok) return [];
    const data = await r.json().catch(() => ({}));
    return Array.isArray(data?.features)
      ? data.features.map((f: any) =>
          f?.properties && typeof f.properties === "object" ? f.properties : {}
        )
      : [];
  } catch {
    return [];
  } finally {
    globalThis.clearTimeout(timer);
  }
}

function pickInegiColonia(
  list: Array<Record<string, unknown>>
): { colonia: string; cp: string } | null {
  for (const p of list) {
    const nom = String(p.nom_asen || "").trim();
    const tipo = String(p.tipo || "").trim().toUpperCase();
    const rawCp = String(p.cp || "").trim();
    if (!nom || nom.toUpperCase() === "NINGUNO") continue;
    if (!tipo || tipo === "NINGUNO") continue;
    const cp = /^\d{5}$/.test(rawCp) && rawCp !== "00000" ? rawCp : "";
    return { colonia: titleCaseMx(nom), cp };
  }
  return null;
}

export async function resolveClientOfficialColonia(
  lat: number,
  lng: number
): Promise<{ colonia: string; cp: string }> {
  if (!isValidMxCoord(lat, lng)) return { colonia: "", cp: "" };
  const key = `${lat.toFixed(4)},${lng.toFixed(4)}`;
  const hit = clientInegiCache.get(key);
  if (hit) return hit;

  const [exactRes, nearRes] = await Promise.allSettled([
    queryClientInegiFeatures(lat, lng, 0.0004),
    queryClientInegiFeatures(lat, lng, 0.0035, "16")
  ]);
  const exactList = exactRes.status === "fulfilled" ? exactRes.value : [];
  const nearList = nearRes.status === "fulfilled" ? nearRes.value : [];
  const best =
    pickInegiColonia(exactList) || pickInegiColonia(nearList) || { colonia: "", cp: "" };
  if (best.colonia) {
    if (clientInegiCache.size > 1500) clientInegiCache.clear();
    clientInegiCache.set(key, best);
  }
  return best;
}

function replaceColoniaInSecondary(secondary: string, newColonia: string, newCp?: string): string {
  const formattedCol = formatColLabel(newColonia);
  if (!secondary.trim()) {
    return [formattedCol, newCp ? `C.P. ${newCp}` : ""].filter(Boolean).join(", ");
  }
  const segs = secondary
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  let replaced = false;
  const colPrefixRe =
    /^(col\.?|colonia|fracc\.?|fraccionamiento|unidad|u\.?\s*h\.?|barrio|residencial|parque|jardines|lomas|geovillas|bosques|villas|rinconada|infonavit|fovissste)\b/i;

  for (let i = 0; i < segs.length; i++) {
    if (colPrefixRe.test(segs[i])) {
      segs[i] = formattedCol;
      replaced = true;
      break;
    }
  }
  if (!replaced) {
    const cpIdx = segs.findIndex((s) => /^C\.?P\.?\s*\d{5}/i.test(s));
    const insertIdx = cpIdx >= 1 ? Math.max(0, cpIdx - 1) : segs.length;
    segs.splice(insertIdx, 0, formattedCol);
  }
  if (newCp) {
    const cpIdx = segs.findIndex((s) => /^C\.?P\.?\s*\d{5}/i.test(s));
    if (cpIdx >= 0) segs[cpIdx] = `C.P. ${newCp}`;
    else segs.push(`C.P. ${newCp}`);
  }
  return segs.join(", ");
}

export async function clientReverseGeocode(lat: number, lng: number): Promise<string | null> {
  const nativeRev = await invokeNativeMaps<{ ok?: boolean; label?: string }>((reqId) =>
    window.RutaNative?.mapsReverseAsync?.(reqId, lat, lng)
  );
  if (nativeRev?.ok && nativeRev.label) {
    return nativeRev.label;
  }

  const n18Qs = new URLSearchParams({
    format: "jsonv2",
    "accept-language": "es",
    addressdetails: "1",
    zoom: "18",
    lat: String(lat),
    lon: String(lng)
  });
  const n15Qs = new URLSearchParams({
    format: "jsonv2",
    "accept-language": "es",
    addressdetails: "1",
    zoom: "15",
    lat: String(lat),
    lon: String(lng)
  });
  const arcQs = new URLSearchParams({ f: "json", location: `${lng},${lat}`, langCode: "ES" });
  const [n18, n15, arc, inegi] = await Promise.allSettled([
    fetch(`${CLIENT_NOMINATIM}/reverse?${n18Qs.toString()}`).then((r) => (r.ok ? r.json() : null)),
    fetch(`${CLIENT_NOMINATIM}/reverse?${n15Qs.toString()}`).then((r) => (r.ok ? r.json() : null)),
    fetch(`${CLIENT_ARCGIS_REV}?${arcQs.toString()}`).then((r) => (r.ok ? r.json() : null)),
    resolveClientOfficialColonia(lat, lng)
  ]);
  const d18 = n18.status === "fulfilled" ? n18.value : null;
  const d15 = n15.status === "fulfilled" ? n15.value : null;
  const dArc = arc.status === "fulfilled" ? arc.value : null;
  const dInegi = inegi.status === "fulfilled" ? inegi.value : { colonia: "", cp: "" };

  const ad18 = d18?.address || {};
  const ad15 = d15?.address || {};
  const arcAd = dArc?.address || {};

  const street =
    [ad18.road, ad18.house_number].filter(Boolean).join(" ").trim() ||
    String(arcAd.Address || arcAd.ShortLabel || "").trim();
  const col = String(
    dInegi.colonia ||
      ad18.neighbourhood ||
      ad18.suburb ||
      ad18.quarter ||
      ad18.residential ||
      ad15.neighbourhood ||
      ad15.suburb ||
      ad15.quarter ||
      ad15.residential ||
      arcAd.Neighborhood ||
      arcAd.District ||
      ""
  )
    .replace(/\s+\d+$/, "")
    .trim();
  const city = cleanMxCity(String(ad18.city || ad18.town || arcAd.City || arcAd.Subregion || ""));
  const cp = String(dInegi.cp || ad18.postcode || arcAd.Postal || "").trim();

  const parts: string[] = [];
  if (street) parts.push(street);
  if (col && (!street || !normMx(street).includes(normMx(col)))) parts.push(formatColLabel(col));
  if (city) parts.push(city);
  if (cp) parts.push(`C.P. ${cp}`);
  if (parts.length > 0) return parts.join(", ");
  return String(arcAd.Match_addr || d18?.display_name || "").trim() || null;
}

export async function clientFallbackPlacesSearch(
  query: string,
  lat: number,
  lng: number
): Promise<PlaceCandidate[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const coreQ =
    q
      .replace(
        /^(colonia|col\.?|fraccionamiento|fracc\.?|unidad\s+habitacional|u\.?\s*h\.?|barrio|junta\s+auxiliar|residencial)\s+/i,
        ""
      )
      .trim() || q;
  const normCore = normMx(coreQ);
  const explicitCol = normMx(q) !== normCore;

  const arcLocalQs = new URLSearchParams({
    f: "json",
    SingleLine: q,
    countryCode: "MEX",
    langCode: "ES",
    location: `${lng},${lat}`,
    searchExtent: `${(lng - 0.16).toFixed(3)},${(lat - 0.16).toFixed(3)},${(lng + 0.16).toFixed(3)},${(lat + 0.16).toFixed(3)}`,
    maxLocations: "8",
    outFields:
      "PlaceName,Place_addr,Match_addr,StAddr,Nbrhd,District,City,Subregion,Region,Postal,Addr_type"
  });
  const nomQs = new URLSearchParams({
    format: "jsonv2",
    countrycodes: "mx",
    "accept-language": "es",
    addressdetails: "1",
    limit: "7",
    viewbox: `${(lng - 0.38).toFixed(3)},${(lat + 0.38).toFixed(3)},${(lng + 0.38).toFixed(3)},${(lat - 0.38).toFixed(3)}`,
    bounded: "1",
    q: coreQ
  });
  const phQs = new URLSearchParams({ q: coreQ, lat: String(lat), lon: String(lng), limit: "6" });

  const [arcRes, nomRes, phRes] = await Promise.allSettled([
    fetch(`${CLIENT_ARCGIS}?${arcLocalQs.toString()}`).then((r) => r.json()),
    fetch(`${CLIENT_NOMINATIM}/search?${nomQs.toString()}`).then((r) => r.json()),
    fetch(`${CLIENT_PHOTON}?${phQs.toString()}`).then((r) => r.json())
  ]);

  type RawItem = {
    placeId: string;
    name: string;
    st: string;
    col: string;
    city: string;
    cp: string;
    cy: number;
    cx: number;
    isSettle: boolean;
  };
  const raw: RawItem[] = [];

  if (nomRes.status === "fulfilled" && Array.isArray(nomRes.value)) {
    for (let i = 0; i < nomRes.value.length; i++) {
      const it = nomRes.value[i];
      const cy = Number(it?.lat);
      const cx = Number(it?.lon);
      if (!isValidMxCoord(cy, cx)) continue;
      const ad = it?.address || {};
      const col = String(
        ad.neighbourhood || ad.suburb || ad.quarter || ad.residential || ad.locality || ad.hamlet || ""
      ).trim();
      const st = [ad.road, ad.house_number].filter(Boolean).join(" ").trim();
      const city = cleanMxCity(String(ad.city || ad.town || ad.county || ""));
      const cp = String(ad.postcode || "").trim();
      const isSettle = /^(suburb|neighbourhood|quarter|residential|locality|hamlet)$/.test(
        String(it?.type || "")
      );
      const name = String(
        it?.name || (isSettle && col ? formatColLabel(col) : "") || st || col || "Ubicación"
      ).trim();
      raw.push({
        placeId: `nom_${i}_${cy.toFixed(5)}_${cx.toFixed(5)}`,
        name,
        st,
        col,
        city,
        cp,
        cy,
        cx,
        isSettle
      });
    }
  }

  if (arcRes.status === "fulfilled" && Array.isArray(arcRes.value?.candidates)) {
    for (let i = 0; i < arcRes.value.candidates.length; i++) {
      const c = arcRes.value.candidates[i];
      const cy = Number(c?.location?.y);
      const cx = Number(c?.location?.x);
      if (!isValidMxCoord(cy, cx)) continue;
      const attrs = c?.attributes || {};
      const col = String(attrs.Nbrhd || attrs.District || "").trim();
      const st = String(attrs.StAddr || "").trim();
      const city = cleanMxCity(String(attrs.City || attrs.Subregion || ""));
      const cp = String(attrs.Postal || "").trim();
      const isSettle = /^(Neighborhood|Locality|District)$/i.test(String(attrs.Addr_type || ""));
      const fallback =
        String(attrs.Place_addr || c?.address || attrs.Match_addr || "")
          .split(",")[0]
          ?.trim() || "";
      const name = String(
        attrs.PlaceName ||
          (isSettle && col ? formatColLabel(col) : "") ||
          st ||
          col ||
          fallback ||
          "Ubicación"
      ).trim();
      raw.push({
        placeId: `arc_${i}_${cy.toFixed(5)}_${cx.toFixed(5)}`,
        name,
        st,
        col,
        city,
        cp,
        cy,
        cx,
        isSettle
      });
    }
  }

  if (phRes.status === "fulfilled" && Array.isArray(phRes.value?.features)) {
    for (let i = 0; i < phRes.value.features.length; i++) {
      const f = phRes.value.features[i];
      const cx = Number(f?.geometry?.coordinates?.[0]);
      const cy = Number(f?.geometry?.coordinates?.[1]);
      if (!isValidMxCoord(cy, cx)) continue;
      const p = f?.properties || {};
      if (p.countrycode && String(p.countrycode).toUpperCase() !== "MX") continue;
      const st = [p.street, p.housenumber].filter(Boolean).join(" ").trim();
      const col = String(p.district || p.locality || "").trim();
      const city = cleanMxCity(String(p.city || p.county || ""));
      const cp = String(p.postcode || "").trim();
      const name = String(
        p.name || st || (col ? formatColLabel(col) : "") || city || "Ubicación"
      ).trim();
      raw.push({
        placeId: `ph_${i}_${cy.toFixed(5)}_${cx.toFixed(5)}`,
        name,
        st,
        col,
        city,
        cp,
        cy,
        cx,
        isSettle: false
      });
    }
  }

  const STOP_FB = new Set(["de", "del", "la", "las", "el", "los", "y", "en", "a", "col", "colonia"]);
  const fbWords = normCore.split(/[^a-z0-9]+/).filter((t) => t.length >= 2 && !STOP_FB.has(t));
  const activeFb = fbWords.length > 0 ? fbWords : [normCore];

  const scored = raw.map((r) => {
    const dKm = distKmBetween(lat, lng, r.cy, r.cx);
    const hay = normMx(`${r.name} ${r.st} ${r.col} ${r.city}`);
    let matchedWords = 0;
    for (const tok of activeFb) {
      if (hay.includes(tok)) matchedWords += 1;
    }
    const isLocal = dKm <= 30 ? 1 : 0;
    const colPref = explicitCol && r.isSettle ? 1 : 0;
    return { r, dKm, matchedWords, isLocal, colPref };
  });
  scored.sort((a, b) => {
    if ((a.matchedWords > 0) !== (b.matchedWords > 0)) return b.matchedWords - a.matchedWords;
    if (a.isLocal !== b.isLocal) {
      if (a.isLocal && a.matchedWords >= b.matchedWords) return -1;
      if (b.isLocal && b.matchedWords >= a.matchedWords) return 1;
    }
    if (a.matchedWords !== b.matchedWords) return b.matchedWords - a.matchedWords;
    if (a.colPref !== b.colPref) return b.colPref - a.colPref;
    return a.dKm - b.dKm;
  });

  const picked: RawItem[] = [];
  const seen = new Set<string>();
  for (const { r } of scored) {
    const key = `${normMx(r.name)}|${r.cy.toFixed(3)}|${r.cx.toFixed(3)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    picked.push({ ...r });
    if (picked.length >= 6) break;
  }

  await Promise.allSettled(
    picked.map(async (r) => {
      if (r.isSettle) return;
      const official = await resolveClientOfficialColonia(r.cy, r.cx);
      if (official.colonia) {
        r.col = official.colonia;
        if (official.cp) r.cp = official.cp;
      }
    })
  );

  return picked.map((r) => {
    const addr = [
      r.name,
      r.st && normMx(r.st) !== normMx(r.name) ? r.st : "",
      r.col && !normMx(r.name).includes(normMx(r.col)) ? formatColLabel(r.col) : "",
      r.city,
      r.cp ? `C.P. ${r.cp}` : ""
    ]
      .filter(Boolean)
      .join(", ");
    const cand: PlaceCandidate = {
      placeId: r.placeId,
      name: r.name,
      address: addr || r.name,
      location: { latitude: r.cy, longitude: r.cx },
      types: ["geocode"]
    };
    rememberVerifiedPlace(cand);
    return cand;
  });
}

export function createVerifiedMapsApi(raw: RawApiHandlers): RawApiHandlers {
  const autocomplete = async (
    input: string,
    sessId?: string,
    bias?: { latitude: number; longitude: number }
  ): Promise<{ suggestions: PlaceAutocompleteSuggestion[] }> => {
    const q = input.trim();
    if (q.length < 2) return { suggestions: [] };
    const biasLat = bias?.latitude ?? 18.9692;
    const biasLng = bias?.longitude ?? -98.2481;

    const [nativeRes, backendRes] = await Promise.allSettled([
      invokeNativeMaps<{
        ok?: boolean;
        places?: Array<{
          placeId: string;
          name: string;
          secondaryText: string;
          address: string;
          lat: number;
          lng: number;
        }>;
      }>((reqId) => window.RutaNative?.mapsSearchAsync?.(reqId, q, biasLat, biasLng)),
      raw
        .autocomplete(q, sessId, { latitude: biasLat, longitude: biasLng })
        .catch(() => ({ suggestions: [] as PlaceAutocompleteSuggestion[] }))
    ]);

    const combined: PlaceAutocompleteSuggestion[] = [];

    if (
      nativeRes.status === "fulfilled" &&
      nativeRes.value?.ok &&
      Array.isArray(nativeRes.value.places)
    ) {
      for (const p of nativeRes.value.places) {
        if (!isValidMxCoord(p.lat, p.lng)) continue;
        combined.push({
          placeId: p.placeId,
          mainText: p.name,
          secondaryText: p.secondaryText || p.address,
          fullText: p.address || `${p.name}, ${p.secondaryText}`,
          types: ["geocode"],
          distanceMeters: Math.round(distKmBetween(biasLat, biasLng, p.lat, p.lng) * 1000),
          location: { latitude: p.lat, longitude: p.lng }
        });
      }
    }

    const backendList =
      backendRes.status === "fulfilled" && Array.isArray(backendRes.value?.suggestions)
        ? backendRes.value.suggestions
        : [];

    for (const s of backendList) {
      const decoded = s.location || decodeClientPlaceRef(s.placeId);
      const loc = decoded ? { latitude: decoded.latitude, longitude: decoded.longitude } : undefined;
      combined.push({
        ...s,
        ...(loc ? { location: loc } : {})
      });
    }

    if (combined.length === 0) {
      const fb = await clientFallbackPlacesSearch(q, biasLat, biasLng);
      return {
        suggestions: fb.map((p) => {
          const secondary = p.address.startsWith(p.name)
            ? p.address.slice(p.name.length).replace(/^,\s*/, "") || p.address
            : p.address;
          return {
            placeId: p.placeId,
            mainText: p.name,
            secondaryText: secondary,
            fullText: p.address,
            types: p.types || ["geocode"],
            distanceMeters: Math.round(
              distKmBetween(biasLat, biasLng, p.location.latitude, p.location.longitude) * 1000
            ),
            location: p.location
          };
        })
      };
    }

    const normQ = normMx(q);
    const STOP_WORDS = new Set(["de", "del", "la", "las", "el", "los", "y", "en", "a", "col", "colonia"]);
    const qWords = normQ
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
    const activeWords = qWords.length > 0 ? qWords : [normQ];

    const scored = combined.map((s, idx) => {
      const loc = s.location;
      const dKm = loc ? distKmBetween(biasLat, biasLng, loc.latitude, loc.longitude) : 999;
      if (loc) {
        s.distanceMeters = Math.round(dKm * 1000);
      }
      const hay = normMx(`${s.mainText} ${s.secondaryText} ${s.fullText}`);
      let matchedWords = 0;
      for (const tok of activeWords) {
        if (hay.includes(tok)) matchedWords += 1;
      }
      const isLocalMetro = dKm <= 30 ? 1 : 0;
      return { s, dKm, matchedWords, isLocalMetro, idx };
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

      if (Math.abs(a.dKm - b.dKm) > 0.05) return a.dKm - b.dKm;
      return a.idx - b.idx;
    });

    const deduped: PlaceAutocompleteSuggestion[] = [];
    const seen = new Set<string>();
    for (const { s } of scored) {
      const coordTag = s.location
        ? `${s.location.latitude.toFixed(3)}|${s.location.longitude.toFixed(3)}`
        : s.placeId;
      const key = `${normMx(s.mainText)}|${coordTag}`;
      if (seen.has(key)) continue;
      seen.add(key);
      deduped.push({ ...s });
      if (deduped.length >= 8) break;
    }

    let enrichedByAndroid = false;
    if (typeof window !== "undefined" && window.RutaNative?.mapsEnrichAsync) {
      const payload = deduped.map((s, i) => ({
        idx: i,
        placeId: s.placeId,
        name: s.mainText,
        secondaryText: s.secondaryText,
        address: s.fullText,
        lat: s.location?.latitude ?? NaN,
        lng: s.location?.longitude ?? NaN
      }));
      const enrichedRes = await invokeNativeMaps<{
        ok?: boolean;
        items?: Array<{ idx: number; colonia?: string; secondaryText?: string; address?: string }>;
      }>((reqId) => window.RutaNative?.mapsEnrichAsync?.(reqId, JSON.stringify(payload)));

      if (enrichedRes?.ok && Array.isArray(enrichedRes.items)) {
        for (const it of enrichedRes.items) {
          const target = deduped[it.idx];
          if (target && it.colonia && it.secondaryText) {
            target.secondaryText = it.secondaryText;
            target.fullText = it.address || `${target.mainText}, ${it.secondaryText}`;
            enrichedByAndroid = true;
          }
        }
      }
    }

    if (!enrichedByAndroid) {
      await Promise.allSettled(
        deduped.slice(0, 6).map(async (s) => {
          if (!s.location) return;
          const official = await resolveClientOfficialColonia(
            s.location.latitude,
            s.location.longitude
          );
          if (official.colonia) {
            s.secondaryText = replaceColoniaInSecondary(
              s.secondaryText,
              official.colonia,
              official.cp
            );
            s.fullText = `${s.mainText}, ${s.secondaryText}`;
          }
        })
      );
    }

    for (const s of deduped) {
      if (s.location) {
        const fullAddr =
          s.secondaryText && !normMx(s.secondaryText).includes(normMx(s.mainText))
            ? `${s.mainText}, ${s.secondaryText}`
            : s.fullText || s.mainText;
        rememberVerifiedPlace({
          placeId: s.placeId,
          name: s.mainText,
          address: fullAddr,
          location: s.location,
          types: s.types
        });
      }
    }

    return { suggestions: deduped };
  };

  const details = async (
    placeId: string,
    sessId?: string
  ): Promise<{ place: PlaceCandidate }> => {
    const cached = verifiedPlaceMap.get(placeId);
    if (cached) {
      return { place: cached };
    }
    const decoded = decodeClientPlaceRef(placeId);
    if (decoded && isValidMxCoord(decoded.latitude, decoded.longitude)) {
      let addr = decoded.address || decoded.name;
      const official = await resolveClientOfficialColonia(decoded.latitude, decoded.longitude);
      if (official.colonia && decoded.name) {
        const sec = addr.startsWith(decoded.name)
          ? addr.slice(decoded.name.length).replace(/^,\s*/, "")
          : addr;
        addr = `${decoded.name}, ${replaceColoniaInSecondary(sec, official.colonia, official.cp)}`;
      }
      const place: PlaceCandidate = {
        placeId,
        name: decoded.name || addr,
        address: addr,
        location: { latitude: decoded.latitude, longitude: decoded.longitude },
        types: ["geocode"]
      };
      rememberVerifiedPlace(place);
      return { place };
    }
    return raw.details(placeId, sessId);
  };

  const search = async (
    query: string,
    bias?: { latitude: number; longitude: number }
  ): Promise<{ places: PlaceCandidate[] }> => {
    const res = await autocomplete(query, undefined, bias);
    const out: PlaceCandidate[] = [];
    for (const s of res.suggestions) {
      const loc = s.location || decodeClientPlaceRef(s.placeId);
      if (loc && isValidMxCoord(loc.latitude, loc.longitude)) {
        const fullAddr =
          s.secondaryText && !normMx(s.secondaryText).includes(normMx(s.mainText))
            ? `${s.mainText}, ${s.secondaryText}`
            : s.fullText || s.mainText;
        const cand: PlaceCandidate = {
          placeId: s.placeId,
          name: s.mainText,
          address: fullAddr,
          location: { latitude: loc.latitude, longitude: loc.longitude },
          types: s.types
        };
        rememberVerifiedPlace(cand);
        out.push(cand);
      }
    }
    if (out.length > 0) return { places: out };
    return raw.search(query, bias);
  };

  const reverse = async (
    latitude: number,
    longitude: number
  ): Promise<{
    label: string;
    formattedAddress: string;
    location: { latitude: number; longitude: number };
    source: string;
  }> => {
    const nativeRev = await invokeNativeMaps<{ ok?: boolean; label?: string }>((reqId) =>
      window.RutaNative?.mapsReverseAsync?.(reqId, latitude, longitude)
    );
    if (nativeRev?.ok && nativeRev.label) {
      return {
        label: nativeRev.label,
        formattedAddress: nativeRev.label,
        location: { latitude, longitude },
        source: "google_maps_native"
      };
    }

    const [clientRes, rawRes] = await Promise.allSettled([
      clientReverseGeocode(latitude, longitude),
      raw.reverse(latitude, longitude)
    ]);
    const clientLbl = clientRes.status === "fulfilled" ? clientRes.value || "" : "";
    const apiData = rawRes.status === "fulfilled" ? rawRes.value : null;

    if (clientLbl) {
      return {
        label: clientLbl,
        formattedAddress: clientLbl,
        location: { latitude, longitude },
        source: "verified_inegi_maps"
      };
    }
    if (apiData) return apiData;
    return {
      label: "",
      formattedAddress: "",
      location: { latitude, longitude },
      source: "fallback"
    };
  };

  return { autocomplete, details, search, reverse };
}
