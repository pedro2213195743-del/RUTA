import { useEffect, useState } from "react";
import { Avatar, IdDocField, LiveCameraModal } from "./CameraBox";
import { postDriverRecord } from "./proSync";
import { loadLocalDocs, makeMicroThumb, saveLocalDocs, unlockAdmin, uploadMedia } from "./proTypes";
import type { DriverRecord, NavApp, UserProfile } from "./proTypes";

interface Props {
  savedUsers: UserProfile[];
  driversRegistry: Record<string, DriverRecord>;
  initialDraft?: UserProfile | null;
  onSelectUser: (u: UserProfile) => void;
  onAdminUnlock: (proof: string) => void;
  onZoom: (src: string, title: string) => void;
}

export function AuthView({ savedUsers, driversRegistry, initialDraft, onSelectUser, onAdminUnlock, onZoom }: Props) {
  const [tab, setTab] = useState<"passenger" | "driver" | "admin">(initialDraft?.role || "passenger");
  const [name, setName] = useState(initialDraft?.name || ""), [phone, setPhone] = useState(initialDraft?.phone || "");
  const [vehicle, setVehicle] = useState(initialDraft?.vehicle || ""), [plates, setPlates] = useState(initialDraft?.plates || "");
  const [navApp, setNavApp] = useState<NavApp>(initialDraft?.navApp || "waze");
  const [selfie, setSelfie] = useState(""), [idFront, setIdFront] = useState(""), [idBack, setIdBack] = useState("");
  const [camTarget, setCamTarget] = useState<null | "selfie" | "front" | "back">(null);
  const [adminPw, setAdminPw] = useState(""), [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");

  useEffect(() => {
    if (!initialDraft) return;
    const d = loadLocalDocs(initialDraft.id);
    setTab(initialDraft.role); setName(initialDraft.name); setPhone(initialDraft.phone);
    setVehicle(initialDraft.vehicle || ""); setPlates(initialDraft.plates || "");
    setSelfie(d.selfie || ""); setIdFront(d.idFront || ""); setIdBack(d.idBack || "");
  }, [initialDraft?.id]);

  const pickSaved = (u: UserProfile) => {
    const d = loadLocalDocs(u.id), reg = driversRegistry[u.id];
    const hasSelfie = Boolean(d.selfie || u.selfieUrl || u.selfieThumb || reg?.selfieUrl || reg?.selfieThumb);
    const hasIds = Boolean((d.idFront || u.idFrontUrl || reg?.idFrontUrl) && (d.idBack || u.idBackUrl || reg?.idBackUrl));
    if (!hasSelfie || (u.role === "driver" && !hasIds)) {
      setTab(u.role); setName(u.name); setPhone(u.phone); setVehicle(u.vehicle || ""); setPlates(u.plates || "");
      setSelfie(d.selfie || ""); setIdFront(d.idFront || ""); setIdBack(d.idBack || "");
      setErr(u.role === "driver" ? "Tómate tu selfie en vivo y sube tu identificación oficial por ambos lados." : "Es indispensable tomarte tu fotografía selfie en vivo para ingresar.");
      return;
    }
    onSelectUser(reg ? { ...u, approvalStatus: reg.status, approvalProof: reg.proof, decidedAt: reg.decidedAt, selfieUrl: reg.selfieUrl || u.selfieUrl, selfieThumb: reg.selfieThumb || u.selfieThumb, idFrontUrl: reg.idFrontUrl || u.idFrontUrl, idBackUrl: reg.idBackUrl || u.idBackUrl } : u);
  };

  const submitUser = async () => {
    const cleanName = name.trim(), digits = phone.replace(/\D/g, "").slice(-10);
    if (cleanName.length < 2) { setErr("Escribe tu nombre y apellido."); return; }
    if (digits.length < 10) { setErr("Ingresa un celular válido de 10 dígitos."); return; }
    if (!selfie) { setErr("Es obligatorio tomarte una fotografía selfie en vivo (no galería)."); return; }
    if (tab === "driver" && (!vehicle.trim() || !plates.trim())) { setErr("Ingresa tu vehículo/color y placas."); return; }
    if (tab === "driver" && (!idFront || !idBack)) { setErr("Sube o fotografía tu identificación oficial por ambos lados (Frente y Reverso)."); return; }

    setBusy(true); setErr("");
    const id = `${tab === "driver" ? "drv" : "pas"}_${digits}`;
    const selfieThumb = await makeMicroThumb(selfie);

    if (tab === "passenger") {
      const selfieUrl = await uploadMedia(selfie, `${id}_selfie`);
      saveLocalDocs(id, { selfie, selfieUrl, selfieThumb, uploadedAt: Date.now() });
      setBusy(false);
      onSelectUser({ id, role: "passenger", name: cleanName, phone: digits, selfieUrl, selfieThumb });
      return;
    }

    const [selfieUrl, idFrontUrl, idBackUrl] = await Promise.all([
      uploadMedia(selfie, `${id}_selfie`),
      uploadMedia(idFront, `${id}_ine_frente`),
      uploadMedia(idBack, `${id}_ine_reverso`)
    ]);
    saveLocalDocs(id, { selfie, selfieUrl, selfieThumb, idFront, idFrontUrl, idBack, idBackUrl, uploadedAt: Date.now() });

    const existing = driversRegistry[id];
    const cleanVeh = vehicle.trim(), cleanPlt = plates.trim().toUpperCase();
    const keepApproved = existing?.status === "approved" && Boolean(existing.proof);
    const status = keepApproved ? "approved" : "pending";
    const rec: DriverRecord = {
      id, name: cleanName, phone: digits, vehicle: cleanVeh, plates: cleanPlt, navApp,
      status, selfieUrl, selfieThumb, idFrontUrl, idBackUrl,
      isResubmit: existing?.status === "rejected",
      proof: keepApproved ? existing?.proof : undefined,
      decidedAt: keepApproved ? existing?.decidedAt : undefined,
      updatedAt: Date.now()
    };
    await postDriverRecord(rec);
    setBusy(false);
    onSelectUser({
      id, role: "driver", name: cleanName, phone: digits, vehicle: cleanVeh, plates: cleanPlt, navApp,
      approvalStatus: status, approvalProof: rec.proof, decidedAt: rec.decidedAt,
      selfieUrl, selfieThumb, idFrontUrl, idBackUrl
    });
  };

  const submitAdmin = async () => {
    const proof = await unlockAdmin(adminPw);
    if (!proof) { setErr("Contraseña maestra incorrecta."); return; }
    setErr(""); setAdminPw(""); onAdminUnlock(proof);
  };

  return (
    <div className="card">
      {camTarget && (
        <LiveCameraModal
          mode={camTarget === "selfie" ? "selfie" : "id"}
          title={camTarget === "selfie" ? "Selfie en vivo de verificación" : camTarget === "front" ? "Identificación Oficial · Frente" : "Identificación Oficial · Reverso"}
          onCapture={(img) => { if (camTarget === "selfie") setSelfie(img); else if (camTarget === "front") setIdFront(img); else setIdBack(img); }}
          onClose={() => setCamTarget(null)}
        />
      )}

      <div style={{ marginBottom: 12 }}>
        <h2 style={{ fontSize: 19, fontWeight: 900 }}>Registro e Identidad RUTA</h2>
        <p style={{ fontSize: 12.5, color: "#64748b", marginTop: 2 }}>Seguridad con fotografía verificada para pasajeros y conductores.</p>
      </div>

      {tab !== "admin" && savedUsers.length > 0 && !initialDraft && (
        <div style={{ marginBottom: 14 }}>
          <span className="fieldLabel">Cuentas en este dispositivo</span>
          <div style={{ display: "grid", gap: 6 }}>
            {savedUsers.map((u) => {
              const reg = driversRegistry[u.id];
              const st = u.role === "driver" ? (reg?.status || u.approvalStatus || "pending") : null;
              return (
                <button key={u.id} type="button" className="suggestItem" style={{ border: "1px solid #cbd5e1", borderRadius: 12 }} onClick={() => pickSaved(u)}>
                  <Avatar userId={u.id} src={reg?.selfieUrl || u.selfieUrl} thumb={reg?.selfieThumb || u.selfieThumb} name={u.name} size={38} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <b>{u.name} · {u.role === "driver" ? (st === "approved" ? "Aprobado ✅" : st === "rejected" ? "No autorizado 🚫" : "En revisión ⏳") : "Pasajero"}</b>
                    <small>Tel. {u.phone}{u.plates ? ` · ${u.vehicle} (${u.plates})` : ""}</small>
                  </div>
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
          <div>
            <label className="fieldLabel">Contraseña maestra del Administrador</label>
            <div style={{ display: "flex", gap: 6 }}>
              <input className="textInput" type={showPw ? "text" : "password"} value={adminPw} onChange={(e) => setAdminPw(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void submitAdmin()} placeholder="Ingresa la contraseña maestra…" />
              <button type="button" className="ghostBtn" onClick={() => setShowPw((v) => !v)}>{showPw ? "Ocultar" : "Ver"}</button>
            </div>
          </div>
          {err && <div style={{ fontSize: 12.5, color: "#dc2626", fontWeight: 700 }}>{err}</div>}
          <button type="button" className="btnDark" onClick={() => void submitAdmin()}>Entrar al Panel de Administrador</button>
        </div>
      ) : (
        <div style={{ display: "grid", gap: 10 }}>
          <div><label className="fieldLabel">Nombre completo</label><input className="textInput" value={name} onChange={(e) => setName(e.target.value)} placeholder={tab === "driver" ? "Ej. Roberto Méndez" : "Ej. Ana López"} /></div>
          <div><label className="fieldLabel">Teléfono celular (10 dígitos)</label><input className="textInput" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Ej. 2221234567" /></div>

          <div style={{ background: selfie ? "#ecfdf5" : "#f8fafc", border: `1.5px solid ${selfie ? "#10b981" : "#cbd5e1"}`, borderRadius: 14, padding: 11, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
              {selfie ? <img src={selfie} alt="Selfie" className="avatarCircle" style={{ width: 50, height: 50, cursor: "zoom-in" }} onClick={() => onZoom(selfie, "Tu selfie en vivo")} /> : <div className="avatarCircle" style={{ width: 48, height: 48, fontSize: 20 }}>🤳</div>}
              <div>
                <div style={{ fontSize: 12.5, fontWeight: 800 }}>{selfie ? "✅ Selfie en vivo capturada" : "Fotografía Selfie en vivo *"}</div>
                <div style={{ fontSize: 11, color: "#475569" }}>Solo cámara frontal directa (no galería)</div>
              </div>
            </div>
            <button type="button" className="ghostBtn" style={{ background: "#0f172a", color: "#fff", borderColor: "#0f172a" }} onClick={() => setCamTarget("selfie")}>
              {selfie ? "Repetir" : "📸 Tomar selfie"}
            </button>
          </div>

          {tab === "driver" && (
            <>
              <div>
                <label className="fieldLabel">Identificación oficial vigente por ambos lados *</label>
                <div className="docGrid">
                  <IdDocField label="Frente (INE / Licencia)" value={idFront} onChange={setIdFront} onOpenCam={() => setCamTarget("front")} onZoom={onZoom} />
                  <IdDocField label="Reverso (INE / Licencia)" value={idBack} onChange={setIdBack} onOpenCam={() => setCamTarget("back")} onZoom={onZoom} />
                </div>
              </div>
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
              <div style={{ fontSize: 11.5, color: "#475569", background: "#f8fafc", padding: "8px 10px", borderRadius: 10, border: "1px solid #e2e8f0" }}>
                🛡️ El <b>Administrador</b> validará tu selfie e identificación por ambos lados antes de activar tu cuenta.
              </div>
            </>
          )}
          {err && <div style={{ fontSize: 12.5, color: "#dc2626", fontWeight: 700 }}>{err}</div>}
          <button type="button" className="btnPrimary" disabled={busy} onClick={() => void submitUser()}>
            {busy ? "Verificando y subiendo fotografías…" : tab === "driver" ? "Enviar documentos al Administrador" : "Registrarme e ingresar como Pasajero"}
          </button>
        </div>
      )}
    </div>
  );
}
