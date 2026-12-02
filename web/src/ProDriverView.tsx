import { useState } from "react";
import { H, postRide } from "./proSync";
import type { Msg } from "./proSync";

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
