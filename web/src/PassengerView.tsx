import { useRef, useState } from "react";
import { Avatar } from "./CameraBox";
import { describeRutaTariff, formatColoniaLabel, postRide, searchAddresses } from "./proSync";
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

function attachNumRef(baseLabel: string, rawNumRef: string): string {
  const ref = rawNumRef.trim();
  if (!ref) return baseLabel;
  const cleanRef = ref.replace(/^#+/, "").trim();
  if (baseLabel.toLowerCase().includes(cleanRef.toLowerCase())) return baseLabel;
  const parts = baseLabel.split(",");
  if (/^[0-9]+[A-Za-z0-9-]*$/.test(cleanRef)) {
    parts[0] = `${parts[0].trim()} #${cleanRef}`;
    return parts.join(",");
  }
  return `${baseLabel} (${ref})`;
}

export function PassengerView({ user, origin, onSetOrigin, onLocateGps, dest, onSetDest, quote, activeRide, onCreatedRide, onZoom }: Props) {
  const [editingOrigin, setEditingOrigin] = useState(false);
  const [origQuery, setOrigQuery] = useState(""), [origCol, setOrigCol] = useState(""), [origNum, setOrigNum] = useState("");
  const [origHits, setOrigHits] = useState<Hit[]>([]), [origLoading, setOrigLoading] = useState(false);

  const [destQuery, setDestQuery] = useState(""), [destCol, setDestCol] = useState(""), [destNum, setDestNum] = useState("");
  const [destBaseLabel, setDestBaseLabel] = useState("");
  const [destHits, setDestHits] = useState<Hit[]>([]);
  const [loading, setLoading] = useState(false), [sendingRide, setSendingRide] = useState(false);
  const [chatTxt, setChatTxt] = useState("");
  const debDest = useRef<number | null>(null);
  const debOrig = useRef<number | null>(null);

  const triggerOrigSearch = (qVal: string, colVal: string, numVal: string, immediate = false) => {
    if (debOrig.current) window.clearTimeout(debOrig.current);
    if (qVal.trim().length < 2 && colVal.trim().length < 2) {
      setOrigHits([]); setOrigLoading(false); return;
    }
    setOrigLoading(true);
    debOrig.current = window.setTimeout(async () => {
      setOrigHits(await searchAddresses(qVal, origin, colVal, numVal));
      setOrigLoading(false);
    }, immediate ? 10 : 280);
  };

  const triggerDestSearch = (qVal: string, colVal: string, numVal: string, immediate = false) => {
    if (debDest.current) window.clearTimeout(debDest.current);
    if (qVal.trim().length < 2 && colVal.trim().length < 2) {
      setDestHits([]); setLoading(false); return;
    }
    setLoading(true);
    debDest.current = window.setTimeout(async () => {
      setDestHits(await searchAddresses(qVal, origin, colVal, numVal));
      setLoading(false);
    }, immediate ? 10 : 280);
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
    const finalDestLabel = attachNumRef(destBaseLabel || dest.label, destNum);
    const nr: Ride = {
      id: `r_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, status: "searching",
      pin: String(Math.floor(1000 + Math.random() * 9000)),
      passengerId: user.id, passengerName: user.name, passengerPhone: user.phone,
      passengerPhoto: freshUrl || user.selfieUrl, passengerThumb: thumb,
      pickup: origin.label, pickupLat: origin.lat, pickupLng: origin.lng,
      dest: finalDestLabel, destLat: dest.lat, destLng: dest.lng,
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
          <button type="button" className="ghostBtn" style={{ width: "100%", padding: 10 }} onClick={() => { void postRide({ ...activeRide, status: "cancelled", cancelledBy: "passenger" }); onSetDest(null); setDestQuery(""); setDestCol(""); setDestNum(""); setDestBaseLabel(""); }}>
            Cancelar solicitud
          </button>
        )}
      </div>
    );
  }

  const renderHitRow = (h: Hit, icon: string, onPick: () => void, idx: number) => (
    <button key={idx} type="button" className="suggestItem" onClick={onPick}>
      <span style={{ marginTop: 2 }}>{icon}</span>
      <div style={{ minWidth: 0, flex: 1 }}>
        <b>{h.name}</b>
        {h.colonia && <span className="coloniaBadge">{formatColoniaLabel(h.colonia)}</span>}
        <small>{h.sub}</small>
      </div>
    </button>
  );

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
          <div style={{ marginTop: 7 }}>
            <div style={{ display: "flex", gap: 6 }}>
              <input
                className="textInput"
                style={{ padding: "9px 11px", fontSize: 13.5 }}
                value={origQuery}
                onChange={(e) => { const v = e.target.value; setOrigQuery(v); triggerOrigSearch(v, origCol, origNum); }}
                onKeyDown={(e) => e.key === "Enter" && triggerOrigSearch(origQuery, origCol, origNum, true)}
                placeholder="Calle y número (ej. 141 Poniente 302)…"
              />
              <button type="button" className="ghostBtn" style={{ background: "#0f172a", color: "#fff", borderColor: "#0f172a" }} onClick={() => triggerOrigSearch(origQuery, origCol, origNum, true)}>Buscar</button>
            </div>
            <div className="addrHelperRow">
              <input
                className="miniInput"
                value={origCol}
                onChange={(e) => { const c = e.target.value; setOrigCol(c); triggerOrigSearch(origQuery, c, origNum); }}
                placeholder="Colonia o barrio (opcional)"
              />
              <input
                className="miniInput"
                value={origNum}
                onChange={(e) => { const n = e.target.value; setOrigNum(n); if (origQuery.trim().length >= 2) triggerOrigSearch(origQuery, origCol, n); }}
                placeholder="Núm. / ref. (ej. #14)"
              />
            </div>
            {origLoading && <div style={{ fontSize: 11.5, color: "#059669", fontWeight: 700, marginTop: 5 }}>🔎 Buscando calles y colonias…</div>}
            {origHits.length > 0 && (
              <div className="suggestList">
                {origHits.map((h, i) =>
                  renderHitRow(h, "📍", () => {
                    const lbl = attachNumRef(h.fullLabel || h.name, origNum);
                    onSetOrigin({ lat: h.lat, lng: h.lng, label: lbl });
                    setOrigHits([]);
                    setEditingOrigin(false);
                  }, i)
                )}
              </div>
            )}
          </div>
        )}
      </div>

      <div>
        <label className="fieldLabel">¿A dónde vamos?</label>
        <div className="destBox">
          <span>🔍</span>
          <input
            className="destInput"
            value={dest && !destQuery ? dest.label : destQuery}
            onChange={(e) => { const v = e.target.value; setDestQuery(v); triggerDestSearch(v, destCol, destNum); }}
            onKeyDown={(e) => e.key === "Enter" && triggerDestSearch(destQuery, destCol, destNum, true)}
            placeholder="Calle y número, colonia o lugar…"
          />
          {(destQuery || dest || destCol || destNum) && (
            <button type="button" className="ghostBtn" style={{ padding: "4px 8px" }} onClick={() => { setDestQuery(""); setDestCol(""); setDestNum(""); setDestBaseLabel(""); onSetDest(null); setDestHits([]); }}>✕</button>
          )}
          <button type="button" className="ghostBtn" style={{ background: "#0f172a", color: "#fff", borderColor: "#0f172a" }} onClick={() => triggerDestSearch(destQuery, destCol, destNum, true)}>Buscar</button>
        </div>
        <div className="addrHelperRow">
          <input
            className="miniInput"
            value={destCol}
            onChange={(e) => { const c = e.target.value; setDestCol(c); triggerDestSearch(destQuery, c, destNum); }}
            onKeyDown={(e) => e.key === "Enter" && triggerDestSearch(destQuery, destCol, destNum, true)}
            placeholder="Colonia o barrio (ej. Castillotla)"
          />
          <input
            className="miniInput"
            value={destNum}
            onChange={(e) => {
              const n = e.target.value;
              setDestNum(n);
              if (dest) {
                const base = destBaseLabel || dest.label;
                onSetDest({ ...dest, label: attachNumRef(base, n) });
              } else if (destQuery.trim().length >= 2) {
                triggerDestSearch(destQuery, destCol, n);
              }
            }}
            placeholder="Núm. ext/int o referencia"
          />
        </div>
        {loading && <div style={{ fontSize: 11.5, color: "#059669", fontWeight: 700, marginTop: 5 }}>🔎 Buscando calles, números y colonias…</div>}
        {destHits.length > 0 && (
          <div className="suggestList">
            {destHits.map((h, i) =>
              renderHitRow(h, "🏁", () => {
                const base = h.fullLabel || h.name;
                const finalLbl = attachNumRef(base, destNum);
                setDestBaseLabel(base);
                onSetDest({ lat: h.lat, lng: h.lng, label: finalLbl });
                setDestQuery(finalLbl);
                if (h.colonia && !destCol) setDestCol(h.colonia);
                setDestHits([]);
              }, i)
            )}
          </div>
        )}
      </div>

      {dest && quote && (
        <div style={{ background: "#f8fafc", border: "1.5px solid #cbd5e1", borderRadius: 16, padding: 12, display: "grid", gap: 10 }}>
          <div style={{ fontSize: 12, color: "#334155", background: "#ecfdf5", border: "1px solid #a7f3d0", borderRadius: 10, padding: "6px 9px", fontWeight: 700 }}>
            🏁 Destino: <b>{attachNumRef(destBaseLabel || dest.label, destNum)}</b>
          </div>
          <div className="personBanner" style={{ padding: "8px 10px" }}>
            <Avatar userId={user.id} src={user.selfieUrl} thumb={user.selfieThumb} name={user.name} size={44} onZoom={onZoom} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <b style={{ fontSize: 13.5, display: "block" }}>Pasajero: {user.name}</b>
              <span style={{ fontSize: 11.5, color: "#64748b" }}>{quote.km} km · ~{quote.min} min · {describeRutaTariff(quote.km)}</span>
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
