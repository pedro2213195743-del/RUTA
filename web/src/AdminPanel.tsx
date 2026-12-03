import { useState } from "react";
import { Avatar } from "./CameraBox";
import { loadLocalDocs } from "./proTypes";
import type { ApprovalStatus, DriverRecord, UserProfile } from "./proTypes";

function DocPreviewBox({ src, fallback, label, onZoom }: { src?: string; fallback?: string; label: string; onZoom: (s: string, t: string) => void }) {
  const [err, setErr] = useState(false);
  const active = (!err && src) ? src : (fallback || "");
  if (!active) {
    return (
      <div className="adminDocCard" style={{ cursor: "default", opacity: 0.7 }}>
        <div style={{ height: 68, display: "flex", alignItems: "center", justifyContent: "center", background: "#f1f5f9", borderRadius: 7, fontSize: 11, color: "#64748b", fontWeight: 700, padding: 4 }}>Sin imagen</div>
        <span>{label}</span>
      </div>
    );
  }
  return (
    <div className="adminDocCard" onClick={() => onZoom(active, label)}>
      <img src={active} alt={label} onError={() => setErr(true)} />
      <span>🔍 {label}</span>
    </div>
  );
}

export function PendingDriverCard({ user, onResend, onEditDocs, onZoom }: { user: UserProfile; onResend: () => void; onEditDocs: () => void; onZoom: (s: string, t: string) => void }) {
  const rejected = user.approvalStatus === "rejected";
  const local = loadLocalDocs(user.id);
  return (
    <div className="card" style={{ textAlign: "center", display: "grid", gap: 12 }}>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
        <Avatar userId={user.id} src={user.selfieUrl} thumb={user.selfieThumb} name={user.name} size={66} onZoom={onZoom} />
        <span style={{ fontSize: 11.5, fontWeight: 800, padding: "4px 10px", borderRadius: 999, background: rejected ? "#fee2e2" : "#fef3c7", color: rejected ? "#b91c1c" : "#92400e" }}>
          {rejected ? "🚫 Cuenta no autorizada" : "⏳ Validación documental en proceso"}
        </span>
      </div>
      <div>
        <h3 style={{ fontSize: 17, fontWeight: 900 }}>{user.name}</h3>
        <p style={{ fontSize: 12.5, color: "#475569", marginTop: 4, lineHeight: 1.45 }}>
          {rejected
            ? "El administrador rechazó o suspendió tu registro. Puedes actualizar tu selfie e identificación oficial para nueva revisión."
            : "Tus fotografías (selfie e identificación por ambos lados) fueron enviadas al Administrador para autorizar tu acceso."}
        </p>
      </div>
      <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 14, padding: 10, textAlign: "left", fontSize: 12.5 }}>
        <div><b>Unidad:</b> {user.vehicle} · Placas <b>{user.plates}</b> · Tel. {user.phone}</div>
        <div className="adminDocStrip" style={{ marginBottom: 2 }}>
          <DocPreviewBox src={local.selfie || user.selfieUrl} fallback={user.selfieThumb} label="Selfie" onZoom={onZoom} />
          <DocPreviewBox src={local.idFront || user.idFrontUrl} label="ID Frente" onZoom={onZoom} />
          <DocPreviewBox src={local.idBack || user.idBackUrl} label="ID Reverso" onZoom={onZoom} />
        </div>
      </div>
      <div className="navGrid">
        <button type="button" className="ghostBtn" onClick={onEditDocs}>✏️ Actualizar fotos</button>
        {!rejected ? (
          <button type="button" className="btnDark" style={{ height: 38, fontSize: 12.5 }} onClick={onResend}>🔄 Reenviar aviso</button>
        ) : (
          <button type="button" className="btnPrimary" style={{ height: 38, fontSize: 12.5 }} onClick={onEditDocs}>Enviar de nuevo</button>
        )}
      </div>
    </div>
  );
}

