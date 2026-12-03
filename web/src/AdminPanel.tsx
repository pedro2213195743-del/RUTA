import { useState } from "react";
import type { ApprovalStatus, DriverRecord, UserProfile } from "./proTypes";

export function PendingDriverCard({ user, onResend }: { user: UserProfile; onResend: () => void }) {
  const rejected = user.approvalStatus === "rejected";
  return (
    <div className="card" style={{ textAlign: "center", display: "grid", gap: 12 }}>
      <div style={{ width: 54, height: 54, borderRadius: "50%", margin: "0 auto", background: rejected ? "#fee2e2" : "#fef3c7", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 26 }}>{rejected ? "🚫" : "⏳"}</div>
      <div>
        <h3 style={{ fontSize: 17.5, fontWeight: 900 }}>{rejected ? "Cuenta no autorizada" : "Solicitud en revisión"}</h3>
        <p style={{ fontSize: 13, color: "#475569", marginTop: 5, lineHeight: 1.45 }}>
          {rejected ? "El administrador rechazó o suspendió temporalmente tu acceso para recibir pasajeros." : "Tu solicitud ya fue enviada. El administrador debe aprobar primero tu unidad antes de que puedas conectarte y aceptar pasajeros."}
        </p>
      </div>
      <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 14, padding: 12, textAlign: "left", fontSize: 13 }}>
        <div><b>Conductor:</b> {user.name}</div><div><b>Teléfono:</b> {user.phone}</div><div><b>Unidad:</b> {user.vehicle} · Placas <b>{user.plates}</b></div>
      </div>
      {!rejected && <button type="button" className="btnDark" onClick={onResend}>🔄 Reenviar aviso al Administrador</button>}
    </div>
  );
}

interface AdminProps {
  adminProof: string; drivers: Record<string, DriverRecord>; activeRidesCount: number;
  onDecide: (rec: DriverRecord, status: ApprovalStatus) => void;
}

