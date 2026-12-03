import { useState } from "react";
import { postDriverRecord } from "./proSync";
import { unlockAdmin } from "./proTypes";
import type { DriverRecord, NavApp, UserProfile } from "./proTypes";

interface Props { savedUsers: UserProfile[]; driversRegistry: Record<string, DriverRecord>; onSelectUser: (u: UserProfile) => void; onAdminUnlock: (proof: string) => void }

export function AuthView({ savedUsers, driversRegistry, onSelectUser, onAdminUnlock }: Props) {
  const [tab, setTab] = useState<"passenger" | "driver" | "admin">("passenger");
  const [name, setName] = useState(""), [phone, setPhone] = useState("");
  const [vehicle, setVehicle] = useState(""), [plates, setPlates] = useState("");
  const [navApp, setNavApp] = useState<NavApp>("waze");
  const [adminPw, setAdminPw] = useState(""), [showPw, setShowPw] = useState(false), [err, setErr] = useState("");

  const submitUser = () => {
    const cleanName = name.trim(), digits = phone.replace(/\D/g, "").slice(-10);
    if (cleanName.length < 2) { setErr("Escribe tu nombre y apellido."); return; }
    if (digits.length < 10) { setErr("Ingresa un celular válido de 10 dígitos."); return; }
    if (tab === "driver" && (!vehicle.trim() || !plates.trim())) { setErr("Ingresa tu vehículo/color y placas."); return; }

    const id = `${tab === "driver" ? "drv" : "pas"}_${digits}`;
    if (tab === "passenger") { onSelectUser({ id, role: "passenger", name: cleanName, phone: digits }); return; }

    const ex = driversRegistry[id], cleanVeh = vehicle.trim(), cleanPlt = plates.trim().toUpperCase();
    const status = ex?.status === "approved" ? "approved" : ex?.status === "rejected" ? "rejected" : "pending";
    if (status === "pending") void postDriverRecord({ id, name: cleanName, phone: digits, vehicle: cleanVeh, plates: cleanPlt, navApp, status: "pending", updatedAt: Date.now() });
    onSelectUser({ id, role: "driver", name: cleanName, phone: digits, vehicle: cleanVeh, plates: cleanPlt, navApp, approvalStatus: status, approvalProof: ex?.proof, decidedAt: ex?.decidedAt });
  };

  const submitAdmin = async () => {
    const proof = await unlockAdmin(adminPw);
    if (!proof) { setErr("Contraseña maestra incorrecta."); return; }
    setErr(""); setAdminPw(""); onAdminUnlock(proof);
  };

  return (
    <div className="card">
      <div style={{ marginBottom: 14 }}><h2 style={{ fontSize: 19, fontWeight: 900 }}>Acceso RUTA</h2><p style={{ fontSize: 13, color: "#64748b", marginTop: 3 }}>Pasajeros, conductores verificados y administración.</p></div>
      {tab !== "admin" && savedUsers.length > 0 && (
        <div style={{ marginBottom: 14 }}>
          <span className="fieldLabel">Cuentas en este dispositivo</span>
          <div style={{ display: "grid", gap: 6 }}>
            {savedUsers.map((u) => {
              const reg = driversRegistry[u.id], st = u.role === "driver" ? (reg?.status || u.approvalStatus || "pending") : null;
              return (
                <button key={u.id} type="button" className="suggestItem" style={{ border: "1px solid #cbd5e1", borderRadius: 12 }} onClick={() => onSelectUser(reg ? { ...u, approvalStatus: reg.status, approvalProof: reg.proof, decidedAt: reg.decidedAt } : u)}>
                  <span>{u.role === "driver" ? "🚘" : "🙋"}</span>
                  <div style={{ flex: 1 }}><b>{u.name} · {u.role === "driver" ? (st === "approved" ? "Conductor Aprobado ✅" : st === "rejected" ? "Suspendido 🚫" : "Pendiente ⏳") : "Pasajero"}</b><small>Tel. {u.phone}{u.plates ? ` · ${u.vehicle} (${u.plates})` : ""}</small></div>
                </button>
              );
            })}
          </div>
        </div>
      )}
      <div className="roleTabs" style={{ gridTemplateColumns: "1fr 1fr 1fr" }}>
        <button type="button" className={tab === "passenger" ? "roleTab active" : "roleTab"} onClick={() => { setTab("passenger"); setErr(""); }}>🙋 Pasajero</button>
        <button type="button" className={tab === "driver" ? "roleTab active" : "roleTab"} onClick={() => { setTab("driver"); setErr(""); }}>🚘 Conductor</button>
        <button type="button" className={tab === "admin" ? "roleTab active" : "roleTab"} onClick={() => { setTab("admin"); setErr(""); }}>🛡️ Admin</button>
      </div>
      {tab === "admin" ? (
        <div style={{ display: "grid", gap: 10 }}>
          <div><label className="fieldLabel">Contraseña maestra del Administrador</label><div style={{ display: "flex", gap: 6 }}><input className="textInput" type={showPw ? "text" : "password"} value={adminPw} onChange={(e) => setAdminPw(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void submitAdmin()} placeholder="Ingresa la contraseña maestra…" /><button type="button" className="ghostBtn" onClick={() => setShowPw((v) => !v)}>{showPw ? "Ocultar" : "Ver"}</button></div></div>
          {err && <div style={{ fontSize: 12.5, color: "#dc2626", fontWeight: 700 }}>{err}</div>}
          <button type="button" className="btnDark" onClick={() => void submitAdmin()}>Entrar al Panel de Administrador</button>
        </div>
      ) : (
        <div style={{ display: "grid", gap: 10 }}>
          <div><label className="fieldLabel">Nombre completo</label><input className="textInput" value={name} onChange={(e) => setName(e.target.value)} placeholder={tab === "driver" ? "Ej. Roberto Méndez" : "Ej. Ana López"} /></div>
          <div><label className="fieldLabel">Teléfono celular (10 dígitos)</label><input className="textInput" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Ej. 2221234567" /></div>
          {tab === "driver" && (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 8 }}>
                <div><label className="fieldLabel">Vehículo y color</label><input className="textInput" value={vehicle} onChange={(e) => setVehicle(e.target.value)} placeholder="Versa Blanco" /></div>
                <div><label className="fieldLabel">Placas</label><input className="textInput" value={plates} onChange={(e) => setPlates(e.target.value)} placeholder="PUE-842-B" /></div>
              </div>
              <div><label className="fieldLabel">Mapa preferido para navegar</label><div className="navGrid"><button type="button" className={navApp === "waze" ? "wazeBtn pref" : "wazeBtn"} style={{ cursor: "pointer" }} onClick={() => setNavApp("waze")}>🟣 Waze</button><button type="button" className={navApp === "gmaps" ? "gmapsBtn pref" : "gmapsBtn"} style={{ cursor: "pointer" }} onClick={() => setNavApp("gmaps")}>🔵 Google Maps</button></div></div>
              <div style={{ fontSize: 12, color: "#475569", background: "#f8fafc", padding: "8px 10px", borderRadius: 10, border: "1px solid #e2e8f0" }}>🔒 Tu solicitud será revisada y aprobada por el <b>Administrador</b> antes de aceptar pasajeros.</div>
            </>
          )}
          {err && <div style={{ fontSize: 12.5, color: "#dc2626", fontWeight: 700 }}>{err}</div>}
          <button type="button" className="btnPrimary" onClick={submitUser}>{tab === "driver" ? "Enviar solicitud de Conductor" : "Ingresar como Pasajero"}</button>
        </div>
      )}
    </div>
  );
}
