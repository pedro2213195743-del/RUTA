import { useState } from "react";
import type { NavApp, UserProfile } from "./proTypes";

interface Props { savedUsers: UserProfile[]; onSelectUser: (u: UserProfile) => void }

export function AuthView({ savedUsers, onSelectUser }: Props) {
  const [role, setRole] = useState<"passenger" | "driver">("passenger");
  const [name, setName] = useState(""), [phone, setPhone] = useState("");
  const [vehicle, setVehicle] = useState(""), [plates, setPlates] = useState("");
  const [navApp, setNavApp] = useState<NavApp>("waze"), [err, setErr] = useState("");

  const submit = () => {
    const cleanName = name.trim();
    const digits = phone.replace(/\D/g, "").slice(-10);
    if (cleanName.length < 2) { setErr("Escribe tu nombre y apellido."); return; }
    if (digits.length < 10) { setErr("Ingresa un celular válido de 10 dígitos."); return; }
    if (role === "driver" && (!vehicle.trim() || !plates.trim())) { setErr("Ingresa tu vehículo/color y placas."); return; }
    onSelectUser({
      id: `${role === "driver" ? "drv" : "pas"}_${digits}`,
      role, name: cleanName, phone: digits,
      vehicle: role === "driver" ? vehicle.trim() : undefined,
      plates: role === "driver" ? plates.trim().toUpperCase() : undefined,
      navApp: role === "driver" ? navApp : undefined
    });
  };

  return (
    <div className="card">
      <div style={{ marginBottom: 14 }}>
        <h2 style={{ fontSize: 19, fontWeight: 900 }}>Registro e Ingreso RUTA</h2>
        <p style={{ fontSize: 13, color: "#64748b", marginTop: 3 }}>Elige tu perfil de Pasajero o Conductor.</p>
      </div>
      {savedUsers.length > 0 && (
        <div style={{ marginBottom: 14 }}>
          <span className="fieldLabel">Cuentas registradas en este dispositivo</span>
          <div style={{ display: "grid", gap: 6 }}>
            {savedUsers.map((u) => (
              <button key={u.id} type="button" className="suggestItem" style={{ border: "1px solid #cbd5e1", borderRadius: 12 }} onClick={() => onSelectUser(u)}>
                <span>{u.role === "driver" ? "🚘" : "🙋"}</span>
                <div style={{ flex: 1 }}><b>{u.name} · {u.role === "driver" ? "Conductor" : "Pasajero"}</b><small>Tel. {u.phone}{u.plates ? ` · ${u.vehicle} (${u.plates})` : ""}</small></div>
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="roleTabs">
        <button type="button" className={role === "passenger" ? "roleTab active" : "roleTab"} onClick={() => { setRole("passenger"); setErr(""); }}>🙋 Pasajero</button>
        <button type="button" className={role === "driver" ? "roleTab active" : "roleTab"} onClick={() => { setRole("driver"); setErr(""); }}>🚘 Conductor</button>
      </div>
      <div style={{ display: "grid", gap: 10 }}>
        <div><label className="fieldLabel">Nombre completo</label><input className="textInput" value={name} onChange={(e) => setName(e.target.value)} placeholder={role === "driver" ? "Ej. Roberto Méndez" : "Ej. Ana López"} /></div>
        <div><label className="fieldLabel">Teléfono celular (10 dígitos)</label><input className="textInput" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Ej. 2221234567" /></div>
        {role === "driver" && (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 8 }}>
              <div><label className="fieldLabel">Vehículo y color</label><input className="textInput" value={vehicle} onChange={(e) => setVehicle(e.target.value)} placeholder="Versa Blanco" /></div>
              <div><label className="fieldLabel">Placas</label><input className="textInput" value={plates} onChange={(e) => setPlates(e.target.value)} placeholder="PUE-842-B" /></div>
            </div>
            <div>
              <label className="fieldLabel">Mapa preferido para navegar</label>
              <div className="navGrid">
                <button type="button" className={navApp === "waze" ? "wazeBtn pref" : "wazeBtn"} style={{ cursor: "pointer" }} onClick={() => setNavApp("waze")}>🟣 Waze</button>
                <button type="button" className={navApp === "gmaps" ? "gmapsBtn pref" : "gmapsBtn"} style={{ cursor: "pointer" }} onClick={() => setNavApp("gmaps")}>🔵 Google Maps</button>
              </div>
            </div>
          </>
        )}
        {err && <div style={{ fontSize: 12.5, color: "#dc2626", fontWeight: 700 }}>{err}</div>}
        <button type="button" className="btnPrimary" onClick={submit}>{role === "driver" ? "Registrarme como Conductor" : "Registrarme como Pasajero"}</button>
      </div>
    </div>
  );
}