export function AdminPanel({ adminProof, drivers, activeRidesCount, onDecide }: AdminProps) {
  const [name, setName] = useState(""), [phone, setPhone] = useState("");
  const [vehicle, setVehicle] = useState(""), [plates, setPlates] = useState(""), [showAdd, setShowAdd] = useState(false);

  const all = Object.values(drivers).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const pending = all.filter((d) => d.status === "pending");
  const approved = all.filter((d) => d.status === "approved");
  const rejected = all.filter((d) => d.status === "rejected");

  const manualApprove = () => {
    const digits = phone.replace(/\D/g, "").slice(-10);
    if (name.trim().length < 2 || digits.length < 10 || !vehicle.trim() || !plates.trim()) return;
    onDecide({ id: `drv_${digits}`, name: name.trim(), phone: digits, vehicle: vehicle.trim(), plates: plates.trim().toUpperCase(), navApp: "waze", status: "approved", proof: adminProof, decidedAt: Date.now(), updatedAt: Date.now() }, "approved");
    setName(""); setPhone(""); setVehicle(""); setPlates(""); setShowAdd(false);
  };

  const decide = (d: DriverRecord, st: ApprovalStatus) => onDecide({ ...d, status: st, proof: adminProof, decidedAt: Date.now(), updatedAt: Date.now() }, st);

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div className="card">
        <div className="driverHero" style={{ marginBottom: 12 }}>
          <div><div style={{ fontSize: 11, fontWeight: 800, color: "#94a3b8", textTransform: "uppercase" }}>Panel Maestro</div><div style={{ fontSize: 18.5, fontWeight: 900, marginTop: 2 }}>Autorización de Conductores</div></div>
          <button type="button" className="ghostBtn" style={{ background: "#10b981", color: "#fff", border: "none" }} onClick={() => setShowAdd((v) => !v)}>{showAdd ? "Cerrar" : "+ Dar de alta"}</button>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, textAlign: "center" }}>
          <div style={{ background: "#fffbeb", border: "1px solid #fde68a", borderRadius: 12, padding: "9px 6px" }}><div style={{ fontSize: 19, fontWeight: 900, color: "#b45309" }}>{pending.length}</div><div style={{ fontSize: 11, fontWeight: 800, color: "#92400e" }}>Pendientes</div></div>
          <div style={{ background: "#ecfdf5", border: "1px solid #a7f3d0", borderRadius: 12, padding: "9px 6px" }}><div style={{ fontSize: 19, fontWeight: 900, color: "#047857" }}>{approved.length}</div><div style={{ fontSize: 11, fontWeight: 800, color: "#065f46" }}>Aprobados</div></div>
          <div style={{ background: "#f8fafc", border: "1px solid #cbd5e1", borderRadius: 12, padding: "9px 6px" }}><div style={{ fontSize: 19, fontWeight: 900 }}>{activeRidesCount}</div><div style={{ fontSize: 11, fontWeight: 800, color: "#475569" }}>Viajes</div></div>
        </div>
        {showAdd && (
          <div style={{ marginTop: 12, padding: 12, background: "#f8fafc", borderRadius: 14, border: "1px solid #cbd5e1", display: "grid", gap: 8 }}>
            <span className="fieldLabel">Registrar y aprobar conductor directo</span>
            <input className="textInput" value={name} onChange={(e) => setName(e.target.value)} placeholder="Nombre completo del conductor" />
            <input className="textInput" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Celular 10 dígitos" />
            <div style={{ display: "grid", gridTemplateColumns: "1.3fr 1fr", gap: 8 }}><input className="textInput" value={vehicle} onChange={(e) => setVehicle(e.target.value)} placeholder="Vehículo y color" /><input className="textInput" value={plates} onChange={(e) => setPlates(e.target.value)} placeholder="Placas" /></div>
            <button type="button" className="btnPrimary" onClick={manualApprove}>✅ Guardar y Autorizar Conductor</button>
          </div>
        )}
      </div>

      <div className="card">
        <span className="fieldLabel">Solicitudes pendientes de aprobación ({pending.length})</span>
        {pending.length === 0 ? <div style={{ fontSize: 13, color: "#64748b", padding: "10px 0" }}>No hay solicitudes pendientes en este momento.</div> : pending.map((d) => (
          <div key={d.id} className="reqItem">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}><b>🚘 {d.name}</b><a className="ghostBtn" style={{ textDecoration: "none", padding: "4px 9px" }} href={`tel:${d.phone}`}>📞 {d.phone}</a></div>
            <div style={{ fontSize: 12.5, color: "#334155", marginBottom: 10 }}>Unidad: <b>{d.vehicle}</b> · Placas: <b>{d.plates}</b></div>
            <div className="navGrid">
              <button type="button" className="ghostBtn" style={{ color: "#dc2626", borderColor: "#fecaca", background: "#fef2f2" }} onClick={() => decide(d, "rejected")}>✕ Rechazar</button>
              <button type="button" className="btnPrimary" style={{ height: 38, fontSize: 13.5 }} onClick={() => decide(d, "approved")}>✅ Aprobar</button>
            </div>
          </div>
        ))}
      </div>

      {(approved.length > 0 || rejected.length > 0) && (
        <div className="card">
          <span className="fieldLabel">Padrón de conductores ({approved.length} activos · {rejected.length} bloqueados)</span>
          {[...approved, ...rejected].map((d) => (
            <div key={d.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, padding: "10px 0", borderBottom: "1px solid #f1f5f9" }}>
              <div style={{ minWidth: 0 }}><b style={{ fontSize: 13.5 }}>{d.status === "approved" ? "✅" : "🚫"} {d.name}</b><div style={{ fontSize: 12, color: "#64748b" }}>{d.vehicle} ({d.plates}) · Tel. {d.phone}</div></div>
              {d.status === "approved" ? <button type="button" className="ghostBtn" style={{ color: "#dc2626" }} onClick={() => decide(d, "rejected")}>Suspender</button> : <button type="button" className="ghostBtn" style={{ color: "#059669" }} onClick={() => decide(d, "approved")}>Aprobar</button>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
