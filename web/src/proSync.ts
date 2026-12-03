import { DRV_LIVE, LIVE, verifyAdminProof } from "./proTypes";
import type { DriverRecord, Ride, UserProfile } from "./proTypes";

export * from "./proTypes";

function safePostJson(topic: string, payload: object) {
  const copy: Record<string, any> = { ...(payload as Record<string, any>), updatedAt: Date.now() };
  if (Array.isArray(copy.msgs) && copy.msgs.length > 6) copy.msgs = copy.msgs.slice(-6);
  let body = JSON.stringify(copy);
  if (new TextEncoder().encode(body).length > 3850) {
    if (copy.passengerThumb && copy.passengerPhoto) delete copy.passengerThumb;
    body = JSON.stringify(copy);
  }
  if (new TextEncoder().encode(body).length > 3850) {
    if (copy.driverThumb && copy.driverPhoto) delete copy.driverThumb;
    if (copy.selfieThumb && copy.selfieUrl) delete copy.selfieThumb;
    body = JSON.stringify(copy);
  }
  return fetch(topic, { method: "POST", body }).catch(() => {});
}

export const postRide = (ride: Ride) => safePostJson(LIVE, ride);
export const postDriverRecord = (rec: DriverRecord) => safePostJson(DRV_LIVE, rec);

