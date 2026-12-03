import { useRef, useState } from "react";
import { Avatar } from "./CameraBox";
import { postRide, searchAddresses } from "./proSync";
import { loadLocalDocs, makeMicroThumb, saveLocalDocs, uploadMedia } from "./proTypes";
import type { Hit, Pt, Ride, UserProfile } from "./proTypes";

interface Props {
  user: UserProfile;
  origin: Pt;
  onSetOrigin: (p: Pt) => void;
  onLocateGps: () => void;
  dest: Pt | null;
  onSetDest: (p: Pt | null) => void;
  quote: { km: number; min: number; mxn: number } | null;
  activeRide: Ride | null;
  onCreatedRide: (r: Ride) => void;
  onZoom: (src: string, title: string) => void;
}

export function PassengerView({ user, origin, onSetOrigin, onLocateGps, dest, onSetDest, quote, activeRide, onCreatedRide, onZoom }: Props) {
  const [editingOrigin, setEditingOrigin] = useState(false);
  const [origQuery, setOrigQuery] = useState(""), [origHits, setOrigHits] = useState<Hit[]>([]);
  const [destQuery, setDestQuery] = useState(""), [destHits, setDestHits] = useState<Hit[]>([]);
  const [loading, setLoading] = useState(false), [sendingRide, setSendingRide] = useState(false);
  const [chatTxt, setChatTxt] = useState("");
  const debRef = useRef<number | null>(null);

  const runDest = (val: string, now = false) => {
    setDestQuery(val);
    if (debRef.current) window.clearTimeout(debRef.current);
    if (val.trim().length < 2) { setDestHits([]); setLoading(false); return; }
    setLoading(true);
    debRef.current = window.setTimeout(async () => {
      setDestHits(await searchAddresses(val, origin));
      setLoading(false);
    }, now ? 10 : 320);
  };

  const sendChat = () => {
    if (!chatTxt.trim() || !activeRide) return;
    const msgs = [...(activeRide.msgs || []), { id: "m" + Date.now(), role: "passenger" as const, name: user.name, text: chatTxt.trim() }];
    setChatTxt(""); void postRide({ ...activeRide, msgs });
  };

  const requestTaxi = async () => {
    if (!dest || !quote || sendingRide) return;
    setSendingRide(true);
    const docs = loadLocalDocs(user.id);
    const freshUrl = docs.selfie ? await uploadMedia(docs.selfie, `${user.id}_selfie`) : (user.selfieUrl || "");
    const thumb = docs.selfieThumb || user.selfieThumb || (docs.selfie ? await makeMicroThumb(docs.selfie) : undefined);
    if (docs.selfie && freshUrl) saveLocalDocs(user.id, { ...docs, selfieUrl: freshUrl, selfieThumb: thumb });
    const nr: Ride = {
      id: `r_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, status: "searching",
      pin: String(Math.floor(1000 + Math.random() * 9000)),
      passengerId: user.id, passengerName: user.name, passengerPhone: user.phone,
      passengerPhoto: freshUrl || user.selfieUrl, passengerThumb: thumb,
      pickup: origin.label, pickupLat: origin.lat, pickupLng: origin.lng,
      dest: dest.label, destLat: dest.lat, destLng: dest.lng,
      km: quote.km, min: quote.min, price: quote.mxn, msgs: [], updatedAt: Date.now()
    };
    setSendingRide(false);
    onCreatedRide(nr); void postRide(nr);
  };

  if (activeRide) {
    return (
      <div className="card" style={{ display: "grid", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <span style={{ fontSize: 11.5, fontWeight: 800, color: "#059669", textTransform: "uppercase" }}>
              {activeRide.status === "searching" ? "📡 Buscando conductor disponible…" : activeRide.status === "accepted" ? "🚘 Conductor en camino" : activeRide.status === "arrived" ? "📍 ¡Tu conductor ya está afuera!" : "🛣️ En viaje a tu destino"}
            </span>
            <div style={{ fontSize: 15, fontWeight: 800, marginTop: 2 }}>{activeRide.dest}</div>
          </div>
          <div style={{ background: "#0f172a", color: "#fff", padding: "6px 12px", borderRadius: 12, textAlign: "center" }}>
            <div style={{ fontSize: 9.5, opacity: 0.75, fontWeight: 800 }}>PIN</div>
            <div style={{ fontSize: 17, fontWeight: 900 }}>{activeRide.pin}</div>
          </div>
        </div>

        {activeRide.driverName ? (
          <div className="personBanner" style={{ background: "#ecfdf5", borderColor: "#10b981" }}>
            <Avatar userId={activeRide.driverId} src={activeRide.driverPhoto} thumb={activeRide.driverThumb} name={activeRide.driverName} size={56} onZoom={onZoom} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 10.5, fontWeight: 800, color: "#047857", textTransform: "uppercase" }}>Tu conductor asignado</div>
              <b style={{ fontSize: 15, display: "block" }}>{activeRide.driverName}</b>
              <div style={{ fontSize: 12, color: "#334155" }}>{activeRide.vehicle} · Placas <b>{activeRide.plates}</b></div>
            </div>
            {activeRide.driverPhone && <a className="ghostBtn" style={{ textDecoration: "none", background: "#fff" }} href={`tel:${activeRide.driverPhone}`}>📞 Llamar</a>}
          </div>
        ) : (
          <div className="personBanner">
            <Avatar userId={user.id} src={activeRide.passengerPhoto || user.selfieUrl} thumb={activeRide.passengerThumb || user.selfieThumb} name={user.name} size={46} onZoom={onZoom} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <b style={{ fontSize: 13.5, display: "block" }}>{user.name}</b>
              <span style={{ fontSize: 11.5, color: "#64748b" }}>Los conductores cercanos ven tu foto y nombre</span>
            </div>
          </div>
        )}

        {activeRide.status !== "searching" && (
          <div style={{ display: "flex", gap: 6 }}>
            <input className="textInput" style={{ padding: "9px 11px", fontSize: 13.5 }} value={chatTxt} onChange={(e) => setChatTxt(e.target.value)} onKeyDown={(e) => e.key === "Enter" && sendChat()} placeholder="Mensaje al conductor…" />
            <button type="button" className="ghostBtn" onClick={sendChat}>Enviar</button>
          </div>
        )}
        {activeRide.status !== "started" && (
          <button type="button" className="ghostBtn" style={{ width: "100%", padding: 10 }} onClick={() => { void postRide({ ...activeRide, status: "cancelled", cancelledBy: "passenger" }); onSetDest(null); setDestQuery(""); }}>
            Cancelar solicitud
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="card" style={{ display: "grid", gap: 11 }}>
      <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 14, padding: "9px 11px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span className="fieldLabel" style={{ marginBottom: 0, color: "#059669" }}>● Punto de partida</span>
          <div style={{ display: "flex", gap: 5 }}>
            <button type="button" className="ghostBtn" style={{ padding: "4px 8px", fontSize: 11 }} onClick={() => { setEditingOrigin(false); onLocateGps(); }}>📍 GPS</button>
            <button type="button" className="ghostBtn" style={{ padding: "4px 8px", fontSize: 11 }} onClick={() => setEditingOrigin((v) => !v)}>{editingOrigin ? "Cerrar" : "Escribir"}</button>
          </div>
        </div>
        {!editingOrigin ? (
          <div style={{ fontSize: 13.5, fontWeight: 700, marginTop: 3 }}>{origin.label}</div>
        ) : (
          <div style={{ marginTop: 6 }}>
            <input className="textInput" value={origQuery} onChange={(e) => { const v = e.target.value; setOrigQuery(v); if (v.trim().length >= 2) void searchAddresses(v, origin).then(setOrigHits); else setOrigHits([]); }} placeholder="Escribe calle y número de salida…" />
            {origHits.length > 0 && (
              <div className="suggestList">
                {origHits.map((h, i) => (
                  <button key={i} type="button" className="suggestItem" onClick={() => { onSetOrigin({ lat: h.lat, lng: h.lng, label: h.name }); setOrigHits([]); setEditingOrigin(false); }}>
                    <span>📍</span><div><b>{h.name}</b><small>{h.sub}</small></div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div>
        <label className="fieldLabel">¿A dónde vamos?</label>
        <div className="destBox">
          <span>🔍</span>
          <input className="destInput" value={dest ? destQuery || dest.label : destQuery} onChange={(e) => runDest(e.target.value)} onKeyDown={(e) => e.key === "Enter" && runDest(destQuery, true)} placeholder="Calle, número, colonia o lugar…" />
          {(destQuery || dest) && <button type="button" className="ghostBtn" style={{ padding: "4px 8px" }} onClick={() => { setDestQuery(""); onSetDest(null); setDestHits([]); }}>✕</button>}
          <button type="button" className="ghostBtn" style={{ background: "#0f172a", color: "#fff", borderColor: "#0f172a" }} onClick={() => runDest(destQuery, true)}>Buscar</button>
        </div>
        {loading && <div style={{ fontSize: 12, color: "#64748b", marginTop: 5 }}>Buscando direcciones…</div>}
        {destHits.length > 0 && (
          <div className="suggestList">
            {destHits.map((h, i) => (
              <button key={i} type="button" className="suggestItem" onClick={() => { onSetDest({ lat: h.lat, lng: h.lng, label: h.name }); setDestQuery(h.name); setDestHits([]); }}>
                <span>🏁</span><div><b>{h.name}</b><small>{h.sub}</small></div>
              </button>
            ))}
          </div>
        )}
      </div>

      {dest && quote && (
        <div style={{ background: "#f8fafc", border: "1.5px solid #cbd5e1", borderRadius: 16, padding: 12, display: "grid", gap: 10 }}>
          <div className="personBanner" style={{ padding: "8px 10px" }}>
            <Avatar userId={user.id} src={user.selfieUrl} thumb={user.selfieThumb} name={user.name} size={44} onZoom={onZoom} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <b style={{ fontSize: 13.5, display: "block" }}>Pasajero: {user.name}</b>
              <span style={{ fontSize: 11.5, color: "#64748b" }}>{quote.km} km · ~{quote.min} min · $15/km</span>
            </div>
            <strong style={{ fontSize: 19, color: "#0f172a" }}>${quote.mxn} MXN</strong>
          </div>
          <button type="button" className="btnPrimary" disabled={sendingRide} onClick={() => void requestTaxi()}>
            {sendingRide ? "Enviando solicitud…" : `Solicitar taxi · $${quote.mxn} MXN`}
          </button>
        </div>
      )}
    </div>
  );
}
