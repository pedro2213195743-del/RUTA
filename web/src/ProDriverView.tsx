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