interface AdminProps {
  adminProof: string;
  drivers: Record<string, DriverRecord>;
  activeRidesCount: number;
  onDecide: (rec: DriverRecord, status: ApprovalStatus) => void;
  onZoom: (src: string, title: string) => void;
}

export function AdminPanel({ adminProof, drivers, activeRidesCount, onDecide, onZoom }: AdminProps) {
  const [name, setName] = useState(""), [phone, setPhone] = useState("");
  const [vehicle, setVehicle] = useState(""), [plates, setPlates] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const all = Object.values(drivers).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  const pending = all.filter((d) => d.status === "pending");
  const approved = all.filter((d) => d.status === "approved");
  const rejected = all.filter((d) => d.status === "rejected");

  const manualApprove = () => {
    const digits = phone.replace(/\D/g, "").slice(-10);
    if (name.trim().length < 2 || digits.length < 10 || !vehicle.trim() || !plates.trim()) return;
    const rec: DriverRecord = {
      id: `drv_${digits}`, name: name.trim(), phone: digits,
      vehicle: vehicle.trim(), plates: plates.trim().toUpperCase(),
      navApp: "waze", status: "approved", proof: adminProof,
      decidedAt: Date.now(), updatedAt: Date.now()
    };
    onDecide(rec, "approved");
    setName(""); setPhone(""); setVehicle(""); setPlates(""); setShowAdd(false);
  };

  const decide = (d: DriverRecord, st: ApprovalStatus) => {
    onDecide({ ...d, status: st, isResubmit: false, proof: adminProof, decidedAt: Date.now(), updatedAt: Date.now() }, st);
  };

  const renderDocStrip = (d: DriverRecord) => {
    const loc = loadLocalDocs(d.id);
    return (
      <div className="adminDocStrip">
        <DocPreviewBox src={loc.selfie || d.selfieUrl} fallback={d.selfieThumb} label={`Selfie · ${d.name}`} onZoom={onZoom} />
        <DocPreviewBox src={loc.idFront || d.idFrontUrl} label={`ID Frente · ${d.name}`} onZoom={onZoom} />
        <DocPreviewBox src={loc.idBack || d.idBackUrl} label={`ID Reverso · ${d.name}`} onZoom={onZoom} />
      </div>
    );
  };

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div className="card">
        <div className="driverHero" style={{ marginBottom: 12 }}>
          <div>
            <div style={{ fontSize: 11, fontWeight: 800, color: "#94a3b8", textTransform: "uppercase" }}>Panel Maestro de Validación</div>
            <div style={{ fontSize: 18.5, fontWeight: 900, marginTop: 2 }}>Conductores e Identificaciones</div>
          </div>
          <button type="button" className="ghostBtn" style={{ background: "#10b981", color: "#fff", border: "none" }} onClick={() => setShowAdd((v) => !v)}>
            {showAdd ? "Cerrar" : "+ Dar de alta"}
          </button>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, textAlign: "center" }}>
          <div style={{ background: "#fffbeb", border: "1px solid #fde68a", borderRadius: 12, padding: "9px 6px" }}><div style={{ fontSize: 19, fontWeight: 900, color: "#b45309" }}>{pending.length}</div><div style={{ fontSize: 11, fontWeight: 800, color: "#92400e" }}>Por validar</div></div>
          <div style={{ background: "#ecfdf5", border: "1px solid #a7f3d0", borderRadius: 12, padding: "9px 6px" }}><div style={{ fontSize: 19, fontWeight: 900, color: "#047857" }}>{approved.length}</div><div style={{ fontSize: 11, fontWeight: 800, color: "#065f46" }}>Aprobados</div></div>
          <div style={{ background: "#f8fafc", border: "1px solid #cbd5e1", borderRadius: 12, padding: "9px 6px" }}><div style={{ fontSize: 19, fontWeight: 900, color: "#0f172a" }}>{activeRidesCount}</div><div style={{ fontSize: 11, fontWeight: 800, color: "#475569" }}>Viajes hoy</div></div>
        </div>

        {showAdd && (
          <div style={{ marginTop: 12, padding: 12, background: "#f8fafc", borderRadius: 14, border: "1px solid #cbd5e1", display: "grid", gap: 8 }}>
            <span className="fieldLabel">Pre-autorizar conductor por número celular</span>
            <input className="textInput" value={name} onChange={(e) => setName(e.target.value)} placeholder="Nombre completo del conductor" />
            <input className="textInput" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Celular 10 dígitos" />
            <div style={{ display: "grid", gridTemplateColumns: "1.3fr 1fr", gap: 8 }}>
              <input className="textInput" value={vehicle} onChange={(e) => setVehicle(e.target.value)} placeholder="Vehículo y color" />
              <input className="textInput" value={plates} onChange={(e) => setPlates(e.target.value)} placeholder="Placas" />
            </div>
            <button type="button" className="btnPrimary" onClick={manualApprove}>✅ Guardar y Pre-Autorizar</button>
          </div>
        )}
      </div>

      <div className="card">
        <span className="fieldLabel">Solicitudes pendientes — revisa selfie e INE ambos lados ({pending.length})</span>
        {pending.length === 0 ? (
          <div style={{ fontSize: 13, color: "#64748b", padding: "10px 0" }}>No hay solicitudes pendientes por validar.</div>
        ) : pending.map((d) => (
          <div key={d.id} className="reqItem">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 9, minWidth: 0 }}>
                <Avatar userId={d.id} src={d.selfieUrl} thumb={d.selfieThumb} name={d.name} size={46} onZoom={onZoom} />
                <div style={{ minWidth: 0 }}>
                  <b style={{ fontSize: 14, display: "block" }}>{d.name}</b>
                  <span style={{ fontSize: 12, color: "#334155" }}>{d.vehicle} · Placas <b>{d.plates}</b></span>
                </div>
              </div>
              <a className="ghostBtn" style={{ textDecoration: "none", padding: "5px 9px" }} href={`tel:${d.phone}`}>📞 {d.phone}</a>
            </div>
            {renderDocStrip(d)}
            <div className="navGrid">
              <button type="button" className="ghostBtn" style={{ color: "#dc2626", borderColor: "#fecaca", background: "#fef2f2" }} onClick={() => decide(d, "rejected")}>✕ Rechazar</button>
              <button type="button" className="btnPrimary" style={{ height: 40, fontSize: 13.5 }} onClick={() => decide(d, "approved")}>✅ Validar y Aprobar</button>
            </div>
          </div>
        ))}
      </div>

      {(approved.length > 0 || rejected.length > 0) && (
        <div className="card">
          <span className="fieldLabel">Padrón de conductores ({approved.length} activos · {rejected.length} bloqueados)</span>
          {[...approved, ...rejected].map((d) => (
            <div key={d.id} style={{ padding: "10px 0", borderBottom: "1px solid #f1f5f9" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 9, minWidth: 0 }}>
                  <Avatar userId={d.id} src={d.selfieUrl} thumb={d.selfieThumb} name={d.name} size={40} onZoom={onZoom} />
                  <div style={{ minWidth: 0 }}>
                    <b style={{ fontSize: 13.5 }}>{d.status === "approved" ? "✅" : "🚫"} {d.name}</b>
                    <div style={{ fontSize: 12, color: "#64748b" }}>{d.vehicle} ({d.plates}) · Tel. {d.phone}</div>
                  </div>
                </div>
                <div style={{ display: "flex", gap: 5 }}>
                  <button type="button" className="ghostBtn" style={{ padding: "6px 8px" }} onClick={() => setExpandedId(expandedId === d.id ? null : d.id)}>🪪 ID</button>
                  {d.status === "approved"
                    ? <button type="button" className="ghostBtn" style={{ color: "#dc2626" }} onClick={() => decide(d, "rejected")}>Suspender</button>
                    : <button type="button" className="ghostBtn" style={{ color: "#059669" }} onClick={() => decide(d, "approved")}>Aprobar</button>}
                </div>
              </div>
              {expandedId === d.id && renderDocStrip(d)}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
