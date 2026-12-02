import { useEffect, useRef, useState } from "react";
declare global { interface Window { RutaNative?: { getApiBase?: () => string; setApiBase?: (url: string) => void; }; } }

type Mode = "passenger" | "driver";
type TripStatus = "idle" | "quoted" | "active";
interface Pt { lat: number; lng: number; label: string }
interface SearchHit { name: string; city?: string; lat: number; lng: number }
interface Msg { sender: string; text: string }

const haversineKm = (a: Pt, b: Pt): number => {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
};

export function App() {
  const mapEl = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const layersRef = useRef<any>({ o: null, d: null, car: null, line: null });
  const [mode, setMode] = useState<Mode>("passenger");
  const [origin, setOrigin] = useState<Pt>({ lat: 19.0414, lng: -98.2063, label: "Ubicando..." });
  const [dest, setDest] = useState<Pt | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [quote, setQuote] = useState<{ km: number; min: number; mxn: number } | null>(null);
  const [status, setStatus] = useState<TripStatus>("idle");
  const [pin, setPin] = useState("");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [chatText, setChatText] = useState("");
  const [driverOnline, setDriverOnline] = useState(true);
  const [earnings, setEarnings] = useState(() => Number(localStorage.getItem("ruta_earn_v28") || "0")); const [liveRide, setLiveRide] = useState<any>(null); const [myId] = useState(() => { const s = localStorage.getItem("ruta_uid"); if (s) return s; const n = "u" + Math.random().toString(36).slice(2, 9); localStorage.setItem("ruta_uid", n); return n; });
  const [rideStep, setRideStep] = useState<"offer" | "accepted" | "started">("offer");
  const [driverPin, setDriverPin] = useState("");

  const reverseGeocode = async (lat: number, lng: number) => {
    try {
      const r = await fetch(`https://photon.komoot.io/reverse?lat=${lat}&lon=${lng}`);
      const d = await r.json();
      const p = d?.features?.[0]?.properties;
      const label = [p?.name || p?.street, p?.city || p?.state].filter(Boolean).join(", ") || `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
      setOrigin({ lat, lng, label });
    } catch {
      setOrigin({ lat, lng, label: `${lat.toFixed(4)}, ${lng.toFixed(4)}` });
    }
  };

  const refreshLocation = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        setOrigin((prev) => ({ ...prev, lat: latitude, lng: longitude }));
        mapRef.current?.setView([latitude, longitude], 15);
        void reverseGeocode(latitude, longitude);
      },
      () => undefined,
      { enableHighAccuracy: false, timeout: 5000, maximumAge: 60000 }
    );
  };

  useEffect(() => {
    const L = (window as any).L;
    if (!L || !mapEl.current || mapRef.current) return;
    const map = L.map(mapEl.current, { zoomControl: false, attributionControl: false }).setView([origin.lat, origin.lng], 15);
    L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19 }).addTo(map);
    map.on("click", (e: any) => {
      const p: Pt = { lat: e.latlng.lat, lng: e.latlng.lng, label: `${e.latlng.lat.toFixed(4)}, ${e.latlng.lng.toFixed(4)}` };
      setDest(p);
      setSearchOpen(false);
    });
    mapRef.current = map;
    refreshLocation();
    const wid = navigator.geolocation?.watchPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        void reverseGeocode(latitude, longitude);
      },
      () => undefined,
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 }
    );
    (window as any).__onRutaNativeLocation = (lat: number, lng: number) => {
      mapRef.current?.setView([lat, lng], 15);
      void reverseGeocode(lat, lng);
    };
    return () => {
      if (wid !== undefined) navigator.geolocation?.clearWatch(wid);
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const L = (window as any).L;
    const map = mapRef.current;
    if (!L || !map) return;
    if (layersRef.current.o) map.removeLayer(layersRef.current.o);
    layersRef.current.o = L.circleMarker([origin.lat, origin.lng], { radius: 8, color: "#111827", fillColor: "#2563eb", fillOpacity: 1 }).addTo(map);
    if (!dest) return;
    if (layersRef.current.d) map.removeLayer(layersRef.current.d);
    layersRef.current.d = L.circleMarker([dest.lat, dest.lng], { radius: 8, color: "#111827", fillColor: "#16a34a", fillOpacity: 1 }).addTo(map);
    const calc = async () => {
      try {
        const res = await fetch(`https://router.project-osrm.org/route/v1/driving/${origin.lng},${origin.lat};${dest.lng},${dest.lat}?overview=full&geometries=geojson`);
        const data = await res.json();
        const rt = data?.routes?.[0];
        if (!rt) throw new Error("no-route");
        const km = rt.distance / 1000;
        const min = Math.max(1, Math.round(rt.duration / 60));
        const mxn = Math.max(30, Math.round(km * 15));
        const coords = rt.geometry.coordinates.map((c: [number, number]) => [c[1], c[0]]);
        if (layersRef.current.line) map.removeLayer(layersRef.current.line);
        layersRef.current.line = L.polyline(coords, { color: "#111827", weight: 4 }).addTo(map);
        map.fitBounds(layersRef.current.line.getBounds(), { padding: [40, 40] });
        setQuote({ km: Number(km.toFixed(1)), min, mxn });
        setStatus((s) => (s === "active" ? "active" : "quoted"));
      } catch {
        const km = haversineKm(origin, dest);
        setQuote({ km: Number(km.toFixed(1)), min: Math.max(2, Math.round(km * 2.5)), mxn: Math.max(30, Math.round(km * 15)) });
        setStatus((s) => (s === "active" ? "active" : "quoted"));
      }
    };
    void calc();
  }, [origin.lat, origin.lng, dest]);

  useEffect(() => {
    if (status !== "active" || !mapRef.current || !(window as any).L) return;
    let step = 0;
    const L = (window as any).L;
    const id = window.setInterval(() => {
      step += 1;
      const lat = origin.lat + 0.004 * Math.max(0, 1 - step * 0.15);
      const lng = origin.lng + 0.004 * Math.max(0, 1 - step * 0.15);
      if (layersRef.current.car) mapRef.current.removeLayer(layersRef.current.car);
      layersRef.current.car = L.circleMarker([lat, lng], { radius: 7, color: "#fff", fillColor: "#f59e0b", fillOpacity: 1 }).addTo(mapRef.current);
    }, 2000);
    return () => window.clearInterval(id);
  }, [status, origin.lat, origin.lng]);

  const searchDest = async (q: string) => {
    setQuery(q);
    if (q.trim().length < 2) { setHits([]); return; }
    try {
      const r = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=5&lat=${origin.lat}&lon=${origin.lng}`);
      const d = await r.json();
      setHits((d?.features || []).map((f: any) => ({ name: f.properties?.name || f.properties?.street || "Destino", city: f.properties?.city, lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0] })));
    } catch { setHits([]); }
  };

  const requestRide = () => {
    const newPin = String(Math.floor(1000 + Math.random() * 9000)); setPin(newPin); fetch("https:" + "//ntfy.sh/ruta_puebla_realtime_v28_7d9e4b2a", { method: "POST", body: JSON.stringify({ id: "r" + Date.now(), status: "searching", pin: newPin, pId: myId, passenger: "Pasajero RUTA", pickup: origin.label, pickupLat: origin.lat, pickupLng: origin.lng, dest: dest?.label || "", destLat: dest?.lat || 0, destLng: dest?.lng || 0, price: quote?.mxn || 0 }) }).catch(() => {});
    setMsgs([{ sender: "Conductor", text: "Voy en camino a tu punto de partida." }]);
    setStatus("active");
  };

  const sendMsg = () => {
    if (!chatText.trim()) return;
    setMsgs((m) => [...m, { sender: "Tú", text: chatText.trim() }]);
    setChatText("");
  };

  useEffect(() => { const h = (r: string) => { try { const e = JSON.parse(r); if (e.event && e.event !== "message") return; const d = typeof e.message === "string" ? JSON.parse(e.message) : e; if (d && d.id && d.status) { setLiveRide(d); if ((d.status === "completed" || d.status === "cancelled") && d.pId === myId) setStatus("idle"); } } catch {} }; const u = "https:" + "//ntfy.sh/ruta_puebla_realtime_v28_7d9e4b2a"; const poll = () => fetch(u + "/json?poll=1&since=35m").then((r) => r.text()).then((t) => t.trim().split(String.fromCharCode(10)).forEach(h)).catch(() => {}); poll(); const es = new EventSource(u + "/sse"); es.onmessage = (e) => h(e.data); const iv = setInterval(poll, 6000); return () => { es.close(); clearInterval(iv); }; }, [myId]);

  return (
    <div style={{ position: "relative", width: "100vw", height: "100vh", overflow: "hidden", fontFamily: "system-ui, sans-serif" }}>
      <div ref={mapEl} style={{ position: "fixed", inset: 0, zIndex: 0 }} />
      <div style={{ position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 10, background: "#fff", borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: "14px 16px 18px", boxShadow: "0 -6px 24px rgba(0,0,0,0.14)", maxHeight: "58vh", overflowY: "auto" }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 12 }}>
          <button type="button" onClick={() => setMode("passenger")} style={{ height: 46, borderRadius: 12, border: "none", fontWeight: 700, fontSize: 15, cursor: "pointer", background: mode === "passenger" ? "#111827" : "#f3f4f6", color: mode === "passenger" ? "#fff" : "#111827" }}>Pedir taxi</button>
          <button type="button" onClick={() => setMode("driver")} style={{ height: 46, borderRadius: 12, border: "none", fontWeight: 700, fontSize: 15, cursor: "pointer", background: mode === "driver" ? "#111827" : "#f3f4f6", color: mode === "driver" ? "#fff" : "#111827" }}>Conductor</button>
        </div>

        {mode === "passenger" ? (
          <div>
            <div style={{ border: "1px solid #e5e7eb", borderRadius: 14, overflow: "hidden", background: "#f9fafb" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, padding: "10px 12px", borderBottom: "1px solid #e5e7eb" }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 11, color: "#6b7280", fontWeight: 600 }}>Punto de partida</div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: "#111827", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{origin.label}</div>
                </div>
                <button type="button" onClick={refreshLocation} style={{ flexShrink: 0, padding: "6px 10px", borderRadius: 8, border: "1px solid #d1d5db", background: "#fff", fontSize: 12, fontWeight: 600, cursor: "pointer" }}>📍 Actual</button>
              </div>
              <button type="button" onClick={() => setSearchOpen((v) => !v)} style={{ width: "100%", textAlign: "left", padding: "12px", background: "transparent", border: "none", cursor: "pointer" }}>
                <div style={{ fontSize: 11, color: "#6b7280", fontWeight: 600 }}>¿A dónde vamos?</div>
                <div style={{ fontSize: 14, fontWeight: 600, color: dest ? "#111827" : "#9ca3af" }}>{dest ? dest.label : "Buscar destino o tocar el mapa"}</div>
              </button>
            </div>

            {searchOpen && (
              <div style={{ marginTop: 10 }}>
                <input value={query} onChange={(e) => void searchDest(e.target.value)} placeholder="Escribe tu destino o toca el mapa..." style={{ width: "100%", boxSizing: "border-box", padding: "10px 12px", borderRadius: 10, border: "1px solid #d1d5db", fontSize: 14 }} />
                {hits.map((h, i) => (
                  <button key={`${h.lat}-${i}`} type="button" onClick={() => { setDest({ lat: h.lat, lng: h.lng, label: h.name }); setSearchOpen(false); }} style={{ display: "block", width: "100%", textAlign: "left", padding: "8px 10px", border: "none", borderBottom: "1px solid #f3f4f6", background: "#fff", cursor: "pointer" }}>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>{h.name}</div>
                    {h.city && <div style={{ fontSize: 11, color: "#6b7280" }}>{h.city}</div>}
                  </button>
                ))}
              </div>
            )}

            {quote && status === "quoted" && (
              <div style={{ marginTop: 12, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                <div>
                  <div style={{ fontSize: 18, fontWeight: 800, color: "#111827" }}>${quote.mxn} MXN</div>
                  <div style={{ fontSize: 12, color: "#6b7280" }}>{quote.km} km · ~{quote.min} min ($15/km, mín. $30)</div>
                </div>
                <button type="button" onClick={requestRide} style={{ padding: "12px 18px", borderRadius: 12, border: "none", background: "#16a34a", color: "#fff", fontWeight: 700, cursor: "pointer" }}>Pedir taxi</button>
              </div>
            )}

            {status === "active" && (
              <div style={{ marginTop: 12, borderTop: "1px solid #e5e7eb", paddingTop: 10 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                  <span style={{ fontSize: 13, fontWeight: 700, color: "#16a34a" }}>{liveRide?.status === "accepted" ? "¡Conductor en camino! · PIN: " + pin : liveRide?.status === "started" ? "En viaje hacia tu destino" : "Esperando que un conductor acepte… · PIN: " + pin}</span>
                  <button type="button" onClick={() => { if (liveRide) fetch("https:" + "//ntfy.sh/ruta_puebla_realtime_v28_7d9e4b2a", { method: "POST", body: JSON.stringify({ ...liveRide, status: "cancelled" }) }).catch(() => {}); setStatus("idle"); setDest(null); setQuote(null); }} style={{ padding: "4px 10px", borderRadius: 8, border: "1px solid #d1d5db", background: "#fff", fontSize: 12, cursor: "pointer" }}>Finalizar</button>
                </div>
                <div style={{ maxHeight: 72, overflowY: "auto", fontSize: 12, marginBottom: 6 }}>
                  {msgs.map((m, i) => <div key={i}><strong>{m.sender}:</strong> {m.text}</div>)}
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  <input value={chatText} onChange={(e) => setChatText(e.target.value)} placeholder="Mensaje al conductor..." style={{ flex: 1, padding: "8px 10px", borderRadius: 8, border: "1px solid #d1d5db", fontSize: 13 }} />
                  <button type="button" onClick={sendMsg} style={{ padding: "8px 12px", borderRadius: 8, border: "none", background: "#111827", color: "#fff", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>Enviar</button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
              <div>
                <div style={{ fontSize: 12, color: "#6b7280" }}>Ganancias de hoy</div>
                <div style={{ fontSize: 20, fontWeight: 800, color: "#111827" }}>${earnings} MXN</div>
              </div>
              <button type="button" onClick={() => setDriverOnline((v) => !v)} style={{ padding: "10px 14px", borderRadius: 10, border: "none", fontWeight: 700, cursor: "pointer", background: driverOnline ? "#dc2626" : "#16a34a", color: "#fff" }}>{driverOnline ? "Desconectarme" : "Conectarme"}</button>
            </div>
            {driverOnline && (
              <div style={{ border: "1px solid #e5e7eb", borderRadius: 12, padding: 12, background: "#f9fafb" }}>
                {(!liveRide || liveRide.status === "completed" || liveRide.status === "cancelled") ? (<div style={{ fontSize: 13, color: "#4b5563", textAlign: "center" }}>En línea · Esperando solicitudes reales de pasajeros…</div>) : (<> {liveRide.status === "searching" && (<> <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 4 }}>{"Solicitud real · " + liveRide.passenger + " ($" + liveRide.price + " MXN)"}</div> <div style={{ fontSize: 12, color: "#4b5563", marginBottom: 8 }}>{liveRide.pickup + " → " + liveRide.dest}</div> <button type="button" onClick={() => fetch("https:" + "//ntfy.sh/ruta_puebla_realtime_v28_7d9e4b2a", { method: "POST", body: JSON.stringify({ ...liveRide, status: "accepted", dId: myId }) }).catch(() => {})} style={{ width: "100%", padding: 10, borderRadius: 10, border: "none", background: "#111827", color: "#fff", fontWeight: 700, cursor: "pointer" }}>Aceptar viaje</button> </>)} {liveRide.status === "accepted" && (<div style={{ display: "grid", gap: 8 }}> <a href={"https:" + "//www.google.com/maps/dir/?api=1&destination=" + liveRide.pickupLat + "," + liveRide.pickupLng} target="_blank" rel="noreferrer" style={{ textAlign: "center", padding: 8, borderRadius: 8, background: "#2563eb", color: "#fff", textDecoration: "none", fontSize: 13, fontWeight: 600 }}>Abrir en Google Maps</a> <div style={{ display: "flex", gap: 6 }}> <input value={driverPin} onChange={(e) => setDriverPin(e.target.value)} maxLength={4} placeholder="PIN 4 dígitos" style={{ flex: 1, padding: 8, borderRadius: 8, border: "1px solid #d1d5db", fontSize: 13 }} /> <button type="button" onClick={() => { if (driverPin.trim() === String(liveRide.pin)) fetch("https:" + "//ntfy.sh/ruta_puebla_realtime_v28_7d9e4b2a", { method: "POST", body: JSON.stringify({ ...liveRide, status: "started" }) }).catch(() => {}); }} style={{ padding: "8px 12px", borderRadius: 8, border: "none", background: "#16a34a", color: "#fff", fontWeight: 700, cursor: "pointer" }}>Iniciar con PIN</button> </div> </div>)} {liveRide.status === "started" && (<div style={{ display: "grid", gap: 8 }}> <a href={"https:" + "//www.google.com/maps/dir/?api=1&destination=" + liveRide.destLat + "," + liveRide.destLng} target="_blank" rel="noreferrer" style={{ textAlign: "center", padding: 8, borderRadius: 8, background: "#2563eb", color: "#fff", textDecoration: "none", fontSize: 13, fontWeight: 600 }}>Abrir destino en Google Maps</a> <button type="button" onClick={() => { setEarnings((e) => { const n = e + Number(liveRide.price || 0); localStorage.setItem("ruta_earn_v28", String(n)); return n; }); setDriverPin(""); fetch("https:" + "//ntfy.sh/ruta_puebla_realtime_v28_7d9e4b2a", { method: "POST", body: JSON.stringify({ ...liveRide, status: "completed" }) }).catch(() => {}); }} style={{ width: "100%", padding: 10, borderRadius: 10, border: "none", background: "#16a34a", color: "#fff", fontWeight: 700, cursor: "pointer" }}>{"Finalizar y cobrar $" + liveRide.price + " MXN"}</button> </div>)} </>)}

              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
export default App;
