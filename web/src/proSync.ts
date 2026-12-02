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

export interface Pt { lat: number; lng: number; label: string }
export interface Hit { name: string; city?: string; lat: number; lng: number }
export interface Msg { sender: string; text: string }

export const H = "https:" + "//";
export const LIVE = `${H}ntfy.sh/ruta_puebla_realtime_v28_7d9e4b2a`;

export function notifyDevice(title: string, body: string) {
  try {
    const C = window.AudioContext || (window as any).webkitAudioContext;
    if (C) {
      const c = new C(), o = c.createOscillator(), g = c.createGain();
      o.frequency.setValueAtTime(659.25, c.currentTime);
      o.frequency.setValueAtTime(880, c.currentTime + 0.13);
      g.gain.setValueAtTime(0.09, c.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.4);
      o.connect(g); g.connect(c.destination); o.start(); o.stop(c.currentTime + 0.42);
    }
  } catch {}
  try { navigator.vibrate?.([160, 80, 200]); } catch {}
  try { window.RutaNative?.notify?.(title, body); } catch {}
  try { if ("Notification" in window && Notification.permission === "granted") new Notification(title, { body }); } catch {}
}

export async function revGeo(lat: number, lng: number): Promise<string> {
  try {
    const d = await (await fetch(`${H}photon.komoot.io/reverse?lat=${lat}&lon=${lng}`)).json();
    const p = d?.features?.[0]?.properties;
    return [p?.name || p?.street, p?.city || p?.state].filter(Boolean).join(", ") || `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
  } catch { return `${lat.toFixed(4)}, ${lng.toFixed(4)}`; }
}

export async function searchPhoton(q: string, origin: Pt): Promise<Hit[]> {
  if (q.trim().length < 2) return [];
  try {
    const d = await (await fetch(`${H}photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=5&lat=${origin.lat}&lon=${origin.lng}`)).json();
    return (d?.features || []).map((f: any) => ({ name: f.properties?.name || f.properties?.street || "Destino", city: f.properties?.city || f.properties?.state, lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0] }));
  } catch { return []; }
}

export async function calcOsrm(a: Pt, b: Pt) {
  try {
    const rt = (await (await fetch(`${H}router.project-osrm.org/route/v1/driving/${a.lng},${a.lat};${b.lng},${b.lat}?overview=full&geometries=geojson`)).json())?.routes?.[0];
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

export const postRide = (patch: any) => fetch(LIVE, { method: "POST", body: JSON.stringify(patch) }).catch(() => {});

export function subscribeLive(myId: string, isOnline: () => boolean, onRide: (r: any) => void, onAlert: (ic: string, t: string, b: string) => void, onPassDone: () => void) {
  let lastSig = "";
  const handle = (raw: string, live: boolean) => {
    try {
      const e = JSON.parse(raw);
      if (e.event && e.event !== "message") return;
      const d = typeof e.message === "string" ? JSON.parse(e.message) : e;
      if (!d?.id || !d?.status) return;
      const mc = Array.isArray(d.msgs) ? d.msgs.length : 0;
      const sig = `${d.id}:${d.status}:${mc}`;
      onRide(d);
      if (!live) { lastSig = sig; return; }
      if (lastSig === sig) return;
      const prev = lastSig; lastSig = sig;
      const isP = d.pId === myId, isD = d.dId === myId;
      if (prev.startsWith(`${d.id}:${d.status}:`) && mc > 0) {
        const lm: Msg = d.msgs[mc - 1];
        if (lm && lm.sender !== myId && (isP || isD)) onAlert("💬", isP ? "Mensaje del conductor" : "Mensaje del pasajero", lm.text);
        return;
      }
      if (d.status === "searching") {
        if (isP) onAlert("📡", "Solicitud enviada", `Buscando conductor cercano ($${d.price} MXN)`);
        else if (isOnline()) onAlert("🚕", `Nueva solicitud · $${d.price} MXN`, `${d.pickup} → ${d.dest}`);
      } else if (d.status === "accepted") {
        if (isP) onAlert("🚘", "¡Conductor asignado!", `Va en camino por ti · Tu PIN es ${d.pin}`);
        else if (isD) onAlert("✅", "Viaje aceptado", `Recoger pasajero en: ${d.pickup}`);
      } else if (d.status === "started") {
        if (isP) onAlert("🛣️", "¡Viaje iniciado!", `PIN confirmado · En ruta a ${d.dest}`);
        else if (isD) onAlert("🧭", "Trayecto en curso", `Destino: ${d.dest}`);
      } else if (d.status === "completed") {
        if (isP) { onAlert("🏁", "¡Llegaste a tu destino!", `Total: $${d.price} MXN · Gracias por viajar en RUTA`); onPassDone(); }
        else if (isD) onAlert("💰", `¡Viaje cobrado! +$${d.price} MXN`, "Tus ganancias de hoy se actualizaron");
      } else if (d.status === "cancelled" && (isP || isD)) {
        onAlert("⚠️", "Viaje cancelado", "La solicitud actual fue cancelada");
        if (isP) onPassDone();
      }
    } catch {}
  };
  const poll = (lv: boolean) => fetch(`${LIVE}/json?poll=1&since=35m`).then((r) => r.text()).then((t) => t.trim().split(String.fromCharCode(10)).forEach((ln) => handle(ln, lv))).catch(() => {});
  void poll(false);
  const es = new EventSource(`${LIVE}/sse`);
  es.onmessage = (ev) => handle(ev.data, true);
  const iv = window.setInterval(() => void poll(true), 6000);
  return () => { es.close(); window.clearInterval(iv); };
}
