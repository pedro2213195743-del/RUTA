declare global {
  interface Window {
    RutaNative?: {
      getApiBase?: () => string;
      setApiBase?: (url: string) => void;
      notify?: (title: string, body: string) => boolean;
      startTracking?: (rideId: string, accessToken: string) => boolean;
      stopTracking?: () => boolean;
      registerPushToken?: (accessToken: string) => boolean;
    };
    RutaCamera?: { captureLiveOnly?: (front: boolean) => boolean };
    __onRutaNativeCamera?: (dataUrl: string | null, err: string | null) => void;
  }
}

export type NavApp = "waze" | "gmaps";
export type ApprovalStatus = "pending" | "approved" | "rejected";

export interface LocalDocs {
  selfie?: string;
  selfieUrl?: string;
  selfieThumb?: string;
  idFront?: string;
  idFrontUrl?: string;
  idBack?: string;
  idBackUrl?: string;
  uploadedAt?: number;
}

export interface UserProfile {
  id: string;
  role: "passenger" | "driver";
  name: string;
  phone: string;
  vehicle?: string;
  plates?: string;
  navApp?: NavApp;
  approvalStatus?: ApprovalStatus;
  approvalProof?: string;
  decidedAt?: number;
  selfieUrl?: string;
  selfieThumb?: string;
  idFrontUrl?: string;
  idBackUrl?: string;
}

export interface DriverRecord {
  id: string;
  name: string;
  phone: string;
  vehicle: string;
  plates: string;
  navApp: NavApp;
  status: ApprovalStatus;
  selfieUrl?: string;
  selfieThumb?: string;
  idFrontUrl?: string;
  idBackUrl?: string;
  isResubmit?: boolean;
  proof?: string;
  decidedAt?: number;
  updatedAt: number;
}

export interface Pt { lat: number; lng: number; label: string }
export interface Hit {
  name: string;
  colonia?: string;
  cp?: string;
  sub: string;
  fullLabel: string;
  lat: number;
  lng: number;
}
export interface Msg { id: string; role: "passenger" | "driver"; name: string; text: string }
export interface Ride {
  id: string; status: "searching" | "accepted" | "arrived" | "started" | "completed" | "cancelled";
  pin: string; passengerId: string; passengerName: string; passengerPhone: string;
  passengerPhoto?: string; passengerThumb?: string;
  pickup: string; pickupLat: number; pickupLng: number; dest: string; destLat: number; destLng: number;
  km: number; min: number; price: number;
  driverId?: string; driverName?: string; driverPhone?: string; driverPhoto?: string; driverThumb?: string;
  vehicle?: string; plates?: string; cancelledBy?: "passenger" | "driver"; msgs: Msg[]; updatedAt: number;
}

const P = ["ht" + "tps:", ""].join("/") + "/";
const AG = ["geocode", "arcgis", "com"].join(".");
const NM = ["nominatim", "openstreetmap", "org"].join(".");
const PH = ["photon", "komoot", "io"].join(".");
const OS = ["router", "project-osrm", "org"].join(".");
const WZ = ["waze", "com"].join(".");
const GM = ["www", "google", "com"].join(".");
const NT = ["ntfy", "sh"].join(".");
export const TILE_HOST = P + ["server", "arcgisonline", "com"].join(".");
export const LIVE = `${P}${NT}/ruta_puebla_v29_multi_8f3a1c`;
export const DRV_LIVE = `${P}${NT}/ruta_puebla_v30_drivers_7e3d9f`;
export const MEDIA_LIVE = `${P}${NT}/ruta_puebla_v31_media_4c9b2e`;
export const wazeUrl = (lat: number, lng: number) => `${P}${WZ}/ul?ll=${lat}%2C${lng}&navigate=yes`;
export const gmapsUrl = (lat: number, lng: number) => `${P}${GM}/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`;

