import { useEffect, useRef, useState } from "react";
import { AdminPanel, PendingDriverCard } from "./AdminPanel";
import { AuthView } from "./AuthView";
import { PassengerView } from "./PassengerView";
import { ProDriverView } from "./ProDriverView";
import { calcOsrm, notifyHardware, postDriverRecord, revGeo, subscribeDriverApprovals, subscribeMultiLive, TILE_HOST } from "./proSync";
import type { ApprovalStatus, DriverRecord, NavApp, Pt, Ride, UserProfile } from "./proTypes";

export function App() {
  const mapEl = useRef<HTMLDivElement | null>(null), mapRef = useRef<any>(null), lyr = useRef<any>({});
  const [savedUsers, setSavedUsers] = useState<UserProfile[]>(() => { try { return JSON.parse(localStorage.getItem("ruta_v29_users") || "[]"); } catch { return []; } });
  const [user, setUser] = useState<UserProfile | null>(() => { try { return JSON.parse(localStorage.getItem("ruta_v29_active_user") || "null"); } catch { return null; } });
  const [adminProof, setAdminProof] = useState<string | null>(() => { try { return sessionStorage.getItem("ruta_v30_admin"); } catch { return null; } });
  const [drivers, setDrivers] = useState<Record<string, DriverRecord>>(() => { try { return JSON.parse(localStorage.getItem("ruta_v30_drv_registry") || "{}"); } catch { return {}; } });

  const userRef = useRef<UserProfile | null>(user), adminRef = useRef<boolean>(Boolean(adminProof));
  useEffect(() => { userRef.current = user; }, [user]);
  useEffect(() => { adminRef.current = Boolean(adminProof); }, [adminProof]);

  const [online, setOnline] = useState(true), onlineRef = useRef(true);
  useEffect(() => { onlineRef.current = online; }, [online]);

  const [origin, setOrigin] = useState<Pt>({ lat: 19.0414, lng: -98.2063, label: "Detectando ubicación GPS…" });
  const [dest, setDest] = useState<Pt | null>(null);
  const [quote, setQuote] = useState<{ km: number; min: number; mxn: number } | null>(null);
  const [rides, setRides] = useState<Record<string, Ride>>({});
  const [ignoredIds, setIgnoredIds] = useState<string[]>([]);
  const [toast, setToast] = useState<{ ic: string; t: string; b: string } | null>(null);
  const toastTm = useRef<number | null>(null);

  const todayKey = new Date().toISOString().slice(0, 10);
  const earnKey = user ? `ruta_v29_earn_${user.id}_${todayKey}` : "ruta_v29_earn";
  const [earnings, setEarnings] = useState(0);
  useEffect(() => { try { setEarnings(Number(localStorage.getItem(earnKey) || "0")); } catch { setEarnings(0); } }, [earnKey]);

  const showToast = (ic: string, t: string, b: string) => {
    setToast({ ic, t, b });
    if (toastTm.current) window.clearTimeout(toastTm.current);
    toastTm.current = window.setTimeout(() => setToast(null), 4000);
    notifyHardware(t, b);
  };

  const selectUser = (u: UserProfile) => {
    setUser(u);
    const next = [u, ...savedUsers.filter((x) => x.id !== u.id)].slice(0, 8);
    setSavedUsers(next);
    try { localStorage.setItem("ruta_v29_users", JSON.stringify(next)); localStorage.setItem("ruta_v29_active_user", JSON.stringify(u)); } catch {}
  };

  useEffect(() => {
    if (!user || user.role !== "driver") return;
    const rec = drivers[user.id];
    if (rec && (rec.status !== user.approvalStatus || rec.decidedAt !== user.decidedAt)) selectUser({ ...user, approvalStatus: rec.status, approvalProof: rec.proof, decidedAt: rec.decidedAt });
    else if (!rec && (!user.approvalStatus || user.approvalStatus === "pending")) void postDriverRecord({ id: user.id, name: user.name, phone: user.phone, vehicle: user.vehicle || "Unidad", plates: user.plates || "PUE", navApp: user.navApp || "waze", status: "pending", updatedAt: Date.now() });
  }, [drivers, user?.id]);

  const locateGps = () => {
    if ("Notification" in window && Notification.permission === "default") Notification.requestPermission().catch(() => {});
    navigator.geolocation?.getCurrentPosition(async (p) => { const { latitude: lat, longitude: lng } = p.coords; mapRef.current?.setView([lat, lng], 15); setOrigin({ lat, lng, label: await revGeo(lat, lng) }); }, () => undefined, { enableHighAccuracy: true, timeout: 7000, maximumAge: 30000 });
  };

  useEffect(() => subscribeMultiLive(() => userRef.current, () => onlineRef.current, setRides, showToast), []);
  useEffect(() => subscribeDriverApprovals(() => ({ user: userRef.current, isAdmin: adminRef.current }), setDrivers, showToast), []);

  const isApprovedDriver = user?.role === "driver" && user.approvalStatus === "approved";
  const showMap = Boolean(user && !adminProof && (user.role === "passenger" || isApprovedDriver));

  const myPassRide = user?.role === "passenger" ? Object.values(rides).filter((r) => r.passengerId === user.id && ["searching", "accepted", "arrived", "started"].includes(r.status)).sort((a, b) => b.updatedAt - a.updatedAt)[0] || null : null;
  const myDrvRide = isApprovedDriver ? Object.values(rides).filter((r) => r.driverId === user!.id && ["accepted", "arrived", "started"].includes(r.status)).sort((a, b) => b.updatedAt - a.updatedAt)[0] || null : null;
  const openRides = isApprovedDriver ? Object.values(rides).filter((r) => r.status === "searching" && Date.now() - (r.updatedAt || 0) < 35 * 60 * 1000 && !ignoredIds.includes(r.id)).sort((a, b) => b.updatedAt - a.updatedAt) : [];

  useEffect(() => {
    const L = (window as any).L;
    if (!L || !mapEl.current || !showMap) { if (mapRef.current && !showMap) { mapRef.current.remove(); mapRef.current = null; lyr.current = {}; } return; }
    if (mapRef.current) return;
    const map = L.map(mapEl.current, { zoomControl: false, attributionControl: false }).setView([origin.lat, origin.lng], 15);
    L.tileLayer(`${TILE_HOST}/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}`, { maxZoom: 19 }).addTo(map);
    map.on("click", async (e: any) => { if (userRef.current?.role === "passenger") setDest({ lat: e.latlng.lat, lng: e.latlng.lng, label: await revGeo(e.latlng.lat, e.latlng.lng) }); });
    mapRef.current = map; locateGps();
    (window as any).__onRutaNativeLocation = async (lat: number, lng: number) => { const lbl = await revGeo(lat, lng); setOrigin((prev) => (prev.label.startsWith("Detectando") ? { lat, lng, label: lbl } : prev)); };
    return () => { map.remove(); mapRef.current = null; lyr.current = {}; };
  }, [showMap]);

  const shown = myPassRide || myDrvRide || openRides[0] || null;
  const mOrig = shown ? { lat: shown.pickupLat, lng: shown.pickupLng, label: shown.pickup } : origin;
  const mDest = shown ? { lat: shown.destLat, lng: shown.destLng, label: shown.dest } : dest;

  useEffect(() => {
    const L = (window as any).L, map = mapRef.current; if (!L || !map || !showMap) return;
    if (lyr.current.o) map.removeLayer(lyr.current.o);
    lyr.current.o = L.marker([mOrig.lat, mOrig.lng], { icon: L.divIcon({ className: "", html: '<div class="pinOrig"></div>', iconSize: [20, 20], iconAnchor: [10, 10] }) }).addTo(map);
    if (!mDest) { ["d", "out", "inn"].forEach((k) => { if (lyr.current[k]) { map.removeLayer(lyr.current[k]); lyr.current[k] = null; } }); setQuote(null); return; }
    if (lyr.current.d) map.removeLayer(lyr.current.d);
    lyr.current.d = L.marker([mDest.lat, mDest.lng], { icon: L.divIcon({ className: "", html: '<div class="pinDest"></div>', iconSize: [20, 20], iconAnchor: [10, 10] }) }).addTo(map);
    void calcOsrm(mOrig, mDest).then((res) => {
      if (!mapRef.current) return;
      ["out", "inn"].forEach((k) => lyr.current[k] && map.removeLayer(lyr.current[k]));
      lyr.current.out = L.polyline(res.pts, { color: "#0f172a", weight: 6, opacity: 0.9 }).addTo(map);
      lyr.current.inn = L.polyline(res.pts, { color: "#10b981", weight: 3, opacity: 1 }).addTo(map);
      map.fitBounds(lyr.current.out.getBounds(), { padding: [24, 24] });
      if (!shown) setQuote({ km: res.km, min: res.min, mxn: res.mxn });
    });
  }, [mOrig.lat, mOrig.lng, mDest?.lat, mDest?.lng, showMap]);

  return (
    <div className="appPage">
      {toast && <div className="toastCard" role="status" aria-live="polite"><div className="toastIcon">{toast.ic}</div><div className="toastText"><b>{toast.t}</b><span>{toast.b}</span></div><button type="button" className="toastClose" onClick={() => setToast(null)}>✕</button></div>}
      <header className="topBar">
        <div className="brandRow">
          <div className="brandLogo">R</div>
          <div className="userMeta">
            <div className="userName">{adminProof ? "Administrador RUTA" : user ? user.name : "RUTA Movilidad"}</div>
            <div className="userSub">{adminProof ? "Control y Aprobación de Conductores" : user ? (user.role === "driver" ? (isApprovedDriver ? `Conductor Aprobado · ${user.plates}` : "Conductor · En espera de aprobación") : `Pasajero · Tel. ${user.phone}`) : "Pasajeros · Conductores · Admin"}</div>
          </div>
        </div>
        {(user || adminProof) && <button type="button" className="ghostBtn" onClick={() => { setAdminProof(null); setUser(null); try { sessionStorage.removeItem("ruta_v30_admin"); localStorage.removeItem("ruta_v29_active_user"); } catch {} }}>{adminProof ? "Salir de Admin" : "Cambiar cuenta"}</button>}
      </header>

      {adminProof ? (
        <AdminPanel adminProof={adminProof} drivers={drivers} activeRidesCount={Object.values(rides).length} onDecide={(rec: DriverRecord, st: ApprovalStatus) => {
          setDrivers((prev) => { const nx = { ...prev, [rec.id]: rec }; try { localStorage.setItem("ruta_v30_drv_registry", JSON.stringify(nx)); } catch {} return nx; });
          void postDriverRecord(rec);
          showToast(st === "approved" ? "✅" : "🚫", st === "approved" ? `Conductor aprobado: ${rec.name}` : `Conductor bloqueado: ${rec.name}`, `${rec.vehicle} (${rec.plates})`);
        }} />
      ) : !user ? (
        <AuthView savedUsers={savedUsers} driversRegistry={drivers} onSelectUser={selectUser} onAdminUnlock={(p) => { setAdminProof(p); try { sessionStorage.setItem("ruta_v30_admin", p); } catch {} }} />
      ) : user.role === "driver" && !isApprovedDriver ? (
        <PendingDriverCard user={user} onResend={() => { void postDriverRecord({ id: user.id, name: user.name, phone: user.phone, vehicle: user.vehicle || "Unidad", plates: user.plates || "PUE", navApp: user.navApp || "waze", status: "pending", updatedAt: Date.now() }); showToast("📨", "Solicitud reenviada", "El administrador recibirá tu aviso"); }} />
      ) : (
        <>
          <div className="mapCard">
            <div ref={mapEl} className="mapCanvas" />
            {user.role === "passenger" && !myPassRide && <div className="mapHintChip">Toca el mapa o escribe dirección</div>}
            <button type="button" className="mapGpsChip" onClick={locateGps}>📍 Mi GPS</button>
          </div>
          {user.role === "passenger"
            ? <PassengerView user={user} origin={origin} onSetOrigin={(p) => { setOrigin(p); mapRef.current?.setView([p.lat, p.lng], 16); }} onLocateGps={locateGps} dest={dest} onSetDest={setDest} quote={quote} activeRide={myPassRide} onCreatedRide={(r) => setRides((prev) => ({ ...prev, [r.id]: r }))} />
            : <ProDriverView user={user} onUpdateNav={(nav: NavApp) => selectUser({ ...user, navApp: nav })} online={online} onToggleOnline={() => setOnline((v) => !v)} earnings={earnings} onAddEarn={(amt) => setEarnings((e) => { const n = e + amt; try { localStorage.setItem(earnKey, String(n)); } catch {} return n; })} openRides={openRides} activeRide={myDrvRide} onIgnore={(id) => setIgnoredIds((p) => [...p, id])} onToast={showToast} />}
        </>
      )}
    </div>
  );
}

