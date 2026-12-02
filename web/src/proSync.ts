import { LIVE } from "./proTypes";
import type { Ride, UserProfile } from "./proTypes";

export * from "./proTypes";

export const postRide = (ride: Ride) =>
  fetch(LIVE, { method: "POST", body: JSON.stringify({ ...ride, updatedAt: Date.now() }) }).catch(() => {});

export function subscribeMultiLive(
  getUser: () => UserProfile | null,
  isDriverOnline: () => boolean,
  onRidesUpdate: (updater: (prev: Record<string, Ride>) => Record<string, Ride>) => void,
  onToast: (ic: string, t: string, b: string) => void
) {
  const seenEnvs = new Set<string>();
  const seenStates = new Set<string>();
  try {
    const raw = sessionStorage.getItem("ruta_v29_seen");
    if (raw) (JSON.parse(raw) as string[]).forEach((k) => seenStates.add(k));
  } catch {}
  const markState = (k: string) => {
    seenStates.add(k);
    try { sessionStorage.setItem("ruta_v29_seen", JSON.stringify(Array.from(seenStates).slice(-250))); } catch {}
  };

  let lastTs = Math.floor(Date.now() / 1000) - 2400;

  const handleLine = (line: string, isLive: boolean) => {
    if (!line.trim()) return;
    try {
      const env = JSON.parse(line);
      if (env.event && env.event !== "message") return;
      if (env.id) { if (seenEnvs.has(env.id)) return; seenEnvs.add(env.id); }
      if (typeof env.time === "number" && env.time > lastTs) lastTs = env.time;
      const r: Ride = typeof env.message === "string" ? JSON.parse(env.message) : env;
      if (!r?.id || !r?.status) return;

      const mc = Array.isArray(r.msgs) ? r.msgs.length : 0;
      const stateKey = `${r.id}:${r.status}:${mc}`;
      onRidesUpdate((prev) => {
        const old = prev[r.id];
        if (old && old.updatedAt > (r.updatedAt || 0)) return prev;
        return { ...prev, [r.id]: r };
      });

      if (!isLive || seenStates.has(stateKey)) { markState(stateKey); return; }
      const hadSameStatus = Array.from(seenStates).some((k) => k.startsWith(`${r.id}:${r.status}:`));
      markState(stateKey);

      const u = getUser();
      if (!u) return;

      if (hadSameStatus && mc > 0) {
        const lm = r.msgs[mc - 1];
        if (u.role === "passenger" && r.passengerId === u.id && lm.role === "driver") onToast("💬", r.driverName || "Conductor", lm.text);
        else if (u.role === "driver" && r.driverId === u.id && lm.role === "passenger") onToast("💬", r.passengerName, lm.text);
        return;
      }

      if (u.role === "passenger") {
        if (r.passengerId !== u.id) return;
        if (r.status === "accepted") onToast("🚘", `${r.driverName || "Conductor"} aceptó tu viaje`, `${r.vehicle || "Unidad"} (${r.plates || "RUTA"}) · PIN ${r.pin}`);
        else if (r.status === "arrived") onToast("📍", "Tu conductor ya llegó", `Sal al punto de partida · PIN ${r.pin}`);
        else if (r.status === "started") onToast("🛣️", "Viaje iniciado", `En ruta hacia ${r.dest}`);
        else if (r.status === "completed") onToast("🏁", "¡Llegaste a tu destino!", `Total: $${r.price} MXN`);
        else if (r.status === "cancelled" && r.cancelledBy === "driver") onToast("⚠️", "El conductor canceló", "Puedes pedir otra unidad");
      } else if (u.role === "driver" && isDriverOnline()) {
        if (r.status === "searching") onToast("🚕", `Nueva solicitud · $${r.price} MXN`, `${r.passengerName}: ${r.pickup} → ${r.dest}`);
        else if (r.driverId === u.id && r.status === "cancelled" && r.cancelledBy === "passenger") onToast("⚠️", "Solicitud cancelada", `${r.passengerName} canceló el viaje`);
      }
    } catch {}
  };

  fetch(`${LIVE}/json?poll=1&since=40m`).then((r) => r.text()).then((t) => t.split(String.fromCharCode(10)).forEach((ln) => handleLine(ln, false))).catch(() => {});
  const es = new EventSource(`${LIVE}/sse`);
  es.onmessage = (ev) => handleLine(ev.data, true);
  const iv = window.setInterval(() => {
    fetch(`${LIVE}/json?poll=1&since=${Math.max(0, lastTs - 1)}`).then((r) => r.text()).then((t) => t.split(String.fromCharCode(10)).forEach((ln) => handleLine(ln, true))).catch(() => {});
  }, 8000);

  return () => { es.close(); window.clearInterval(iv); };
}
