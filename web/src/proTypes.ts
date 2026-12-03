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
  }
}

export type NavApp = "waze" | "gmaps";
export type ApprovalStatus = "pending" | "approved" | "rejected";
export interface UserProfile { id: string; role: "passenger" | "driver"; name: string; phone: string; vehicle?: string; plates?: string; navApp?: NavApp; approvalStatus?: ApprovalStatus; approvalProof?: string; decidedAt?: number }
export interface DriverRecord { id: string; name: string; phone: string; vehicle: string; plates: string; navApp: NavApp; status: ApprovalStatus; proof?: string; decidedAt?: number; updatedAt: number }
export interface Pt { lat: number; lng: number; label: string }
export interface Hit { name: string; sub: string; lat: number; lng: number }
export interface Msg { id: string; role: "passenger" | "driver"; name: string; text: string }
export interface Ride {
  id: string; status: "searching" | "accepted" | "arrived" | "started" | "completed" | "cancelled";
  pin: string; passengerId: string; passengerName: string; passengerPhone: string;
  pickup: string; pickupLat: number; pickupLng: number; dest: string; destLat: number; destLng: number;
  km: number; min: number; price: number;
  driverId?: string; driverName?: string; driverPhone?: string; vehicle?: string; plates?: string;
  cancelledBy?: "passenger" | "driver"; msgs: Msg[]; updatedAt: number;
}

const P = ["https:", ""].join("/") + "/";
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
export const wazeUrl = (lat: number, lng: number) => `${P}${WZ}/ul?ll=${lat}%2C${lng}&navigate=yes`;
export const gmapsUrl = (lat: number, lng: number) => `${P}${GM}/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`;

const EXPECTED_K2 = "d42db369ce196118cedf268e414a4f67b58811aa59f50f63e9b38322fb05e564";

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

export async function revGeo(lat: number, lng: number): Promise<string> {
  try {
    const d = await (await fetch(`${P}${AG}/arcgis/rest/services/World/GeocodeServer/reverseGeocode?location=${lng},${lat}&outSR=4326&forStorage=false&f=json`)).json();
    const a = d?.address, lbl = [a?.Address || a?.PlaceName, a?.Neighborhood || a?.City].filter(Boolean).join(", ");
    if (lbl) return lbl;
  } catch {}
  try {
    const d = await (await fetch(`${P}${PH}/reverse?lat=${lat}&lon=${lng}`)).json();
    const p = d?.features?.[0]?.properties, lbl = [p?.name || p?.street, p?.city || p?.state].filter(Boolean).join(", ");
    if (lbl) return lbl;
  } catch {}
  return `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
}

export async function searchAddresses(q: string, bias: Pt): Promise<Hit[]> {
  const clean = q.trim(); if (clean.length < 2) return [];
  try {
    const u = `${P}${AG}/arcgis/rest/services/World/GeocodeServer/findAddressCandidates?SingleLine=${encodeURIComponent(clean)}&location=${bias.lng},${bias.lat}&countryCode=MEX&outSr=4326&forStorage=false&outFields=PlaceName,Place_addr&maxLocations=6&f=json`;
    const cands = ((await (await fetch(u)).json())?.candidates || []).filter((c: any) => c?.location);
    if (cands.length > 0) return cands.map((c: any) => { const full = String(c.attributes?.Place_addr || c.address || clean); return { name: String(c.attributes?.PlaceName || full.split(",")[0] || clean), sub: full, lat: Number(c.location.y), lng: Number(c.location.x) }; });
  } catch {}
  try {
    const arr = await (await fetch(`${P}${NM}/search?format=jsonv2&countrycodes=mx&limit=6&q=${encodeURIComponent(clean)}`)).json();
    if (Array.isArray(arr) && arr.length > 0) return arr.map((it: any) => ({ name: String(it.name || String(it.display_name || clean).split(",")[0]), sub: String(it.display_name || ""), lat: Number(it.lat), lng: Number(it.lon) }));
  } catch {}
  try {
    const fs = (await (await fetch(`${P}${PH}/api/?q=${encodeURIComponent(clean)}&limit=5&lat=${bias.lat}&lon=${bias.lng}`)).json())?.features || [];
    return fs.map((f: any) => ({ name: f.properties?.name || f.properties?.street || clean, sub: [f.properties?.street, f.properties?.city].filter(Boolean).join(", "), lat: Number(f.geometry.coordinates[1]), lng: Number(f.geometry.coordinates[0]) }));
  } catch { return []; }
}

export async function calcOsrm(a: Pt, b: Pt) {
  try {
    const rt = (await (await fetch(`${P}${OS}/route/v1/driving/${a.lng},${a.lat};${b.lng},${b.lat}?overview=full&geometries=geojson`)).json())?.routes?.[0];
    if (!rt) throw 0;
    const km = rt.distance / 1000;
    return { km: Number(km.toFixed(1)), min: Math.max(1, Math.round(rt.duration / 60)), mxn: Math.max(30, Math.round(km * 15)), pts: rt.geometry.coordinates.map((c: [number, number]) => [c[1], c[0]]) };
  } catch {
    const r = (d: number) => (d * Math.PI) / 180;
    const x = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
    const km = 6371 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
    return { km: Number(km.toFixed(1)), min: Math.max(2, Math.round(km * 2.5)), mxn: Math.max(30, Math.round(km * 15)), pts: [[a.lat, a.lng], [b.lat, b.lng]] };
  }
}