export default App;
import { ProDriverView } from "./ProDriverView";
import { calcOsrm, notifyHardware, revGeo, subscribeMultiLive, TILE_HOST } from "./proSync";
import type { NavApp, Pt, Ride, UserProfile } from "./proTypes";

export function App() {
  const mapEl = useRef<HTMLDivElement | null>(null), mapRef = useRef<any>(null), lyr = useRef<any>({});
  const [savedUsers, setSavedUsers] = useState<UserProfile[]>(() => { try { return JSON.parse(localStorage.getItem("ruta_v29_users") || "[]"); } catch { return []; } });
  const [user, setUser] = useState<UserProfile | null>(() => { try { return JSON.parse(localStorage.getItem("ruta_v29_active_user") || "null"); } catch { return null; } });
  const userRef = useRef<UserProfile | null>(user);
  useEffect(() => { userRef.current = user; }, [user]);

  const [online, setOnline] = useState(true), onlineRef = useRef(true);
  useEffect(() => { onlineRef.current = online; }, [online]);

  const [origin, setOrigin] = useState<Pt>({ lat: 19.0414, lng: -98.2063, label: "Detectando ubicación GPS…" });
  const [dest, setDest] = useState<Pt | null>(null);
  const [quote, setQuote] = useState<{ km: number; min: number; mxn: number } | null>(null);
  const [rides, setRides] = useState<Record<string, Ride>>({});
  const [ignoredIds, setIgnoredIds] = useState<string[]>([]);
  const [toast, setToast] = useState<{ ic: string; t: string; b: string } | null>(null);
  const toastTm = useRef<number | null>(null);

  const todayKey = new Date().toISOString().slice(0, 10);
  const earnKey = user ? `ruta_v29_earn_${user.id}_${todayKey}` : "ruta_v29_earn";
  const [earnings, setEarnings] = useState(0);
  useEffect(() => { try { setEarnings(Number(localStorage.getItem(earnKey) || "0")); } catch { setEarnings(0); } }, [earnKey]);

  const showToast = (ic: string, t: string, b: string) => {
    setToast({ ic, t, b });
    if (toastTm.current) window.clearTimeout(toastTm.current);
    toastTm.current = window.setTimeout(() => setToast(null), 4000);
    notifyHardware(t, b);
  };

  const selectUser = (u: UserProfile) => {
    setUser(u);
    const next = [u, ...savedUsers.filter((x) => x.id !== u.id)].slice(0, 8);
    setSavedUsers(next);
    try { localStorage.setItem("ruta_v29_users", JSON.stringify(next)); localStorage.setItem("ruta_v29_active_user", JSON.stringify(u)); } catch {}
  };

  const locateGps = () => {
    if ("Notification" in window && Notification.permission === "default") Notification.requestPermission().catch(() => {});
    navigator.geolocation?.getCurrentPosition(async (p) => { const { latitude: lat, longitude: lng } = p.coords; mapRef.current?.setView([lat, lng], 15); setOrigin({ lat, lng, label: await revGeo(lat, lng) }); }, () => undefined, { enableHighAccuracy: true, timeout: 7000, maximumAge: 30000 });
  };

  useEffect(() => subscribeMultiLive(() => userRef.current, () => onlineRef.current, setRides, showToast), []);

  const myPassRide = user?.role === "passenger" ? Object.values(rides).filter((r) => r.passengerId === user.id && ["searching", "accepted", "arrived", "started"].includes(r.status)).sort((a, b) => b.updatedAt - a.updatedAt)[0] || null : null;
  const myDrvRide = user?.role === "driver" ? Object.values(rides).filter((r) => r.driverId === user.id && ["accepted", "arrived", "started"].includes(r.status)).sort((a, b) => b.updatedAt - a.updatedAt)[0] || null : null;
  const openRides = user?.role === "driver" ? Object.values(rides).filter((r) => r.status === "searching" && Date.now() - (r.updatedAt || 0) < 35 * 60 * 1000 && !ignoredIds.includes(r.id)).sort((a, b) => b.updatedAt - a.updatedAt) : [];

  useEffect(() => {
    const L = (window as any).L;
    if (!L || !mapEl.current || mapRef.current || !user) return;
    const map = L.map(mapEl.current, { zoomControl: false, attributionControl: false }).setView([origin.lat, origin.lng], 15);
    L.tileLayer(`${TILE_HOST}/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}`, { maxZoom: 19 }).addTo(map);
    map.on("click", async (e: any) => { if (userRef.current?.role === "passenger") setDest({ lat: e.latlng.lat, lng: e.latlng.lng, label: await revGeo(e.latlng.lat, e.latlng.lng) }); });
    mapRef.current = map; locateGps();
    (window as any).__onRutaNativeLocation = async (lat: number, lng: number) => { const lbl = await revGeo(lat, lng); setOrigin((prev) => (prev.label.startsWith("Detectando") ? { lat, lng, label: lbl } : prev)); };
    return () => { map.remove(); mapRef.current = null; lyr.current = {}; };
  }, [Boolean(user)]);

  const shown = myPassRide || myDrvRide || openRides[0] || null;
  const mOrig = shown ? { lat: shown.pickupLat, lng: shown.pickupLng, label: shown.pickup } : origin;
  const mDest = shown ? { lat: shown.destLat, lng: shown.destLng, label: shown.dest } : dest;

  useEffect(() => {
    const L = (window as any).L, map = mapRef.current; if (!L || !map) return;
    if (lyr.current.o) map.removeLayer(lyr.current.o);
    lyr.current.o = L.marker([mOrig.lat, mOrig.lng], { icon: L.divIcon({ className: "", html: '<div class="pinOrig"></div>', iconSize: [20, 20], iconAnchor: [10, 10] }) }).addTo(map);
    if (!mDest) { ["d", "out", "inn"].forEach((k) => { if (lyr.current[k]) { map.removeLayer(lyr.current[k]); lyr.current[k] = null; } }); setQuote(null); return; }
    if (lyr.current.d) map.removeLayer(lyr.current.d);
    lyr.current.d = L.marker([mDest.lat, mDest.lng], { icon: L.divIcon({ className: "", html: '<div class="pinDest"></div>', iconSize: [20, 20], iconAnchor: [10, 10] }) }).addTo(map);
    void calcOsrm(mOrig, mDest).then((res) => {
      if (!mapRef.current) return;
      ["out", "inn"].forEach((k) => lyr.current[k] && map.removeLayer(lyr.current[k]));
      lyr.current.out = L.polyline(res.pts, { color: "#0f172a", weight: 6, opacity: 0.9 }).addTo(map);
      lyr.current.inn = L.polyline(res.pts, { color: "#10b981", weight: 3, opacity: 1 }).addTo(map);
      map.fitBounds(lyr.current.out.getBounds(), { padding: [24, 24] });
      if (!shown) setQuote({ km: res.km, min: res.min, mxn: res.mxn });
    });
  }, [mOrig.lat, mOrig.lng, mDest?.lat, mDest?.lng, Boolean(user)]);

  return (
    <div className="appPage">
      {toast && <div className="toastCard" role="status" aria-live="polite"><div className="toastIcon">{toast.ic}</div><div className="toastText"><b>{toast.t}</b><span>{toast.b}</span></div><button type="button" className="toastClose" onClick={() => setToast(null)}>✕</button></div>}
      <header className="topBar">
        <div className="brandRow">
          <div className="brandLogo">R</div>
          <div className="userMeta">
            <div className="userName">{user ? user.name : "RUTA Movilidad"}</div>
            <div className="userSub">{user ? (user.role === "driver" ? `Conductor · ${user.vehicle} (${user.plates})` : `Pasajero · Tel. ${user.phone}`) : "Plataforma Multi-Usuario"}</div>
          </div>
        </div>
        {user && <button type="button" className="ghostBtn" onClick={() => { setUser(null); try { localStorage.removeItem("ruta_v29_active_user"); } catch {} }}>Cambiar cuenta</button>}
      </header>
      {!user ? <AuthView savedUsers={savedUsers} onSelectUser={selectUser} /> : (
        <>
          <div className="mapCard">
            <div ref={mapEl} className="mapCanvas" />
            {user.role === "passenger" && !myPassRide && <div className="mapHintChip">Toca el mapa o escribe dirección</div>}
            <button type="button" className="mapGpsChip" onClick={locateGps}>📍 Mi GPS</button>
          </div>
          {user.role === "passenger"
            ? <PassengerView user={user} origin={origin} onSetOrigin={(p) => { setOrigin(p); mapRef.current?.setView([p.lat, p.lng], 16); }} onLocateGps={locateGps} dest={dest} onSetDest={setDest} quote={quote} activeRide={myPassRide} onCreatedRide={(r) => setRides((prev) => ({ ...prev, [r.id]: r }))} />
            : <ProDriverView user={user} onUpdateNav={(nav: NavApp) => selectUser({ ...user, navApp: nav })} online={online} onToggleOnline={() => setOnline((v) => !v)} earnings={earnings} onAddEarn={(amt) => setEarnings((e) => { const n = e + amt; try { localStorage.setItem(earnKey, String(n)); } catch {} return n; })} openRides={openRides} activeRide={myDrvRide} onIgnore={(id) => setIgnoredIds((p) => [...p, id])} onToast={showToast} />}
        </>
      )}
    </div>
  );
}

export default App;