export function subscribeMultiLive(
  getUser: () => UserProfile | null,
  isDriverOnline: () => boolean,
  onRidesUpdate: (updater: (prev: Record<string, Ride>) => Record<string, Ride>) => void,
  onToast: (ic: string, t: string, b: string) => void
) {
  const seenEnvs = new Set<string>(), seenStates = new Set<string>();
  try { (JSON.parse(sessionStorage.getItem("ruta_v30_seen") || "[]") as string[]).forEach((k) => seenStates.add(k)); } catch {}
  const markState = (k: string) => {
    seenStates.add(k);
    try { sessionStorage.setItem("ruta_v30_seen", JSON.stringify(Array.from(seenStates).slice(-250))); } catch {}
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
      const mc = Array.isArray(r.msgs) ? r.msgs.length : 0, stateKey = `${r.id}:${r.status}:${mc}`;
      onRidesUpdate((prev) => (!prev[r.id] || (r.updatedAt || 0) >= (prev[r.id].updatedAt || 0) ? { ...prev, [r.id]: r } : prev));
      if (!isLive || seenStates.has(stateKey)) { markState(stateKey); return; }
      const hadSame = Array.from(seenStates).some((k) => k.startsWith(`${r.id}:${r.status}:`));
      markState(stateKey);
      const u = getUser();
      if (!u) return;
      const isApprovedDrv = u.role === "driver" && u.approvalStatus === "approved";

      if (hadSame && mc > 0) {
        const lm = r.msgs[mc - 1];
        if (u.role === "passenger" && r.passengerId === u.id && lm.role === "driver") onToast("💬", r.driverName || "Conductor", lm.text);
        else if (isApprovedDrv && r.driverId === u.id && lm.role === "passenger") onToast("💬", r.passengerName, lm.text);
        return;
      }

      if (u.role === "passenger") {
        if (r.passengerId !== u.id) return;
        if (r.status === "accepted") onToast("🚘", `${r.driverName || "Conductor"} aceptó tu viaje`, `${r.vehicle || "Unidad"} (${r.plates || "RUTA"}) · PIN ${r.pin}`);
        else if (r.status === "arrived") onToast("📍", "Tu conductor ya llegó", `Sal al punto de partida · PIN ${r.pin}`);
        else if (r.status === "started") onToast("🛣️", "Viaje iniciado", `En ruta hacia ${r.dest}`);
        else if (r.status === "completed") onToast("🏁", "¡Llegaste a tu destino!", `Total: $${r.price} MXN`);
        else if (r.status === "cancelled" && r.cancelledBy === "driver") onToast("⚠️", "El conductor canceló", "Puedes pedir otra unidad");
      } else if (isApprovedDrv && isDriverOnline()) {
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

export function subscribeDriverApprovals(
  getCtx: () => { user: UserProfile | null; isAdmin: boolean },
  onDriversUpdate: (updater: (prev: Record<string, DriverRecord>) => Record<string, DriverRecord>) => void,
  onToast: (ic: string, t: string, b: string) => void
) {
  const seenEnvs = new Set<string>(), seenDrvStates = new Set<string>();
  let lastTs = Math.floor(Date.now() / 1000) - 43000;

  const handleLine = async (line: string, isLive: boolean) => {
    if (!line.trim()) return;
    try {
      const env = JSON.parse(line);
      if (env.event && env.event !== "message") return;
      if (env.id) { if (seenEnvs.has(env.id)) return; seenEnvs.add(env.id); }
      if (typeof env.time === "number" && env.time > lastTs) lastTs = env.time;
      const d: DriverRecord = typeof env.message === "string" ? JSON.parse(env.message) : env;
      if (!d?.id || !d?.status) return;

      if (d.status === "approved" || d.status === "rejected") {
        if (!(await verifyAdminProof(d.proof))) return;
      }

      const sk = `${d.id}:${d.status}:${d.decidedAt || 0}:${d.selfieUrl || ""}`;
      onDriversUpdate((prev) => {
        const cur = prev[d.id];
        if (cur && (cur.decidedAt || 0) > (d.decidedAt || 0) && !d.isResubmit) {
          if (d.selfieUrl || d.idFrontUrl || d.idBackUrl) {
            const merged = { ...cur, selfieUrl: d.selfieUrl || cur.selfieUrl, selfieThumb: d.selfieThumb || cur.selfieThumb, idFrontUrl: d.idFrontUrl || cur.idFrontUrl, idBackUrl: d.idBackUrl || cur.idBackUrl };
            const nx = { ...prev, [d.id]: merged };
            try { localStorage.setItem("ruta_v30_drv_registry", JSON.stringify(nx)); } catch {}
            return nx;
          }
          return prev;
        }
        if (cur?.status === "approved" && d.status === "pending" && !d.isResubmit) {
          const merged = { ...cur, selfieUrl: d.selfieUrl || cur.selfieUrl, selfieThumb: d.selfieThumb || cur.selfieThumb, idFrontUrl: d.idFrontUrl || cur.idFrontUrl, idBackUrl: d.idBackUrl || cur.idBackUrl };
          const nx = { ...prev, [d.id]: merged };
          try { localStorage.setItem("ruta_v30_drv_registry", JSON.stringify(nx)); } catch {}
          return nx;
        }
        const merged: DriverRecord = {
          ...(cur || {}),
          ...d,
          selfieUrl: d.selfieUrl || cur?.selfieUrl,
          selfieThumb: d.selfieThumb || cur?.selfieThumb,
          idFrontUrl: d.idFrontUrl || cur?.idFrontUrl,
          idBackUrl: d.idBackUrl || cur?.idBackUrl
        };
        const next = { ...prev, [d.id]: merged };
        try { localStorage.setItem("ruta_v30_drv_registry", JSON.stringify(next)); } catch {}
        return next;
      });

      if (!isLive || seenDrvStates.has(sk)) { seenDrvStates.add(sk); return; }
      seenDrvStates.add(sk);
      const { user, isAdmin } = getCtx();
      if (isAdmin && d.status === "pending") {
        onToast("🪪", "Solicitud con documentos por validar", `${d.name} · ${d.vehicle} (${d.plates})`);
      } else if (user?.role === "driver" && user.id === d.id) {
        if (d.status === "approved") onToast("✅", "¡Documentos y cuenta aprobados!", "El administrador validó tu identidad para aceptar viajes");
        else if (d.status === "rejected") onToast("🚫", "Cuenta no autorizada", "Revisa tu selfie o identificación oficial y vuelve a enviar");
      }
    } catch {}
  };

  fetch(`${DRV_LIVE}/json?poll=1&since=all`).then((r) => r.text()).then((t) => t.split(String.fromCharCode(10)).forEach((ln) => void handleLine(ln, false))).catch(() => {});
  const es = new EventSource(`${DRV_LIVE}/sse`);
  es.onmessage = (ev) => void handleLine(ev.data, true);
  const iv = window.setInterval(() => {
    fetch(`${DRV_LIVE}/json?poll=1&since=${Math.max(0, lastTs - 1)}`).then((r) => r.text()).then((t) => t.split(String.fromCharCode(10)).forEach((ln) => void handleLine(ln, true))).catch(() => {});
  }, 8000);
  return () => { es.close(); window.clearInterval(iv); };
}