const EXPECTED_K2 = "d42db369ce196118cedf268e414a4f67b58811aa59f50f63e9b38322fb05e564";
const DIACRITICS_RX = new RegExp("[" + String.fromCharCode(768) + "-" + String.fromCharCode(879) + "]", "g");

export async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
export async function unlockAdmin(pw: string): Promise<string | null> {
  const k1 = await sha256Hex("ruta-k1:" + pw.trim());
  return (await sha256Hex("ruta-k2:" + k1)) === EXPECTED_K2 ? k1 : null;
}
export async function verifyAdminProof(proof?: string): Promise<boolean> {
  if (!proof || proof.length !== 64) return false;
  return (await sha256Hex("ruta-k2:" + proof)) === EXPECTED_K2;
}

export function loadLocalDocs(userId?: string): LocalDocs {
  if (!userId) return {};
  try { return JSON.parse(localStorage.getItem("ruta_v31_docs_" + userId) || "{}"); } catch { return {}; }
}
export function saveLocalDocs(userId: string, docs: LocalDocs) {
  try { localStorage.setItem("ruta_v31_docs_" + userId, JSON.stringify(docs)); } catch {}
}

export function resizeDataUrl(src: string, maxW: number, maxH: number, square: boolean, quality = 0.74): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas");
      if (square) {
        const side = Math.min(img.width, img.height), sx = (img.width - side) / 2, sy = (img.height - side) / 2;
        c.width = maxW; c.height = maxW;
        c.getContext("2d")?.drawImage(img, sx, sy, side, side, 0, 0, maxW, maxW);
      } else {
        const ratio = Math.min(1, maxW / img.width, maxH / img.height);
        c.width = Math.max(1, Math.round(img.width * ratio)); c.height = Math.max(1, Math.round(img.height * ratio));
        c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
      }
      resolve(c.toDataURL("image/jpeg", quality));
    };
    img.onerror = () => resolve(src);
    img.src = src;
  });
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = async () => resolve(await resizeDataUrl(String(fr.result || ""), 840, 540, false, 0.74));
    fr.onerror = () => reject(new Error("No se pudo leer la imagen"));
    fr.readAsDataURL(file);
  });
}

export async function makeMicroThumb(dataUrl?: string): Promise<string | undefined> {
  if (!dataUrl) return undefined;
  const t1 = await resizeDataUrl(dataUrl, 48, 48, true, 0.44);
  if (t1.length <= 1080) return t1;
  return resizeDataUrl(dataUrl, 38, 38, true, 0.36);
}

export async function uploadMedia(dataUrl?: string, tag = "photo"): Promise<string> {
  if (!dataUrl || !dataUrl.startsWith("data:image")) return dataUrl || "";
  const fp = `${dataUrl.length}_${dataUrl.slice(-28)}`;
  try {
    const cache = JSON.parse(localStorage.getItem("ruta_v31_mcache") || "{}");
    if (cache[fp]?.url && cache[fp]?.exp > Date.now() + 600_000) return cache[fp].url;
    const b64 = dataUrl.split(",")[1] || "", bin = atob(b64), u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const r = await fetch(`${MEDIA_LIVE}?f=${encodeURIComponent(tag)}.jpg`, { method: "POST", body: new Blob([u8], { type: "text/plain" }) });
    const j = await r.json();
    const url = String(j?.attachment?.url || "");
    if (url) {
      cache[fp] = { url, exp: j?.attachment?.expires ? j.attachment.expires * 1000 : Date.now() + 9_000_000 };
      try { localStorage.setItem("ruta_v31_mcache", JSON.stringify(cache)); } catch {}
      return url;
    }
  } catch {}
  return "";
}

