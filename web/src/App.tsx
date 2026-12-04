import { useEffect, useRef, useState } from "react";
import { AdminPanel, PendingDriverCard } from "./AdminPanel";
import { AuthView } from "./AuthView";
import { Avatar, PhotoLightbox } from "./CameraBox";
import { PassengerView } from "./PassengerView";
import { ProDriverView } from "./ProDriverView";
import { calcOsrm, loadLocalDocs, makeMicroThumb, notifyHardware, postDriverRecord, revGeo, saveLocalDocs, subscribeDriverApprovals, subscribeMultiLive, TILE_HOST, uploadMedia } from "./proSync";
import type { ApprovalStatus, DriverRecord, NavApp, Pt, Ride, UserProfile } from "./proTypes";

const P = ["ht" + "tps:", ""].join("/") + "/";
const PUBLIC_APK_URL = P + ["pedro2213195743-del", "github", "io"].join(".") + "/RUTA-Web/RUTA-Movilidad.apk";

export function App() {
  const isNativeApp = Boolean(window.RutaNative);
  const mapEl = useRef<HTMLDivElement | null>(null), mapRef = useRef<any>(null), lyr = useRef<any>({});
  const [savedUsers, setSavedUsers] = useState<UserProfile[]>(() => { try { return JSON.parse(localStorage.getItem("ruta_v29_users") || "[]"); } catch { return []; } });
  const [user, setUser] = useState<UserProfile | null>(() => { try { return JSON.parse(localStorage.getItem("ruta_v29_active_user") || "null"); } catch { return null; } });
  const [editingDocs, setEditingDocs] = useState(false);
  const [adminProof, setAdminProof] = useState<string | null>(() => { try { return sessionStorage.getItem("ruta_v30_admin"); } catch { return null; } });
  const [drivers, setDrivers] = useState<Record<string, DriverRecord>>(() => { try { return JSON.parse(localStorage.getItem("ruta_v30_drv_registry") || "{}"); } catch { return {}; } });
  const [zoomItem, setZoomItem] = useState<{ src: string; title: string } | null>(null);

  const userRef = useRef<UserProfile | null>(user);
  const adminRef = useRef<boolean>(Boolean(adminProof));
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
    setEditingDocs(false);
    setUser(u);
    const next = [u, ...savedUsers.filter((x) => x.id !== u.id)].slice(0, 8);
    setSavedUsers(next);
    try { localStorage.setItem("ruta_v29_users", JSON.stringify(next)); localStorage.setItem("ruta_v29_active_user", JSON.stringify(u)); } catch {}
  };

  const hasValidDocs = (u: UserProfile | null): boolean => {
    if (!u) return false;
    const d = loadLocalDocs(u.id), reg = drivers[u.id];
    const hasSelfie = Boolean(d.selfie || u.selfieUrl || u.selfieThumb || reg?.selfieUrl || reg?.selfieThumb);
    if (u.role === "passenger") return hasSelfie;
    if ((reg?.status || u.approvalStatus) === "approved") return hasSelfie;
    return hasSelfie && Boolean((d.idFront || u.idFrontUrl || reg?.idFrontUrl) && (d.idBack || u.idBackUrl || reg?.idBackUrl));
  };

  useEffect(() => {
    if (!user || user.role !== "driver") return;
    const rec = drivers[user.id];
    if (rec && (rec.status !== user.approvalStatus || rec.decidedAt !== user.decidedAt)) {
      selectUser({ ...user, approvalStatus: rec.status, approvalProof: rec.proof, decidedAt: rec.decidedAt, selfieUrl: rec.selfieUrl || user.selfieUrl, selfieThumb: rec.selfieThumb || user.selfieThumb, idFrontUrl: rec.idFrontUrl || user.idFrontUrl, idBackUrl: rec.idBackUrl || user.idBackUrl });
    }
  }, [drivers, user?.id]);

  const resendDriverDocs = async () => {
    if (!user || user.role !== "driver") return;
    const loc = loadLocalDocs(user.id);
    const [selfieUrl, idFrontUrl, idBackUrl] = await Promise.all([
      loc.selfie ? uploadMedia(loc.selfie, `${user.id}_selfie`) : Promise.resolve(user.selfieUrl || ""),
      loc.idFront ? uploadMedia(loc.idFront, `${user.id}_ine_frente`) : Promise.resolve(user.idFrontUrl || ""),
      loc.idBack ? uploadMedia(loc.idBack, `${user.id}_ine_reverso`) : Promise.resolve(user.idBackUrl || "")
    ]);
    const selfieThumb = loc.selfieThumb || user.selfieThumb || (loc.selfie ? await makeMicroThumb(loc.selfie) : undefined);
    if (loc.selfie) saveLocalDocs(user.id, { ...loc, selfieUrl, selfieThumb, idFrontUrl, idBackUrl, uploadedAt: Date.now() });
    await postDriverRecord({ id: user.id, name: user.name, phone: user.phone, vehicle: user.vehicle || "Unidad", plates: user.plates || "PUE", navApp: user.navApp || "waze", status: "pending", selfieUrl, selfieThumb, idFrontUrl, idBackUrl, updatedAt: Date.now() });
    showToast("📨", "Documentos reenviados", "El administrador puede revisar tu selfie e identificación");
  };

  const locateGps = () => {
    if ("Notification" in window && Notification.permission === "default") Notification.requestPermission().catch(() => {});
    navigator.geolocation?.getCurrentPosition(async (p) => { const { latitude: lat, longitude: lng } = p.coords; mapRef.current?.setView([lat, lng], 15); setOrigin({ lat, lng, label: await revGeo(lat, lng) }); }, () => undefined, { enableHighAccuracy: true, timeout: 7000, maximumAge: 30000 });
  };

  useEffect(() => subscribeMultiLive(() => userRef.current, () => onlineRef.current, setRides, showToast), []);
  useEffect(() => subscribeDriverApprovals(() => ({ user: userRef.current, isAdmin: adminRef.current }), setDrivers, showToast), []);

  const userReady = Boolean(user && !editingDocs && hasValidDocs(user));
  const isApprovedDriver = Boolean(userReady && user?.role === "driver" && user.approvalStatus === "approved");
  const showMap = Boolean(userReady && !adminProof && (user?.role === "passenger" || isApprovedDriver));

  const myPassRide = userReady && user?.role === "passenger" ? Object.values(rides).filter((r) => r.passengerId === user.id && ["searching", "accepted", "arrived", "started"].includes(r.status)).sort((a, b) => b.updatedAt - a.updatedAt)[0] || null : null;
  const myDrvRide = isApprovedDriver ? Object.values(rides).filter((r) => r.driverId === user!.id && ["accepted", "arrived", "started"].includes(r.status)).sort((a, b) => b.updatedAt - a.updatedAt)[0] || null : null;
  const openRides = isApprovedDriver ? Object.values(rides).filter((r) => r.status === "searching" && Date.now() - (r.updatedAt || 0) < 35 * 60 * 1000 && !ignoredIds.includes(r.id)).sort((a, b) => b.updatedAt - a.updatedAt) : [];

  useEffect(() => {
    const L = (window as any).L;
    if (!L || !mapEl.current || !showMap) {
      if (mapRef.current && !showMap) { mapRef.current.remove(); mapRef.current = null; lyr.current = {}; }
      return;
    }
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

  const openZoom = (src: string, title: string) => setZoomItem({ src, title });

  return (
    <div className="appPage">
      <PhotoLightbox item={zoomItem} onClose={() => setZoomItem(null)} />
      {toast && <div className="toastCard" role="status" aria-live="polite"><div className="toastIcon">{toast.ic}</div><div className="toastText"><b>{toast.t}</b><span>{toast.b}</span></div><button type="button" className="toastClose" onClick={() => setToast(null)}>✕</button></div>}
      <header className={(user || adminProof) ? "topBar" : "topBar guestMode"}>
        <div className="brandRow">
          {user && !adminProof ? (
            <Avatar userId={user.id} src={user.selfieUrl} thumb={user.selfieThumb} name={user.name} size={38} onZoom={openZoom} />
          ) : (
            <div className="brandLogo">
              <svg viewBox="10 18 88 84" width="42" height="42" style={{ display: "block" }} aria-hidden="true">
               <rect x="14" y="24" width="80" height="72" rx="20" fill="#0F172A" />
               <path fill="#10B981" d="M28,66 L36,44 C37.2,40.4 40.6,38 44.4,38 L63.6,38 C67.4,38 70.8,40.4 72,44 L80,66 L80,78 C80,80.2 78.2,82 76,82 L71,82 C68.8,82 67,80.2 67,78 L67,73 L41,73 L41,78 C41,80.2 39.2,82 37,82 L32,82 C29.8,82 28,80.2 28,78 Z" />
                <circle cx="40" cy="57" r="4.2" fill="#0F172A" />
                <circle cx="68" cy="57" r="4.2" fill="#0F172A" />
                </svg>
            </div>
          )}
          <div className="userMeta">
            <div className="userName">{adminProof ? "Administrador RUTA" : user ? user.name : "RUTA Movilidad"}</div>
            {(user || adminProof) && (
                    <div className="userSub">{adminProof ? "Validación de Conductores e IDs" : user?.role === "driver" ? (isApprovedDriver ? `Conductor Verificado · ${user.plates}` : "Conductor · Validación pendiente") : `Pasajero Verificado · ${user?.phone}`}</div>
                  )}
          </div>
        </div>
        {(user || adminProof) && (
          <button type="button" className="ghostBtn" onClick={() => { setAdminProof(null); setUser(null); setEditingDocs(false); try { sessionStorage.removeItem("ruta_v30_admin"); localStorage.removeItem("ruta_v29_active_user"); } catch {} }}>
            {adminProof ? "Salir de Admin" : "Cambiar modo"}
          </button>
        )}
      </header>


      {adminProof ? (
        <AdminPanel
          adminProof={adminProof}
          drivers={drivers}
          activeRidesCount={Object.values(rides).length}
          onZoom={openZoom}
          onDecide={(rec: DriverRecord, st: ApprovalStatus) => {
            setDrivers((prev) => { const nx = { ...prev, [rec.id]: rec }; try { localStorage.setItem("ruta_v30_drv_registry", JSON.stringify(nx)); } catch {} return nx; });
            void postDriverRecord(rec);
            showToast(st === "approved" ? "✅" : "🚫", st === "approved" ? `Conductor aprobado: ${rec.name}` : `Conductor no autorizado: ${rec.name}`, `${rec.vehicle} (${rec.plates})`);
          }}
        />
      ) : !userReady ? (
        <AuthView savedUsers={savedUsers} driversRegistry={drivers} initialDraft={editingDocs ? user : null} onSelectUser={selectUser} onZoom={openZoom} onAdminUnlock={(p) => { setAdminProof(p); try { sessionStorage.setItem("ruta_v30_admin", p); } catch {} }} />
      ) : user!.role === "driver" && !isApprovedDriver ? (
        <PendingDriverCard user={user!} onResend={() => void resendDriverDocs()} onEditDocs={() => setEditingDocs(true)} onZoom={openZoom} />
      ) : (
        <>
          <div className="mapCard">
            <div ref={mapEl} className="mapCanvas" />
            {user!.role === "passenger" && !myPassRide && <div className="mapHintChip">Toca el mapa o escribe dirección</div>}
            <button type="button" className="mapGpsChip" onClick={locateGps}>📍 Mi GPS</button>
          </div>
          {user!.role === "passenger"
            ? <PassengerView user={user!} origin={origin} onSetOrigin={(p) => { setOrigin(p); mapRef.current?.setView([p.lat, p.lng], 16); }} onLocateGps={locateGps} dest={dest} onSetDest={setDest} quote={quote} activeRide={myPassRide} onCreatedRide={(r) => setRides((prev) => ({ ...prev, [r.id]: r }))} onZoom={openZoom} />
            : <ProDriverView user={user!} onUpdateNav={(nav: NavApp) => selectUser({ ...user!, navApp: nav })} online={online} onToggleOnline={() => setOnline((v) => !v)} earnings={earnings} onAddEarn={(amt) => setEarnings((e) => { const n = e + amt; try { localStorage.setItem(earnKey, String(n)); } catch {} return n; })} openRides={openRides} activeRide={myDrvRide} onIgnore={(id) => setIgnoredIds((p) => [...p, id])} onToast={showToast} onZoom={openZoom} />}
        </>
      )}

      {!isNativeApp && (
        <div className="apkBottomBar">
          <div className="apkBottomText">📲 ¿Usas Android? Instala la app</div>
          <a className="apkDownloadBtn" href={PUBLIC_APK_URL} download="RUTA-Movilidad.apk">
            <span className="apkPoint">👉</span> ⬇️ Descargar App
          </a>
        </div>
      )}
    </div>
  );
}

export default App;
