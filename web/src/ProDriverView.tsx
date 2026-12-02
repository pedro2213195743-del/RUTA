import { useState } from "react";
import { gmapsUrl, postRide, wazeUrl } from "./proSync";
import type { NavApp, Ride, UserProfile } from "./proTypes";

interface Props {
  user: UserProfile; onUpdateNav: (nav: NavApp) => void;
  online: boolean; onToggleOnline: () => void;
  earnings: number; onAddEarn: (amt: number) => void;
  openRides: Ride[]; activeRide: Ride | null;
  onIgnore: (id: string) => void; onToast: (ic: string, t: string, b: string) => void;
}

export function ProDriverView({ user, onUpdateNav, online, onToggleOnline, earnings, onAddEarn, openRides, activeRide, onIgnore, onToast }: Props) {
  const [pinInput, setPinInput] = useState(""), [chatTxt, setChatTxt] = useState("");
  const isNative = Boolean(window.RutaNative);
  const pref = user.navApp || "waze";

  const sendMsg = () => {
    if (!chatTxt.trim() || !activeRide) return;
    const msgs = [...(activeRide.msgs || []), { id: "m" + Date.now(), role: "driver" as const, name: user.name, text: chatTxt.trim() }];
    setChatTxt(""); void postRide({ ...activeRide, msgs });
  };

  const navBtns = (lat: number, lng: number) => (
    <div className="navGrid">
      <a className={pref === "waze" ? "wazeBtn pref" : "wazeBtn"} href={wazeUrl(lat, lng)} target={isNative ? undefined : "_blank"} rel="noreferrer">🟣 Ir con Waze</a>
      <a className={pref === "gmaps" ? "gmapsBtn pref" : "gmapsBtn"} href={gmapsUrl(lat, lng)} target={isNative ? undefined : "_blank"} rel="noreferrer">🔵 Google Maps</a>
    </div>
  );

  return (
    <div className="card">
      <div className="driverHero">
        <div>
          <div style={{ fontSize: 11, fontWeight: 700, color: "#94a3b8", textTransform: "uppercase" }}>Ganancias hoy · {user.plates}</div>
          <div style={{ fontSize: 23, fontWeight: 900, marginTop: 2 }}>${earnings} MXN</div>
        </div>
        <button type="button" onClick={onToggleOnline} style={{ padding: "10px 14px", borderRadius: 11, border: "none", fontWeight: 800, fontSize: 13, cursor: "pointer", background: online ? "#ef4444" : "#10b981", color: "#fff" }}>{online ? "Desconectarme" : "Conectarme"}</button>
      </div>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12, gap: 8 }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: "#475569" }}>Abrir rutas con:</span>
        <div style={{ display: "flex", gap: 6 }}>
          <button type="button" className="ghostBtn" style={pref === "waze" ? { background: "#4f46e5", color: "#fff", borderColor: "#4f46e5" } : undefined} onClick={() => onUpdateNav("waze")}>🟣 Waze</button>
          <button type="button" className="ghostBtn" style={pref === "gmaps" ? { background: "#2563eb", color: "#fff", borderColor: "#2563eb" } : undefined} onClick={() => onUpdateNav("gmaps")}>🔵 Google Maps</button>
        </div>
      </div>

      {activeRide ? (
        <div className="reqItem" style={{ marginBottom: 0 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
            <b>🙋 {activeRide.passengerName} · ${activeRide.price} MXN</b>
            <a className="ghostBtn" style={{ textDecoration: "none" }} href={`tel:${activeRide.passengerPhone}`}>📞 Llamar</a>
          </div>
          <div style={{ fontSize: 12.5, color: "#334155", marginBottom: 10 }}><div><b>Origen:</b> {activeRide.pickup}</div><div><b>Destino:</b> {activeRide.dest}</div></div>
          {activeRide.status === "accepted" && <div style={{ display: "grid", gap: 8 }}>{navBtns(activeRide.pickupLat, activeRide.pickupLng)}<button type="button" className="btnDark" onClick={() => void postRide({ ...activeRide, status: "arrived" })}>📍 Ya llegué por el pasajero</button></div>}
          {activeRide.status === "arrived" && <div style={{ display: "grid", gap: 8 }}>{navBtns(activeRide.pickupLat, activeRide.pickupLng)}<div style={{ display: "flex", gap: 7 }}><input className="textInput" value={pinInput} onChange={(e) => setPinInput(e.target.value.replace(/\D/g, "").slice(0, 4))} maxLength={4} inputMode="numeric" placeholder="PIN 4 dígitos" /><button type="button" className="btnPrimary" style={{ width: "auto", padding: "0 16px" }} onClick={() => pinInput.trim() === activeRide.pin ? void postRide({ ...activeRide, status: "started" }) : onToast("⚠️", "PIN incorrecto", "Confirma el PIN con el pasajero")}>Iniciar</button></div></div>}
          {activeRide.status === "started" && <div style={{ display: "grid", gap: 8 }}>{navBtns(activeRide.destLat, activeRide.destLng)}<button type="button" className="btnPrimary" onClick={() => { onAddEarn(activeRide.price); setPinInput(""); void postRide({ ...activeRide, status: "completed" }); }}>Finalizar y cobrar ${activeRide.price} MXN</button></div>}
          <div style={{ display: "flex", gap: 6, marginTop: 10 }}><input className="textInput" style={{ padding: "9px 11px", fontSize: 13 }} value={chatTxt} onChange={(e) => setChatTxt(e.target.value)} onKeyDown={(e) => e.key === "Enter" && sendMsg()} placeholder="Mensaje al pasajero…" /><button type="button" className="ghostBtn" onClick={sendMsg}>Enviar</button></div>
        </div>
      ) : !online ? <div style={{ textAlign: "center", padding: "14px 8px", color: "#64748b", fontSize: 13.5, fontWeight: 600 }}>Estás desconectado. Conéctate para recibir solicitudes.</div>
        : openRides.length === 0 ? <div style={{ textAlign: "center", padding: "16px 8px", color: "#475569", fontSize: 13.5, fontWeight: 700 }}>🟢 En línea · Esperando solicitudes de pasajeros…</div>
        : (
        <div>
          <span className="fieldLabel">Solicitudes disponibles ({openRides.length})</span>
          {openRides.map((r) => (
            <div key={r.id} className="reqItem">
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}><b style={{ fontSize: 14.5 }}>🙋 {r.passengerName}</b><strong style={{ fontSize: 15.5, color: "#059669" }}>${r.price} MXN · {r.km} km</strong></div>
              <div style={{ fontSize: 12.5, color: "#334155", marginBottom: 10 }}>📍 {r.pickup} → 🏁 {r.dest}</div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: 8 }}>
                <button type="button" className="ghostBtn" onClick={() => onIgnore(r.id)}>Ignorar</button>
                <button type="button" className="btnDark" style={{ height: 40 }} onClick={() => void postRide({ ...r, status: "accepted", driverId: user.id, driverName: user.name, driverPhone: user.phone, vehicle: user.vehicle, plates: user.plates })}>Aceptar viaje</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
interface Props { myId: string; online: boolean; onToggle: () => void; earnings: number; onAddEarn: (amount: number) => void; ride: any; onAlert: (ic: string, t: string, b: string) => void; }

export function ProDriverView({ myId, online, onToggle, earnings, onAddEarn, ride, onAlert }: Props) {
  const [drvPin, setDrvPin] = useState("");
  const [msg, setMsg] = useState("");
  const sendMsg = () => {
    if (!msg.trim() || !ride) return;
    const msgs: Msg[] = [...(Array.isArray(ride.msgs) ? ride.msgs : []), { sender: myId, text: msg.trim() }];
    setMsg(""); void postRide({ ...ride, msgs });
  };
  return (
    <div>
      <div className="proDriverHero">
        <div>
          <div style={{ fontSize: 11, fontWeight: 700, color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.05em" }}>Ganancias reales de hoy</div>
          <div style={{ fontSize: 24, fontWeight: 900, marginTop: 2 }}>${earnings} MXN</div>
        </div>
        <button type="button" onClick={onToggle} style={{ padding: "11px 16px", borderRadius: 12, border: "none", fontWeight: 800, fontSize: 13.5, cursor: "pointer", background: online ? "#ef4444" : "#10b981", color: "#fff" }}>{online ? "Desconectarme" : "Conectarme"}</button>
      </div>
      {!online ? (
        <div className="proOfferCard" style={{ textAlign: "center", color: "#64748b", fontWeight: 600 }}>Estás fuera de línea. Conéctate para recibir notificaciones de viajes reales.</div>
      ) : !ride || ride.status === "completed" || ride.status === "cancelled" ? (
        <div className="proOfferCard" style={{ textAlign: "center", padding: "18px 14px" }}>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 8, fontWeight: 800, fontSize: 14, color: "#0f172a" }}><span className="proPulseDot" /><span>En línea · Esperando solicitudes reales…</span></div>
          <div style={{ fontSize: 12.5, color: "#64748b", marginTop: 4 }}>Recibirás notificación con sonido y vibración en cuanto pidan un taxi.</div>
        </div>
      ) : (
        <div className="proOfferCard">
          {ride.status === "searching" && (
            <>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                <span style={{ background: "#dcfce7", color: "#166534", fontSize: 11, fontWeight: 800, padding: "4px 9px", borderRadius: 999 }}>NUEVA SOLICITUD REAL</span>
                <strong style={{ fontSize: 20, fontWeight: 900 }}>${ride.price} MXN</strong>
              </div>
              <div style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 12 }}>📍 {ride.pickup} → 🏁 {ride.dest}</div>
              <button type="button" className="proDarkCta" onClick={() => void postRide({ ...ride, status: "accepted", dId: myId })}>Aceptar viaje ahora</button>
            </>
          )}
          {ride.status === "accepted" && (
            <div style={{ display: "grid", gap: 9 }}>
              <div style={{ fontSize: 13.5, fontWeight: 800 }}>Recoger pasajero en: {ride.pickup}</div>
              <a className="proMapsLink" href={`${H}www.google.com/maps/dir/?api=1&destination=${ride.pickupLat},${ride.pickupLng}`} target="_blank" rel="noreferrer">🧭 Abrir origen en Google Maps</a>
              <div style={{ display: "flex", gap: 6 }}>
                <input value={msg} onChange={(e) => setMsg(e.target.value)} onKeyDown={(e) => e.key === "Enter" && sendMsg()} placeholder="Mensaje al pasajero…" style={{ flex: 1, padding: "9px 11px", borderRadius: 10, border: "1px solid #cbd5e1", fontSize: 13, outline: "none" }} />
                <button type="button" onClick={sendMsg} style={{ padding: "0 12px", borderRadius: 10, border: "none", background: "#0f172a", color: "#fff", fontWeight: 800, cursor: "pointer" }}>Enviar</button>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <input value={drvPin} onChange={(e) => setDrvPin(e.target.value.replace(/\D/g, "").slice(0, 4))} maxLength={4} inputMode="numeric" placeholder="PIN 4 dígitos" style={{ flex: 1, padding: "11px 12px", borderRadius: 12, border: "1.5px solid #94a3b8", fontSize: 14, fontWeight: 800, outline: "none" }} />
                <button type="button" onClick={() => drvPin.trim() === String(ride.pin) ? void postRide({ ...ride, status: "started" }) : onAlert("⚠️", "PIN incorrecto", "Verifica el PIN de 4 dígitos con el pasajero")} style={{ padding: "0 16px", borderRadius: 12, border: "none", background: "#10b981", color: "#fff", fontWeight: 800, cursor: "pointer" }}>Iniciar con PIN</button>
              </div>
            </div>
          )}
          {ride.status === "started" && (
            <div style={{ display: "grid", gap: 9 }}>
              <div style={{ fontSize: 13.5, fontWeight: 800 }}>En curso hacia: {ride.dest}</div>
              <a className="proMapsLink" href={`${H}www.google.com/maps/dir/?api=1&destination=${ride.destLat},${ride.destLng}`} target="_blank" rel="noreferrer">🧭 Abrir destino en Google Maps</a>
              <button type="button" className="proPrimaryCta" style={{ marginTop: 0 }} onClick={() => { onAddEarn(Number(ride.price || 0)); setDrvPin(""); void postRide({ ...ride, status: "completed" }); }}>Finalizar y cobrar ${ride.price} MXN</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