export function notifyHardware(title: string, body: string) {
  try {
    const C = window.AudioContext || (window as any).webkitAudioContext;
    if (C) {
      const c = new C(), o = c.createOscillator(), g = c.createGain();
      o.frequency.setValueAtTime(659.25, c.currentTime); o.frequency.setValueAtTime(880, c.currentTime + 0.12);
      g.gain.setValueAtTime(0.08, c.currentTime); g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.35);
      o.connect(g); g.connect(c.destination); o.start(); o.stop(c.currentTime + 0.37);
    }
  } catch {}
  try { navigator.vibrate?.([140, 70, 160]); } catch {}
  try { window.RutaNative?.notify?.(title, body); } catch {}
  try { if ("Notification" in window && Notification.permission === "granted") new Notification(title, { body }); } catch {}
}

function normStr(s?: string): string {
  return String(s || "").normalize("NFD").replace(DIACRITICS_RX, "").toLowerCase().trim();
}

function splitSpaces(s: string): string[] {
  return s.trim().split(" ").map((w) => w.trim()).filter(Boolean);
}

function isHouseNumToken(tok: string): boolean {
  return /^[0-9]{1,5}([A-Za-z]|-[A-Za-z0-9]+)?$/.test(tok);
}

function distKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const r = (d: number) => (d * Math.PI) / 180;
  const x = Math.sin(r(lat2 - lat1) / 2) ** 2 + Math.cos(r(lat1)) * Math.cos(r(lat2)) * Math.sin(r(lng2 - lng1) / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

function fetchQuick(url: string, ms = 4200): Promise<Response> {
  const ctrl = new AbortController();
  const tm = setTimeout(() => ctrl.abort(), ms);
  return fetch(url, { signal: ctrl.signal }).finally(() => clearTimeout(tm));
}

const ABBR_MAP: Record<string, string> = {
  "priv": "Privada", "priv.": "Privada",
  "cerr": "Cerrada", "cerr.": "Cerrada",
  "prol": "Prolongación", "prol.": "Prolongación",
  "blvd": "Boulevard", "blvd.": "Boulevard",
  "av": "Avenida", "av.": "Avenida",
  "calz": "Calzada", "calz.": "Calzada",
  "and": "Andador", "and.": "Andador",
  "ret": "Retorno", "ret.": "Retorno",
  "diag": "Diagonal", "diag.": "Diagonal",
  "pte": "Poniente", "pte.": "Poniente",
  "ote": "Oriente", "ote.": "Oriente",
  "nte": "Norte", "nte.": "Norte"
};

function stripColPrefix(txt: string): string {
  const words = splitSpaces(txt);
  if (words.length >= 2) {
    const w0 = normStr(words[0]).replace(/[.]/g, "");
    if (["col", "colonia", "fracc", "fraccionamiento"].includes(w0)) {
      return words.slice(1).join(" ");
    }
  }
  return words.join(" ");
}

export function parseMexicanAddressInput(rawStreet: string, rawColonia = "", rawNum = "") {
  let s = String(rawStreet || "").trim();
  let col = String(rawColonia || "").trim();
  let explicitNum = String(rawNum || "").trim();

  if (s.includes(",") && !col) {
    const parts = s.split(",").map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 2) {
      s = parts[0];
      col = parts.slice(1).join(", ");
    }
  }

  let words = splitSpaces(s);
  if (!col && words.length >= 3) {
    const colIdx = words.findIndex((w, i) => i >= 1 && ["col", "col.", "colonia", "fracc", "fracc.", "fraccionamiento"].includes(normStr(w)));
    if (colIdx > 0 && colIdx < words.length - 1) {
      col = words.slice(colIdx + 1).join(" ");
      words = words.slice(0, colIdx);
    }
  }

  if (words.length >= 2 && ["col", "col.", "colonia"].includes(normStr(words[0]))) {
    words = words.slice(1);
  }
  col = stripColPrefix(col);

  const kept: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const wl = normStr(w);
    if (w.startsWith("#") && w.length > 1 && isHouseNumToken(w.slice(1))) {
      if (!explicitNum) explicitNum = w.slice(1);
      continue;
    }
    if ((w === "#" || ["no", "no.", "num", "num."].includes(wl)) && i + 1 < words.length && isHouseNumToken(words[i + 1])) {
      if (!explicitNum) explicitNum = words[i + 1];
      i++;
      continue;
    }
    kept.push(ABBR_MAP[wl] || w);
  }

  let detectedNum = explicitNum.startsWith("#") ? explicitNum.slice(1).trim() : explicitNum;
  if (!detectedNum && kept.length >= 2 && isHouseNumToken(kept[kept.length - 1])) {
    const prefixNorm = normStr(kept.slice(0, -1).join(" "));
    if (!["calle", "avenida", "privada", "cerrada", "andador", "retorno", "boulevard", "prolongacion", "diagonal", "seccion", "ruta", "manzana", "lote"].includes(prefixNorm)) {
      detectedNum = kept[kept.length - 1];
      kept.pop();
    }
  } else if (detectedNum && kept.length >= 2) {
    const firstNumTok = splitSpaces(detectedNum)[0]?.replace(/^#/, "") || "";
    if (firstNumTok && kept[kept.length - 1].replace(/^#/, "").toLowerCase() === firstNumTok.toLowerCase()) {
      kept.pop();
    }
  }

  const streetBase = kept.join(" ");
  const isPueNum = kept.length >= 2 && /^[0-9]{1,3}[A-Za-z]?$/.test(kept[0]) && ["norte", "sur", "oriente", "poniente"].includes(normStr(kept[1]));
  const pueNumStreet = isPueNum ? `Calle ${streetBase}` : streetBase;

  return { streetBase, pueNumStreet, colonia: col, houseNum: detectedNum };
}

export function formatColoniaLabel(col?: string): string {
  const c = String(col || "").trim();
  if (!c) return "";
  const w0 = normStr(splitSpaces(c)[0] || "").replace(/[.]/g, "");
  if (["col", "colonia", "barrio", "fracc", "fraccionamiento", "unidad", "uh"].includes(w0)) return c;
  return `Col. ${c}`;
}

function titleContainsNum(cleanTitle: string, numToken: string): boolean {
  if (!numToken) return false;
  const target = numToken.toLowerCase().replace(/^#/, "");
  return splitSpaces(cleanTitle).some((w) => w.replace(/^#/, "").replace(/[,.;]/g, "").toLowerCase() === target);
}

function buildHit(
  titleBase: string,
  houseNum: string,
  colonia: string,
  cp: string,
  city: string,
  lat: number,
  lng: number,
  bias: Pt
): Hit {
  const cleanTitle = String(titleBase || "").trim();
  const numToken = splitSpaces(houseNum)[0] || "";
  const hasNumAlready = titleContainsNum(cleanTitle, numToken);
  const nameWithNum = houseNum && cleanTitle && !hasNumAlready && normStr(cleanTitle) !== normStr(colonia)
    ? `${cleanTitle} #${houseNum}`
    : cleanTitle;
  const colTag = formatColoniaLabel(colonia);
  const dKm = distKm(bias.lat, bias.lng, lat, lng);
  const distTxt = dKm < 99 ? `a ${dKm.toFixed(1)} km` : "";
  const subParts = [colTag, cp ? `C.P. ${cp}` : "", city, distTxt].filter(Boolean);
  const fullLabel = [nameWithNum, colTag && normStr(nameWithNum) !== normStr(colonia) ? colTag : city].filter(Boolean).join(", ");
  return {
    name: nameWithNum || colTag || city || "Ubicación",
    colonia: colonia || undefined,
    cp: cp || undefined,
    sub: subParts.join(" · ") || "México",
    fullLabel: fullLabel || nameWithNum,
    lat,
    lng
  };
}

async function fetchArcColonia(lat: number, lng: number): Promise<{ col: string; cp: string; city: string; st: string }> {
  try {
    const r = await fetchQuick(`${P}${AG}/arcgis/rest/services/World/GeocodeServer/reverseGeocode?location=${lng},${lat}&langCode=ES&outSR=4326&forStorage=false&f=json`, 2800);
    const a = (await r.json())?.address;
    if (a) {
      const rawCity = String(a.City || a.Subregion || "").trim();
      return {
        st: String(a.Address || a.PlaceName || "").trim(),
        col: String(a.Neighborhood || a.District || "").trim(),
        cp: String(a.Postal || "").trim(),
        city: normStr(rawCity) === "heroica puebla de zaragoza" ? "Puebla" : rawCity
      };
    }
  } catch {}
  return { st: "", col: "", cp: "", city: "" };
}

export async function revGeo(lat: number, lng: number): Promise<string> {
  const arc = await fetchArcColonia(lat, lng);
  if (arc.st && arc.col) return `${arc.st}, ${formatColoniaLabel(arc.col)}`;
  try {
    const r2 = await fetchQuick(`${P}${NM}/reverse?format=jsonv2&lat=${lat}&lon=${lng}&addressdetails=1&accept-language=es`, 3200);
    const j2 = await r2.json();
    const ad = j2?.address || {};
    const road = [ad.road || ad.pedestrian || ad.residential || arc.st || j2?.name, ad.house_number ? `#${ad.house_number}` : ""].filter(Boolean).join(" ");
    const col = arc.col || ad.neighbourhood || ad.suburb || ad.quarter || ad.residential || ad.hamlet || ad.village || "";
    const city = arc.city || ad.city || ad.town || ad.municipality || "";
    const lbl2 = [road, col ? formatColoniaLabel(col) : city].filter(Boolean).join(", ");
    if (lbl2) return lbl2;
  } catch {}
  if (arc.st) return [arc.st, arc.city].filter(Boolean).join(", ");
  return `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
}

export async function searchAddresses(q: string, bias: Pt, coloniaFilter = "", explicitNum = ""): Promise<Hit[]> {
  const parsed = parseMexicanAddressInput(q, coloniaFilter, explicitNum);
  const { streetBase, pueNumStreet, colonia, houseNum } = parsed;
  if (streetBase.length < 2 && colonia.length < 2) return [];

  const inPueblaArea = distKm(bias.lat, bias.lng, 19.0414, -98.2063) < 55;
  const cityHint = inPueblaArea ? "Puebla" : "";

  const west = (bias.lng - 0.42).toFixed(4), south = (bias.lat - 0.36).toFixed(4);
  const east = (bias.lng + 0.42).toFixed(4), north = (bias.lat + 0.36).toFixed(4);
  const extent = `${west},${south},${east},${north}`;
  const viewbox = `${west},${north},${east},${south}`;

  const numFirst = splitSpaces(houseNum)[0] || "";
  const streetWithNum = [pueNumStreet, numFirst].filter(Boolean).join(" ");
  const qArcFull = [streetWithNum || colonia, streetWithNum && colonia ? colonia : "", cityHint].filter(Boolean).join(", ");
  const qNomWithCol = [pueNumStreet || colonia, pueNumStreet && colonia ? colonia : "", cityHint].filter(Boolean).join(", ");
  const qNomStreetOnly = [pueNumStreet || colonia, cityHint].filter(Boolean).join(", ");

  const rawItems: Array<Hit & { scoreBoost: number }> = [];

  const arcFields = "Addr_type,Match_addr,ShortLabel,LongLabel,StAddr,AddNum,StName,Nbrhd,District,City,Subregion,Postal,PlaceName";
  const arcUrl = (txt: string, useExtent: boolean, magicKey = "") =>
    `${P}${AG}/arcgis/rest/services/World/GeocodeServer/findAddressCandidates?SingleLine=${encodeURIComponent(txt)}&location=${bias.lng},${bias.lat}${useExtent ? `&searchExtent=${extent}` : ""}${magicKey ? `&magicKey=${encodeURIComponent(magicKey)}` : ""}&countryCode=MEX&langCode=ES&outSR=4326&forStorage=false&outFields=${arcFields}&maxLocations=12&f=json`;

  const cleanCity = (raw: string) => (normStr(raw) === "heroica puebla de zaragoza" ? "Puebla" : raw.trim());

  const parseArcCand = (c: any, boost = 0) => {
    if (!c?.location) return;
    const at = c.attributes || {};
    const lat = Number(c.location.y), lng = Number(c.location.x);
    const stName = String(at.StName || "").trim();
    const addNum = String(at.AddNum || "").trim();
    const stAddr = String(at.StAddr || "").trim();
    const placeName = String(at.PlaceName || "").trim();
    const col = String(at.Nbrhd || at.District || "").trim();
    const cp = String(at.Postal || "").trim();
    const city = cleanCity(String(at.City || at.Subregion || ""));
    const addrType = String(at.Addr_type || "");

    let baseTitle = "";
    if (stAddr) baseTitle = addNum && stName ? `${stName} #${addNum}` : stAddr;
    else if (stName) baseTitle = stName;
    else if (placeName) baseTitle = placeName;
    else baseTitle = String(at.ShortLabel || String(at.Match_addr || c.address || "").split(",")[0] || "").trim();

    const finalNum = addNum ? "" : ((stName || addrType === "StreetName" || addrType === "StreetAddress") ? houseNum : "");
    const hit = buildHit(baseTitle, finalNum, col, cp, city, lat, lng, bias);
    const exactNumBonus = numFirst && addNum && addNum === numFirst ? 50 : (addrType === "PointAddress" || addrType === "StreetAddress" ? 22 : 0);
    rawItems.push({ ...hit, scoreBoost: boost + exactNumBonus });
  };

  const parseNomItem = (it: any, boost = 0) => {
    if (!it?.lat || !it?.lon) return;
    const lat = Number(it.lat), lng = Number(it.lon);
    const ad = it.address || {};
    const road = String(ad.road || ad.pedestrian || ad.residential || ad.footway || ad.path || "").trim();
    const osmNum = String(ad.house_number || "").trim();
    const col = String(ad.neighbourhood || ad.suburb || ad.quarter || ad.residential || ad.hamlet || ad.allotments || ad.city_district || ad.village || "").trim();
    const cp = String(ad.postcode || "").trim();
    const city = cleanCity(String(ad.city || ad.town || ad.municipality || ad.county || ""));
    const baseTitle = road
      ? (osmNum ? `${road} #${osmNum}` : road)
      : String(it.name || String(it.display_name || "").split(",")[0] || "").trim();
    const useNum = !osmNum && road ? houseNum : "";
    const hit = buildHit(baseTitle, useNum, col, cp, city, lat, lng, bias);
    rawItems.push({ ...hit, scoreBoost: boost + (numFirst && osmNum && osmNum === numFirst ? 50 : 20) });
  };

  const tasks: Array<Promise<unknown>> = [
    fetchQuick(arcUrl(qArcFull, true))
      .then((r) => r.json())
      .then((j) => (j?.candidates || []).forEach((c: any) => parseArcCand(c, 32)))
      .catch(() => {}),
    fetchQuick(`${P}${AG}/arcgis/rest/services/World/GeocodeServer/suggest?text=${encodeURIComponent(qArcFull)}&location=${bias.lng},${bias.lat}&searchExtent=${extent}&countryCode=MEX&maxSuggestions=4&f=json`, 3000)
      .then((r) => r.json())
      .then(async (sj) => {
        const sugs = (sj?.suggestions || []).filter((s: any) => s?.text && s?.magicKey && !s.isCollection).slice(0, 3);
        await Promise.all(
          sugs.map((s: any) =>
            fetchQuick(arcUrl(s.text, true, s.magicKey), 2800)
              .then((r) => r.json())
              .then((cj) => (cj?.candidates || []).slice(0, 2).forEach((c: any) => parseArcCand(c, 28)))
              .catch(() => {})
          )
        );
      })
      .catch(() => {}),
    fetchQuick(`${P}${NM}/search?format=jsonv2&addressdetails=1&countrycodes=mx&accept-language=es&viewbox=${viewbox}&bounded=1&limit=12&q=${encodeURIComponent(qNomWithCol)}`)
      .then((r) => r.json())
      .then((arr) => Array.isArray(arr) && arr.forEach((it) => parseNomItem(it, 34)))
      .catch(() => {}),
    fetchQuick(`${P}${PH}/api/?q=${encodeURIComponent(qNomWithCol)}&lat=${bias.lat}&lon=${bias.lng}&limit=8`, 3400)
      .then((r) => r.json())
      .then((pj) => {
        for (const f of pj?.features || []) {
          const coords = f?.geometry?.coordinates;
          const pr = f?.properties || {};
          if (!Array.isArray(coords) || coords.length < 2) continue;
          if (pr.countrycode && String(pr.countrycode).toUpperCase() !== "MX") continue;
          const lng = Number(coords[0]), lat = Number(coords[1]);
          if (distKm(bias.lat, bias.lng, lat, lng) > 95) continue;
          const road = String(pr.street || "").trim();
          const pNum = String(pr.housenumber || "").trim();
          const col = String(pr.district || pr.suburb || pr.locality || "").trim();
          const cp = String(pr.postcode || "").trim();
          const city = cleanCity(String(pr.city || pr.county || ""));
          const baseTitle = road ? (pNum ? `${road} #${pNum}` : road) : String(pr.name || "").trim();
          if (!baseTitle) continue;
          const hit = buildHit(baseTitle, !pNum && road ? houseNum : "", col, cp, city, lat, lng, bias);
          rawItems.push({ ...hit, scoreBoost: 16 });
        }
      })
      .catch(() => {})
  ];

  if (qNomStreetOnly !== qNomWithCol && pueNumStreet.length >= 2) {
    tasks.push(
      fetchQuick(`${P}${NM}/search?format=jsonv2&addressdetails=1&countrycodes=mx&accept-language=es&viewbox=${viewbox}&bounded=1&limit=10&q=${encodeURIComponent(qNomStreetOnly)}`)
        .then((r) => r.json())
        .then((arr) => Array.isArray(arr) && arr.forEach((it) => parseNomItem(it, 24)))
        .catch(() => {})
    );
  }

  await Promise.allSettled(tasks);

  if (rawItems.length === 0) {
    await Promise.allSettled([
      fetchQuick(arcUrl(qArcFull, false)).then((r) => r.json()).then((j) => (j?.candidates || []).forEach((c: any) => parseArcCand(c, 12))).catch(() => {}),
      fetchQuick(`${P}${NM}/search?format=jsonv2&addressdetails=1&countrycodes=mx&accept-language=es&limit=8&q=${encodeURIComponent(qNomWithCol)}`).then((r) => r.json()).then((arr) => Array.isArray(arr) && arr.forEach((it) => parseNomItem(it, 12))).catch(() => {})
    ]);
  }

  for (const item of rawItems) {
    if (!item.colonia) {
      const donor = rawItems.find((other) => other.colonia && distKm(item.lat, item.lng, other.lat, other.lng) < 0.26);
      if (donor?.colonia) {
        const rebuilt = buildHit(item.name, "", donor.colonia, item.cp || donor.cp || "", "Puebla", item.lat, item.lng, bias);
        item.colonia = rebuilt.colonia;
        item.cp = rebuilt.cp;
        item.sub = rebuilt.sub;
        item.fullLabel = rebuilt.fullLabel;
      }
    }
  }
  const needCol = rawItems.filter((it) => !it.colonia).slice(0, 4);
  if (needCol.length > 0) {
    await Promise.allSettled(
      needCol.map(async (it) => {
        const arc = await fetchArcColonia(it.lat, it.lng);
        if (arc.col) {
          const rebuilt = buildHit(it.name, "", arc.col, it.cp || arc.cp, arc.city || "Puebla", it.lat, it.lng, bias);
          it.colonia = rebuilt.colonia;
          it.cp = rebuilt.cp;
          it.sub = rebuilt.sub;
          it.fullLabel = rebuilt.fullLabel;
        }
      })
    );
  }

  const stTokens = splitSpaces(normStr(streetBase)).filter((t) => t.length >= 2 && !["calle", "avenida", "privada", "cerrada", "boulevard"].includes(t));
  const colNorm = normStr(colonia);

  const scored = rawItems.map((it) => {
    const nName = normStr(it.name);
    const nCol = normStr(it.colonia);
    const nSub = normStr(it.sub);
    let score = it.scoreBoost;

    for (const tk of stTokens) {
      if (nName.includes(tk)) score += 24;
      else if (nCol.includes(tk) || nSub.includes(tk)) score += 10;
    }
    if (colNorm) {
      if (nCol.includes(colNorm)) score += 70;
      else if (nSub.includes(colNorm) || nName.includes(colNorm)) score += 32;
      else score -= 28;
    }
    if (it.colonia) score += 14;
    const d = distKm(bias.lat, bias.lng, it.lat, it.lng);
    score -= Math.min(35, d * 1.1);
    return { it, score };
  });

  scored.sort((a, b) => b.score - a.score);

  const unique: Hit[] = [];
  for (const { it } of scored) {
    const keyName = normStr(it.name);
    const keyCol = normStr(it.colonia);
    const isDup = unique.some((u) => {
      const sameName = normStr(u.name) === keyName;
      const sameCol = normStr(u.colonia) === keyCol;
      const veryClose = distKm(u.lat, u.lng, it.lat, it.lng) < 0.14;
      return (sameName && sameCol) || (sameName && veryClose);
    });
    if (!isDup) {
      unique.push({
        name: it.name,
        colonia: it.colonia,
        cp: it.cp,
        sub: it.sub,
        fullLabel: it.fullLabel,
        lat: it.lat,
        lng: it.lng
      });
    }
    if (unique.length >= 10) break;
  }

  return unique;
}

export function roundUpToTen(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) return 50;
  return Math.ceil(Math.round(amount * 100) / 1000) * 10;
}

export function calcRutaFare(kmRaw: number): number {
  const km = Math.max(0.1, Number(kmRaw.toFixed(1)));
  if (km <= 2.0) return 50;
  if (km <= 3.0) return 60;
  if (km <= 4.0) return 70;
  return roundUpToTen(Math.max(75, km * 15));
}

export function describeRutaTariff(kmRaw: number): string {
  const km = Math.max(0.1, Number(kmRaw.toFixed(1)));
  if (km <= 2.0) return "Tarifa km 1–2";
  if (km <= 3.0) return "Tarifa km 3";
  if (km <= 4.0) return "Tarifa km 4";
  return "$15/km · redondeo ↑";
}

export async function calcOsrm(a: Pt, b: Pt) {
  try {
    const rt = (await (await fetch(`${P}${OS}/route/v1/driving/${a.lng},${a.lat};${b.lng},${b.lat}?overview=full&geometries=geojson`)).json())?.routes?.[0];
    if (!rt) throw 0;
    const km = Number((rt.distance / 1000).toFixed(1));
    return { km, min: Math.max(1, Math.round(rt.duration / 60)), mxn: calcRutaFare(km), pts: rt.geometry.coordinates.map((c: [number, number]) => [c[1], c[0]]) };
  } catch {
    const km = Number(distKm(a.lat, a.lng, b.lat, b.lng).toFixed(1));
    return { km, min: Math.max(2, Math.round(km * 2.5)), mxn: calcRutaFare(km), pts: [[a.lat, a.lng], [b.lat, b.lng]] };
  }
    }
