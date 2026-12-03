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
  const [selfieForSaved, setSelfieForSaved] = useState<UserProfile | null>(null);
  const [adminPw, setAdminPw] = useState(""), [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");

  useEffect(() => {
    if (!initialDraft) return;
    const d = loadLocalDocs(initialDraft.id);
    setTab(initialDraft.role); setName(initialDraft.name); setPhone(initialDraft.phone);
    setVehicle(initialDraft.vehicle || ""); setPlates(initialDraft.plates || "");
    setSelfie(d.selfie || ""); setIdFront(d.idFront || ""); setIdBack(d.idBack || "");
  }, [initialDraft?.id]);

  const savedPassenger = savedUsers.find((u) => u.role === "passenger") || null;
  const savedDriverRaw = savedUsers.find((u) => u.role === "driver") || null;
  const drvReg = savedDriverRaw ? driversRegistry[savedDriverRaw.id] : undefined;
  const savedDriver: UserProfile | null = savedDriverRaw
    ? {
        ...savedDriverRaw,
        approvalStatus: drvReg?.status || savedDriverRaw.approvalStatus || "pending",
        approvalProof: drvReg?.proof || savedDriverRaw.approvalProof,
        decidedAt: drvReg?.decidedAt || savedDriverRaw.decidedAt,
        selfieUrl: drvReg?.selfieUrl || savedDriverRaw.selfieUrl,
        selfieThumb: drvReg?.selfieThumb || savedDriverRaw.selfieThumb,
        idFrontUrl: drvReg?.idFrontUrl || savedDriverRaw.idFrontUrl,
        idBackUrl: drvReg?.idBackUrl || savedDriverRaw.idBackUrl
      }
    : null;

  const hasUserSelfie = (u: UserProfile | null) => {
    if (!u) return false;
    const d = loadLocalDocs(u.id);
    return Boolean(d.selfie || u.selfieUrl || u.selfieThumb);
  };

  const completeQuickSelfie = async (target: UserProfile, img: string) => {
    setBusy(true);
    const thumb = await makeMicroThumb(img);
    const sUrl = await uploadMedia(img, `${target.id}_selfie`);
    const prevDocs = loadLocalDocs(target.id);
    saveLocalDocs(target.id, { ...prevDocs, selfie: img, selfieUrl: sUrl, selfieThumb: thumb, uploadedAt: Date.now() });
    setBusy(false);
    setSelfieForSaved(null);
    onSelectUser({ ...target, selfieUrl: sUrl, selfieThumb: thumb });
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

  const passengerAlreadyRegistered = Boolean(savedPassenger && !initialDraft);
  const driverApproved = Boolean(savedDriver && savedDriver.approvalStatus === "approved" && !initialDraft);
  const driverPending = Boolean(savedDriver && savedDriver.approvalStatus === "pending" && !initialDraft);

  return (
    <div className="card">
      {(camTarget || selfieForSaved) && (
        <LiveCameraModal
          mode={selfieForSaved || camTarget === "selfie" ? "selfie" : "id"}
          title={selfieForSaved || camTarget === "selfie" ? "Selfie en vivo de verificación" : camTarget === "front" ? "Identificación Oficial · Frente" : "Identificación Oficial · Reverso"}
          onCapture={(img) => {
            if (selfieForSaved) { void completeQuickSelfie(selfieForSaved, img); return; }
            if (camTarget === "selfie") setSelfie(img);
            else if (camTarget === "front") setIdFront(img);
            else setIdBack(img);
          }}
          onClose={() => { setCamTarget(null); setSelfieForSaved(null); }}
        />
      )}

      <div style={{ marginBottom: 12 }}>
        <h2 style={{ fontSize: 19, fontWeight: 900 }}>Acceso RUTA</h2>
        <p style={{ fontSize: 12.5, color: "#64748b", marginTop: 2 }}>Selecciona tu perfil activo en este dispositivo.</p>
      </div>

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
      ) : tab === "passenger" && passengerAlreadyRegistered && savedPassenger ? (
        <div style={{ display: "grid", gap: 12 }}>
          <div className="personBanner" style={{ background: "#ecfdf5", borderColor: "#10b981", padding: 14 }}>
            <Avatar userId={savedPassenger.id} src={savedPassenger.selfieUrl} thumb={savedPassenger.selfieThumb} name={savedPassenger.name} size={56} onZoom={onZoom} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: "#047857", textTransform: "uppercase" }}>Cuenta de Pasajero Registrada ✅</div>
              <b style={{ fontSize: 16, display: "block", marginTop: 2 }}>{savedPassenger.name}</b>
              <span style={{ fontSize: 12.5, color: "#334155" }}>Tel. {savedPassenger.phone}</span>
            </div>
          </div>
          {hasUserSelfie(savedPassenger) ? (
            <button type="button" className="btnPrimary" onClick={() => onSelectUser(savedPassenger)}>
              Entrar a pedir taxi como {savedPassenger.name.split(" ")[0]}
            </button>
          ) : (
            <button type="button" className="btnPrimary" disabled={busy} onClick={() => setSelfieForSaved(savedPassenger)}>
              {busy ? "Guardando selfie…" : "📸 Tomar mi selfie en vivo y entrar"}
            </button>
          )}
        </div>
      ) : tab === "driver" && driverApproved && savedDriver ? (
        <div style={{ display: "grid", gap: 12 }}>
          <div className="personBanner" style={{ background: "#ecfdf5", borderColor: "#10b981", padding: 14 }}>
            <Avatar userId={savedDriver.id} src={savedDriver.selfieUrl} thumb={savedDriver.selfieThumb} name={savedDriver.name} size={56} onZoom={onZoom} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: "#047857", textTransform: "uppercase" }}>Conductor Aprobado ✅</div>
              <b style={{ fontSize: 16, display: "block", marginTop: 2 }}>{savedDriver.name}</b>
              <span style={{ fontSize: 12.5, color: "#334155" }}>{savedDriver.vehicle} · Placas <b>{savedDriver.plates}</b></span>
            </div>
          </div>
          {hasUserSelfie(savedDriver) ? (
            <button type="button" className="btnPrimary" onClick={() => onSelectUser(savedDriver)}>
              Entrar a Modo Conductor
            </button>
          ) : (
            <button type="button" className="btnPrimary" disabled={busy} onClick={() => setSelfieForSaved(savedDriver)}>
              {busy ? "Guardando selfie…" : "📸 Tomar mi selfie en vivo y entrar"}
            </button>
          )}
        </div>
      ) : tab === "driver" && driverPending && savedDriver ? (
        <div style={{ display: "grid", gap: 12 }}>
          <div className="personBanner" style={{ background: "#fffbeb", borderColor: "#fde68a", padding: 14 }}>
            <Avatar userId={savedDriver.id} src={savedDriver.selfieUrl} thumb={savedDriver.selfieThumb} name={savedDriver.name} size={54} onZoom={onZoom} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: "#b45309", textTransform: "uppercase" }}>Solicitud en revisión ⏳</div>
              <b style={{ fontSize: 15.5, display: "block", marginTop: 2 }}>{savedDriver.name}</b>
              <span style={{ fontSize: 12, color: "#475569" }}>{savedDriver.vehicle} ({savedDriver.plates}) · En espera del Administrador</span>
            </div>
          </div>
          <button type="button" className="btnDark" onClick={() => onSelectUser(savedDriver)}>Ver estado de mi solicitud</button>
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
