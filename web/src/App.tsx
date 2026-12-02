import { useEffect, useRef, useState } from "react";
import { ProDriverView } from "./ProDriverView";
import { calcOsrm, H, notifyDevice, postRide, revGeo, searchPhoton, subscribeLive } from "./proSync";
import type { Hit, Msg, Pt } from "./proSync";

export function App() {
  const mapEl = useRef<HTMLDivElement | null>(null), mapRef = useRef<any>(null), lyr = useRef<any>({});
  const [mode, setMode] = useState<"passenger" | "driver">("passenger");
  const [origin, setOrigin] = useState<Pt>({ lat: 19.0414, lng: -98.2063, label: "Detectando GPS…" });
  const [dest, setDest] = useState<Pt | null>(null);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [quote, setQuote] = useState<{ km: number; min: number; mxn: number } | null>(null);
  const [status, setStatus] = useState<"idle" | "quoted" | "active">("idle");
  const [pin, setPin] = useState(""), [chatText, setChatText] = useState("");
  const [online, setOnline] = useState(true), onlineRef = useRef(true);
  const [earnings, setEarnings] = useState(() => Number(localStorage.getItem("ruta_earn_v28") || "0"));
  const [ride, setRide] = useState<any>(null);
  const [alert, setAlert] = useState<{ icon: string; title: string; body: string } | null>(null);
  const tmRef = useRef<number | null>(null);
  const [myId] = useState(() => { const s = localStorage.getItem("ruta_uid"); if (s) return s; const n = "u" + Math.random().toString(36).slice(2, 9); localStorage.setItem("ruta_uid", n); return n; });

  useEffect(() => { onlineRef.current = online; }, [online]);
  const triggerAlert = (icon: string, title: string, body: string) => { setAlert({ icon, title, body }); if (tmRef.current) window.clearTimeout(tmRef.current); tmRef.current = window.setTimeout(() => setAlert(null), 4800); notifyDevice(title, body); };
  const locate = () => navigator.geolocation?.getCurrentPosition(async (p) => { const { latitude: lat, longitude: lng } = p.coords; mapRef.current?.setView([lat, lng], 16); setOrigin({ lat, lng, label: await revGeo(lat, lng) }); }, () => undefined, { enableHighAccuracy: false, timeout: 5000, maximumAge: 60000 });

  useEffect(() => {
    if ("Notification" in window && Notification.permission === "default") Notification.requestPermission().catch(() => {});
    const L = (window as any).L; if (!L || !mapEl.current || mapRef.current) return;
    const map = L.map(mapEl.current, { zoomControl: false, attributionControl: false }).setView([origin.lat, origin.lng], 15);
    L.tileLayer(`${H}server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}`, { maxZoom: 19 }).addTo(map);
    map.on("click", async (e: any) => { const lbl = await revGeo(e.latlng.lat, e.latlng.lng); setDest({ lat: e.latlng.lat, lng: e.latlng.lng, label: lbl }); setQuery(lbl); setHits([]); });
    mapRef.current = map; locate();
    const wid = navigator.geolocation?.watchPosition(async (p) => setOrigin({ lat: p.coords.latitude, lng: p.coords.longitude, label: await revGeo(p.coords.latitude, p.coords.longitude) }), () => undefined, { enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 });
    (window as any).__onRutaNativeLocation = async (lat: number, lng: number) => { mapRef.current?.setView([lat, lng], 16); setOrigin({ lat, lng, label: await revGeo(lat, lng) }); };
    return () => { if (wid !== undefined) navigator.geolocation?.clearWatch(wid); map.remove(); mapRef.current = null; };
  }, []);

  useEffect(() => {
    const L = (window as any).L, map = mapRef.current; if (!L || !map) return;
    if (lyr.current.o) map.removeLayer(lyr.current.o);
    lyr.current.o = L.marker([origin.lat, origin.lng], { icon: L.divIcon({ className: "", html: '<div class="mapPinOrig"></div>', iconSize: [22, 22], iconAnchor: [11, 11] }) }).addTo(map);
    if (!dest) { ["d", "out", "inn"].forEach((k) => { if (lyr.current[k]) { map.removeLayer(lyr.current[k]); lyr.current[k] = null; } }); return; }
    if (lyr.current.d) map.removeLayer(lyr.current.d);
    lyr.current.d = L.marker([dest.lat, dest.lng], { icon: L.divIcon({ className: "", html: '<div class="mapPinDest"></div>', iconSize: [22, 22], iconAnchor: [11, 11] }) }).addTo(map);
    void calcOsrm(origin, dest).then((res) => {
      ["out", "inn"].forEach((k) => lyr.current[k] && map.removeLayer(lyr.current[k]));
      lyr.current.out = L.polyline(res.pts, { color: "#0f172a", weight: 7, opacity: 0.9 }).addTo(map);
      lyr.current.inn = L.polyline(res.pts, { color: "#10b981", weight: 3.5, opacity: 1 }).addTo(map);
      map.fitBounds(lyr.current.out.getBounds(), { paddingTopLeft: [36, 70], paddingBottomRight: [36, 310] });
      setQuote({ km: res.km, min: res.min, mxn: res.mxn }); setStatus((s) => (s === "active" ? "active" : "quoted"));
    });
  }, [origin.lat, origin.lng, dest]);

  useEffect(() => subscribeLive(myId, () => onlineRef.current, setRide, triggerAlert, () => { setStatus("idle"); setDest(null); setQuote(null); setQuery(""); }), [myId]);
  const sendChat = () => { if (!chatText.trim() || !ride) return; const msgs: Msg[] = [...(Array.isArray(ride.msgs) ? ride.msgs : []), { sender: myId, text: chatText.trim() }]; setChatText(""); void postRide({ ...ride, msgs }); };

  return (
    <div className="proShell">
      <div ref={mapEl} className="proMap" />
      {alert && <div className="proAlertBanner" role="status" aria-live="polite"><div className="proAlertIcon">{alert.icon}</div><div className="proAlertBody"><b>{alert.title}</b><span>{alert.body}</span></div></div>}
      <button type="button" className="proGpsFab" onClick={locate} aria-label="Mi ubicación">📍</button>
      <section className="proSheet">
        <div className="proHandle" />
        <div className="proTabs" role="tablist">
          <button type="button" className={mode === "passenger" ? "proTab active" : "proTab"} onClick={() => setMode("passenger")}>🚕 <span>Pedir taxi</span></button>
          <button type="button" className={mode === "driver" ? "proTab active" : "proTab"} onClick={() => setMode("driver")}>🚘 <span>Conductor</span>{online && ride?.status === "searching" && <span className="proBadgeCount">1</span>}</button>
        </div>
        {mode === "passenger" ? (
          <div>
            <div className="proOriginBar">
              <div className="proOriginLeft"><span className="proPulseDot" /><div className="proOriginTexts"><div className="proMicroLabel">Punto de partida</div><div className="proOriginValue">{origin.label}</div></div></div>
              <button type="button" className="proActualBtn" onClick={locate}>📍 Actual</button>
            </div>
            {status !== "active" && (
              <>
                <div className="proDestHeroBox">
                  <div className="proDestHeroIcon"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="7" /><line x1="20" y1="20" x2="16.2" y2="16.2" /></svg></div>
                  <div className="proDestHeroInputWrap"><span className="proDestHeroCaption">¿A dónde vamos?</span><input className="proDestHeroInput" value={query} onChange={async (e) => { const v = e.target.value; setQuery(v); setHits(await searchPhoton(v, origin)); }} placeholder="Escribe tu destino o toca el mapa…" /></div>
                  {(query || dest) && <button type="button" className="proClearBtn" onClick={() => { setQuery(""); setHits([]); setDest(null); setQuote(null); setStatus("idle"); }}>✕</button>}
                </div>
                {hits.length > 0 && <div className="proHitsList">{hits.map((h, i) => <button key={`${h.lat}-${i}`} type="button" className="proHitBtn" onClick={() => { setDest({ lat: h.lat, lng: h.lng, label: h.name }); setQuery(h.name); setHits([]); }}><div className="proHitPin">📍</div><div style={{ minWidth: 0 }}><div style={{ fontSize: 14, fontWeight: 700 }}>{h.name}</div>{h.city && <div style={{ fontSize: 12, color: "#64748b" }}>{h.city}</div>}</div></button>)}</div>}
              </>
            )}
            {quote && status === "quoted" && (
              <div>
                <div className="proQuoteCard">
                  <div style={{ display: "flex", alignItems: "center", gap: 12 }}><div className="proCarBadge">🚕</div><div><div style={{ fontSize: 15, fontWeight: 800 }}>RUTA Directo</div><div style={{ fontSize: 12.5, color: "#64748b", fontWeight: 600 }}>{quote.km} km · ~{quote.min} min · $15/km</div></div></div>
                  <div style={{ textAlign: "right" }}><div style={{ fontSize: 21, fontWeight: 900 }}>${quote.mxn}</div><div style={{ fontSize: 11, fontWeight: 800, color: "#64748b" }}>MXN</div></div>
                </div>
                <button type="button" className="proPrimaryCta" onClick={() => { const np = String(Math.floor(1000 + Math.random() * 9000)); setPin(np); setStatus("active"); void postRide({ id: "r" + Date.now(), status: "searching", pin: np, pId: myId, passenger: "Pasajero RUTA", pickup: origin.label, pickupLat: origin.lat, pickupLng: origin.lng, dest: dest!.label, destLat: dest!.lat, destLng: dest!.lng, price: quote.mxn, msgs: [] }); }}>Solicitar taxi ahora · ${quote.mxn} MXN</button>
              </div>
            )}
            {status === "active" && (
              <div className="proOfferCard" style={{ marginTop: 4 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                  <div><div style={{ fontSize: 11.5, fontWeight: 800, color: "#059669", textTransform: "uppercase" }}>{ride?.status === "accepted" ? "🚘 Conductor en camino" : ride?.status === "started" ? "🛣️ Viaje en curso" : "📡 Buscando conductor cercano…"}</div><div style={{ fontSize: 15, fontWeight: 800, marginTop: 2 }}>{dest?.label || ride?.dest}</div></div>
                  <div style={{ background: "#0f172a", color: "#fff", padding: "7px 12px", borderRadius: 12, textAlign: "center" }}><div style={{ fontSize: 9.5, opacity: 0.75, fontWeight: 800 }}>PIN</div><div style={{ fontSize: 17, fontWeight: 900 }}>{pin}</div></div>
                </div>
                <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
                  <input value={chatText} onChange={(e) => setChatText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && sendChat()} placeholder="Mensaje al conductor…" style={{ flex: 1, padding: "10px 12px", borderRadius: 11, border: "1px solid #cbd5e1", fontSize: 13.5, outline: "none" }} />
                  <button type="button" onClick={sendChat} style={{ padding: "0 14px", borderRadius: 11, border: "none", background: "#0f172a", color: "#fff", fontWeight: 800, cursor: "pointer" }}>Enviar</button>
                </div>
                {ride?.status !== "started" && <button type="button" onClick={() => { if (ride) void postRide({ ...ride, status: "cancelled" }); setStatus("idle"); setDest(null); setQuote(null); setQuery(""); }} style={{ width: "100%", padding: 10, borderRadius: 11, border: "1px solid #cbd5e1", background: "#fff", color: "#475569", fontWeight: 700, cursor: "pointer" }}>Cancelar solicitud</button>}
              </div>
            )}
          </div>
        ) : (
          <ProDriverView myId={myId} online={online} onToggle={() => setOnline((v) => !v)} earnings={earnings} onAddEarn={(amt) => setEarnings((e) => { const n = e + amt; localStorage.setItem("ruta_earn_v28", String(n)); return n; })} ride={ride} onAlert={triggerAlert} />
        )}
      </section>
    </div>
  );
}

export default App;
