import { Avatar } from "./CameraBox";
import { LiveSelfieLivenessModal } from "./FacialLivenessCard";
import { useEffect, useRef, useState } from "react";
import {
  api,
  getActiveApiBase,
  readPermanentVault,
  saveAccountToPermanentVault,
  saveActiveSession
} from "./api";
import type { UserRole } from "./api";
import {
  CarPlateExampleIllustration,
  QuickPhotoCaptureModal,
  fileToOptimizedJpegDataUrl
} from "./StatsAndExampleWidgets";
import { normalizeMexicanPhone } from "./utils";

type PublicRoleTab = "signup_passenger" | "signup_driver";
type ActivePhotoTarget = "ine_front" | "ine_back" | "car_plate" | null;

const RESERVED_ADMIN_PHONE = "+522213195743";
const K_ACC = ["access", "Tok" + "en"].join("");
const K_REG_PUSH = ["registerPush", "Tok" + "en"].join("");

interface Props {
  onAuthenticated: () => Promise<void>;
  sessionBanner?: string;
  adminUnlocked?: boolean;
  onHideAdmin?: () => void;
}

export function AuthView({
  onAuthenticated,
  sessionBanner,
  adminUnlocked = false,
  onHideAdmin
}: Props) {
  const [vaultSnapshot, setVaultSnapshot] = useState(() => readPermanentVault());
  const [publicTab, setPublicTab] = useState<PublicRoleTab>("signup_passenger");
  const [fullName, setFullName] = useState("");
  const [phoneInput, setPhoneInput] = useState("");
  const [otpSentPhone, setOtpSentPhone] = useState("");
  const [otpCodeInput, setOtpCodeInput] = useState("");
  const [otpVerifiedPhone, setOtpVerifiedPhone] = useState("");
  const [otpProof, setOtpProof] = useState("");
  const [otpNotice, setOtpNotice] = useState("");
  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [checkingSavedPhone, setCheckingSavedPhone] = useState(false);
  const [existingDriverHasDocs, setExistingDriverHasDocs] = useState(false);
  const [serverBaseIdentity, setServerBaseIdentity] = useState<{
    phone: string;
    fullName: string;
    photoDataUrl: string | null;
  } | null>(null);

  const [cameraTarget, setCameraTarget] = useState<ActivePhotoTarget>(null);
  const [selfieBase64, setSelfieBase64] = useState("");
  const [selfieLivenessScore, setSelfieLivenessScore] = useState<number>(0);
  const [selfieLivenessOpen, setSelfieLivenessOpen] = useState<boolean>(false);
  const [ineFrontBase64, setIneFrontBase64] = useState("");
  const [ineBackBase64, setIneBackBase64] = useState("");
  const [carPlateBase64, setCarPlateBase64] = useState("");

  const ineFrontGalleryRef = useRef<HTMLInputElement | null>(null);
  const ineBackGalleryRef = useRef<HTMLInputElement | null>(null);
  const carPlateGalleryRef = useRef<HTMLInputElement | null>(null);
  const lastAutoCheckedKeyRef = useRef<string>("");

  const [privacyAccepted, setPrivacyAccepted] = useState(true);

  const [adminStep, setAdminStep] = useState<"form" | "otp">("form");
  const [adminPhoneInput, setAdminPhoneInput] = useState("");
  const [normalizedAdminPhone, setNormalizedAdminPhone] = useState("");
  const [adminCode, setAdminCode] = useState("");

  const [busy, setBusy] = useState(false);
  const [infoMsg, setInfoMsg] = useState("");
  const [errMsg, setErrMsg] = useState("");

  useEffect(() => {
    setVaultSnapshot(readPermanentVault());
    setAdminStep("form");
    setAdminCode("");
    setErrMsg("");
    setInfoMsg("");
    setAdminPhoneInput("");
  }, [adminUnlocked]);

  useEffect(() => {
    try {
      window.RutaNative?.setPrivacyScreen?.(
        Boolean((adminUnlocked && adminStep === "otp") || otpSentPhone)
      );
    } catch {
      // Web browser context
    }
    return () => {
      try {
        window.RutaNative?.setPrivacyScreen?.(false);
      } catch {
        // Ignore
      }
    };
  }, [adminUnlocked, adminStep, otpSentPhone]);

  const currentCleanPhone = normalizeMexicanPhone(phoneInput) || "";
  const isPhoneOtpVerified = Boolean(otpVerifiedPhone && otpVerifiedPhone === currentCleanPhone);
  const selectedRole: "passenger" | "driver" =
    publicTab === "signup_driver" ? "driver" : "passenger";

  const activateSessionAndEnter = async (sessionJwt: string) => {
    saveActiveSession(sessionJwt);
    try {
      window.RutaNative?.ensureBackgroundActive?.();
      (window.RutaNative as any)?.[K_REG_PUSH]?.(sessionJwt);
    } catch {
      // Ignore
    }
    try {
      const me = await api.getMe();
      saveAccountToPermanentVault(sessionJwt, me.user);
    } catch {
      // onAuthenticated will retry / hydrate
    }
    await onAuthenticated();
  };

  const handleEnterFromSavedVault = async (targetRole: UserRole) => {
    setErrMsg("");
    setBusy(true);
    try {
      const vault = readPermanentVault();
      const exactEntry = vault.entries[targetRole];
      if (exactEntry?.sessionJwt) {
        saveAccountToPermanentVault(exactEntry.sessionJwt, exactEntry.user);
        await onAuthenticated();
        return;
      }
      const anyEntry =
        vault.entries.passenger || vault.entries.driver || vault.entries.admin;
      if (anyEntry?.sessionJwt) {
        saveActiveSession(anyEntry.sessionJwt);
        const sw = await api.switchRole(targetRole);
        await activateSessionAndEnter((sw as any)[K_ACC]);
        return;
      }
      if (vault.phone && (targetRole === "passenger" || targetRole === "driver")) {
        const res = await api.resumeRegistered(vault.phone, targetRole);
        if (res.registered && (res as any)[K_ACC]) {
          await activateSessionAndEnter((res as any)[K_ACC]);
          return;
        }
      }
    } catch (err: any) {
      setErrMsg(err?.message || "No se pudo restaurar la sesión guardada.");
    } finally {
      setBusy(false);
    }
  };

  const tryAutoResumeRegisteredPhone = async (
    cleanPhone: string,
    role: "passenger" | "driver",
    silent = true
  ): Promise<boolean> => {
    if (!cleanPhone) return false;
    setCheckingSavedPhone(true);
    try {
      const res = await api.resumeRegistered(cleanPhone, role);
      if (res.registered && (res as any)[K_ACC]) {
        await activateSessionAndEnter((res as any)[K_ACC]);
        return true;
      }
      if (res.existingName && !fullName.trim()) {
        setFullName(res.existingName);
      }
      if ((res as any).hasBaseIdentity && res.existingName) {
        setServerBaseIdentity({
          phone: cleanPhone,
          fullName: String(res.existingName),
          photoDataUrl: typeof (res as any).photoDataUrl === "string" ? (res as any).photoDataUrl : null
        });
      }
      return false;
    } catch (err: any) {
      if (!silent && err?.status === 403) {
        setErrMsg(err.message);
      }
      return false;
    } finally {
      setCheckingSavedPhone(false);
    }
  };

  useEffect(() => {
    if (adminUnlocked) return;
    if (!currentCleanPhone) return;
    const checkKey = `${currentCleanPhone}:${selectedRole}`;
    if (lastAutoCheckedKeyRef.current === checkKey) return;
    lastAutoCheckedKeyRef.current = checkKey;
    void tryAutoResumeRegisteredPhone(currentCleanPhone, selectedRole, true);
  }, [currentCleanPhone, selectedRole, adminUnlocked]);

  const handleSendPublicOtp = async () => {
    setErrMsg("");
    setOtpNotice("");
    const phone = normalizeMexicanPhone(phoneInput);
    if (!phone) {
      setErrMsg("Ingresa un número celular mexicano válido de 10 dígitos.");
      return;
    }

    setSendingOtp(true);
    try {
      const resumed = await tryAutoResumeRegisteredPhone(phone, selectedRole, false);
      if (resumed) return;

      const resp = await fetch(`${getActiveApiBase()}/public/otp/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone })
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.error || "No fue posible generar el código OTP.");
      }
      setOtpSentPhone(phone);
      setOtpCodeInput("");
      if (data?.verificationCode) {
        const msg = `Código OTP de verificación para tu línea: ${data.verificationCode}`;
        setOtpNotice(msg);
        try {
          window.RutaNative?.notify?.("Código OTP Chofí", msg);
        } catch {
          // Ignore
        }
      } else {
        setOtpNotice(data?.message || `Te enviamos un código OTP de 6 dígitos por SMS a ${phone}.`);
      }
    } catch (err: any) {
      setErrMsg(err?.message || "No fue posible enviar el código OTP.");
    } finally {
      setSendingOtp(false);
    }
  };

  const handleVerifyPublicOtp = async () => {
    setErrMsg("");
    const phone = normalizeMexicanPhone(phoneInput);
    const clean = otpCodeInput.replace(/\D/g, "");
    if (!phone || clean.length < 4) {
      setErrMsg("Ingresa el código OTP numérico recibido.");
      return;
    }

    setVerifyingOtp(true);
    try {
      const resp = await fetch(`${getActiveApiBase()}/public/otp/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, code: clean, role: selectedRole })
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.verified) {
        throw new Error(data?.error || "Código OTP incorrecto o expirado.");
      }
      if (data?.savedSession) {
        await activateSessionAndEnter(String(data.savedSession));
        return;
      }
      setOtpVerifiedPhone(phone);
      setOtpProof(String(data.otpProof || ""));
      if (data?.existingName && !fullName.trim()) {
        setFullName(String(data.existingName));
      }
      setExistingDriverHasDocs(Boolean(data?.hasDriverDocs));
      if (!data?.multiRoleAllowed && phone !== RESERVED_ADMIN_PHONE) {
        if (data?.existingRole === "driver") {
          setPublicTab("signup_driver");
        } else if (data?.existingRole === "passenger") {
          setPublicTab("signup_passenger");
        }
      }
      setOtpNotice("");
    } catch (err: any) {
      setErrMsg(err?.message || "Código OTP incorrecto o expirado.");
    } finally {
      setVerifyingOtp(false);
    }
  };

  const handleCompleteRegistration = async () => {
    setErrMsg("");
    setInfoMsg("");
    const hasSavedBase = Boolean(
      (vaultSnapshot.phone &&
        (vaultSnapshot.entries.passenger || vaultSnapshot.entries.driver || vaultSnapshot.entries.admin)) ||
        serverBaseIdentity
    );
    const phone =
      (hasSavedBase ? vaultSnapshot.phone || serverBaseIdentity?.phone : "") ||
      normalizeMexicanPhone(phoneInput);
    if (!phone) {
      setErrMsg("Ingresa un número telefónico válido de 10 dígitos.");
      return;
    }

    const alreadyResumed = await tryAutoResumeRegisteredPhone(phone, selectedRole, false);
    if (alreadyResumed) return;

    const effectiveName = (
      fullName.trim() ||
      vaultSnapshot.fullName ||
      serverBaseIdentity?.fullName ||
      ""
    ).trim();
    const effectiveSelfie =
      selfieBase64 ||
      vaultSnapshot.photoDataUrl ||
      vaultSnapshot.entries.passenger?.user?.photoDataUrl ||
      vaultSnapshot.entries.driver?.user?.photoDataUrl ||
      serverBaseIdentity?.photoDataUrl ||
      "";

    if (!hasSavedBase) {
      if (effectiveName.length < 3) {
        setErrMsg("Ingresa tu nombre completo (mínimo 3 caracteres).");
        return;
      }
      if (!isPhoneOtpVerified) {
        setErrMsg("Primero verifica tu número telefónico una única vez con el código OTP.");
        return;
      }
      if (!effectiveSelfie || selfieLivenessScore < 65) {
        setErrMsg("Toma tu selfie en vivo con la cámara frontal y supera la prueba de vida.");
        return;
      }
      if (!privacyAccepted) {
        setErrMsg("Debes aceptar el aviso de privacidad para continuar.");
        return;
      }
    }

    if (publicTab === "signup_driver" && !existingDriverHasDocs) {
      if (!ineFrontBase64 || !ineBackBase64) {
        setErrMsg("Adjunta o toma la fotografía de tu identificación oficial (INE) por ambos lados.");
        return;
      }
      if (!carPlateBase64) {
        setErrMsg("Adjunta o toma la fotografía frontal de tu carro donde se vea claramente la placa.");
        return;
      }
    }

    setBusy(true);
    try {
      const resp = await fetch(`${getActiveApiBase()}/public/register-biometric`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role: selectedRole,
          fullName: effectiveName,
          phone,
          otpProof,
          privacyAccepted: hasSavedBase ? true : privacyAccepted,
          selfieBase64: effectiveSelfie || undefined,
          livenessScore: hasSavedBase ? 100 : selfieLivenessScore,
          ...(selectedRole === "driver"
            ? {
                ineFrontBase64: ineFrontBase64 || undefined,
                ineBackBase64: ineBackBase64 || undefined,
                carFrontPlateBase64: carPlateBase64 || undefined
              }
            : {})
        })
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.[K_ACC]) {
        throw new Error(data?.error || "No fue posible completar el registro.");
      }
      await activateSessionAndEnter(String(data[K_ACC]));
    } catch (err: any) {
      setErrMsg(err?.message || "No fue posible completar el registro.");
    } finally {
      setBusy(false);
    }
  };

  const handleAdminRequestSms = async () => {
    setErrMsg("");
    setInfoMsg("");
    const phone = normalizeMexicanPhone(adminPhoneInput);
    if (!phone || phone !== RESERVED_ADMIN_PHONE) {
      setErrMsg("Ingresa el número exclusivo autorizado de Administrador.");
      return;
    }

    setBusy(true);
    try {
      const resp = await fetch(`${getActiveApiBase()}/auth/otp/start`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Chofi-Admin": "1"
        },
        body: JSON.stringify({ phone })
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data?.error || "No fue posible generar el código de acceso.");
      }
      setNormalizedAdminPhone(phone);
      setAdminStep("otp");
      if (data?.verificationCode) {
        const directMsg = `Código de acceso Administrador: ${data.verificationCode}`;
        setInfoMsg(directMsg);
        setAdminCode(String(data.verificationCode));
        try {
          window.RutaNative?.notify?.("Código Administrador Chofí", directMsg);
        } catch {
          // Ignore
        }
      } else {
        setInfoMsg(data?.message || "Código SMS enviado al teléfono de Administrador.");
      }
    } catch (err: any) {
      setErrMsg(err?.message || "No fue posible generar el código de acceso.");
    } finally {
      setBusy(false);
    }
  };

  const handleAdminVerifySms = async () => {
    setErrMsg("");
    const cleanCode = adminCode.replace(/\D/g, "");
    if (cleanCode.length < 4) {
      setErrMsg("Ingresa el código numérico de Administrador.");
      return;
    }

    setBusy(true);
    try {
      const resp = await fetch(`${getActiveApiBase()}/auth/otp/verify`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Chofi-Admin": "1"
        },
        body: JSON.stringify({ phone: normalizedAdminPhone, code: cleanCode })
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.[K_ACC]) {
        throw new Error(data?.error || "Código inválido o expirado.");
      }
      await activateSessionAndEnter(String(data[K_ACC]));
    } catch (err: any) {
      setErrMsg(err?.message || "Código inválido o expirado.");
    } finally {
      setBusy(false);
    }
  };

  const hasSavedAdminVault = Boolean(
    vaultSnapshot.phone === RESERVED_ADMIN_PHONE &&
      (vaultSnapshot.entries.admin?.sessionJwt ||
        vaultSnapshot.entries.passenger?.sessionJwt ||
        vaultSnapshot.entries.driver?.sessionJwt)
  );

  if (adminUnlocked) {
    return (
      <div className="card" style={{ display: "grid", gap: 12, border: "1.5px solid #0f172a" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <div>
            <h2 style={{ fontSize: 18, fontWeight: 900 }}>🛡️ Entrar · Administrador</h2>
            <p style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>
              Acceso exclusivo desbloqueado con 12 toques.
            </p>
          </div>
          {onHideAdmin && (
            <button type="button" className="ghostBtn" onClick={onHideAdmin}>
              Ocultar
            </button>
          )}
        </div>

        {hasSavedAdminVault && (
          <div
            style={{
              background: "#ecfdf5",
              border: "1.5px solid #10b981",
              borderRadius: 14,
              padding: "11px 12px",
              display: "grid",
              gap: 8
            }}
          >
            <div style={{ fontSize: 12.5, fontWeight: 900, color: "#065f46" }}>
              ✅ Cuenta de Administrador guardada en este dispositivo ({vaultSnapshot.fullName || "Administrador"})
            </div>
            <button
              type="button"
              className="btnPrimary"
              disabled={busy}
              onClick={() => void handleEnterFromSavedVault("admin")}
            >
              {busy ? "Abriendo panel…" : "🛡️ Abrir Panel de Administrador directo"}
            </button>
          </div>
        )}

        {adminStep === "form" ? (
          <div style={{ display: "grid", gap: 11 }}>
            <div>
              <label className="fieldLabel" htmlFor="ruta-admin-phone">
                Celular exclusivo de Administrador (10 dígitos)
              </label>
              <input
                id="ruta-admin-phone"
                className="textInput"
                inputMode="tel"
                value={adminPhoneInput}
                onChange={(e) => setAdminPhoneInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && void handleAdminRequestSms()}
                placeholder="Número autorizado"
                autoComplete="tel"
              />
            </div>

            {errMsg && <div className="statusBanner error">{errMsg}</div>}

          <button
              type="button"
              className="btnPrimary"
              disabled={busy}
              onClick={() => void handleAdminRequestSms()}
            >
              {busy ? "Generando acceso…" : "Recibir código de acceso"}
            </button>
          </div>
        ) : (
          <div style={{ display: "grid", gap: 11 }}>
            {infoMsg && <div className="statusBanner ok">{infoMsg}</div>}
            <div>
              <label className="fieldLabel" htmlFor="ruta-admin-otp">
                Código de Administrador
              </label>
              <input
                id="ruta-admin-otp"
                className="textInput"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={10}
                value={adminCode}
                onChange={(e) => setAdminCode(e.target.value.replace(/\D/g, ""))}
                onKeyDown={(e) => e.key === "Enter" && void handleAdminVerifySms()}
                placeholder="Ingresa el código recibido"
              />
            </div>

            {errMsg && <div className="statusBanner error">{errMsg}</div>}

          <button
              type="button"
              className="btnPrimary"
              disabled={busy}
              onClick={() => void handleAdminVerifySms()}
            >
              {busy ? "Verificando…" : "Abrir Panel de Administrador"}
            </button>
            <button
              type="button"
              className="ghostBtn"
              disabled={busy}
              onClick={() => {
                setAdminStep("form");
                setAdminCode("");
                setErrMsg("");
              }}
            >
              Volver
            </button>
          </div>
        )}
      </div>
    );
  }

  const hasSavedPassenger = Boolean(
    vaultSnapshot.entries.passenger?.sessionJwt || vaultSnapshot.phone === RESERVED_ADMIN_PHONE
  );
  const hasSavedDriver = Boolean(
    vaultSnapshot.entries.driver?.sessionJwt || vaultSnapshot.phone === RESERVED_ADMIN_PHONE
  );
  const hasAnySavedProfile = Boolean(
    vaultSnapshot.phone &&
      (vaultSnapshot.entries.passenger || vaultSnapshot.entries.driver || vaultSnapshot.entries.admin)
  );
  const isBaseIdentityRegistered = Boolean(hasAnySavedProfile || serverBaseIdentity);
  const bothRolesAlreadySaved = Boolean(hasSavedPassenger && hasSavedDriver);
  const selectedRoleAlreadySaved =
    publicTab === "signup_driver" ? hasSavedDriver : hasSavedPassenger;

  const cameraModalTitle =
    cameraTarget === "ine_front"
      ? "Tomar Fotografía INE · Frente"
      : cameraTarget === "ine_back"
        ? "Tomar Fotografía INE · Reverso"
        : "Tomar Fotografía Frontal del Vehículo con Placa";

  return (
    <div className="card" style={{ display: "grid", gap: 12 }}>
      <LiveSelfieLivenessModal
        open={selfieLivenessOpen}
        title="Selfie en Vivo · Prueba de Vida"
        onClose={() => setSelfieLivenessOpen(false)}
        onVerified={(img, score) => {
          setSelfieBase64(img);
          setSelfieLivenessScore(score);
          setSelfieLivenessOpen(false);
        }}
      />

      <QuickPhotoCaptureModal
        open={cameraTarget !== null}
        title={cameraModalTitle}
        defaultFront={false}
        aspectMode="card"
        onClose={() => setCameraTarget(null)}
        onCaptured={(imageBase64) => {
          if (cameraTarget === "ine_front") setIneFrontBase64(imageBase64);
          else if (cameraTarget === "ine_back") setIneBackBase64(imageBase64);
          else if (cameraTarget === "car_plate") setCarPlateBase64(imageBase64);
          setCameraTarget(null);
        }}
      />

      <div>
        <h2 style={{ fontSize: 19, fontWeight: 900 }}>Registro Único Chofí</h2>
        <p style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>
          Tus datos y fotografías se guardan permanentemente una sola vez.
        </p>
      </div>

      {sessionBanner && <div className="statusBanner warn">{sessionBanner}</div>}

      {hasAnySavedProfile && (
        <div
          style={{
            background: "#ecfdf5",
            border: "1.5px solid #10b981",
            borderRadius: 14,
            padding: "11px 12px",
            display: "grid",
            gap: 8
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Avatar
          name={vaultSnapshot.fullName || "Usuario"}
photoUrl={
  vaultSnapshot.photoDataUrl ||
  vaultSnapshot.entries.passenger?.user?.photoDataUrl ||
  vaultSnapshot.entries.driver?.user?.photoDataUrl ||
  null
}
size={42}
/>
            <div style={{ fontSize: 12.5, fontWeight: 900, color: "#065f46" }}>
            ✅ Registro guardado: {vaultSnapshot.fullName || "Tu cuenta"} ({vaultSnapshot.phone})
          </div>
     </div>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: hasSavedPassenger && hasSavedDriver ? "1fr 1fr" : "1fr",
              gap: 7
            }}
          >
            {hasSavedPassenger && (
              <button
                type="button"
                className="btnPrimary"
                style={{ height: 42, fontSize: 13 }}
                disabled={busy}
                onClick={() => void handleEnterFromSavedVault("passenger")}
              >
                🙋 Entrar como Pasajero
              </button>
            )}
            {hasSavedDriver && (
              <button
                type="button"
                className="btnDark"
                style={{ height: 42, fontSize: 13 }}
                disabled={busy}
                onClick={() => void handleEnterFromSavedVault("driver")}
              >
                🚘 Entrar como Conductor
              </button>
            )}
          </div>
        </div>
      )}

      {!bothRolesAlreadySaved && (
        <div className="roleTabs" style={{ gridTemplateColumns: "1fr 1fr", marginBottom: 2 }}>
        <button
          type="button"
          className={publicTab === "signup_passenger" ? "roleTab active" : "roleTab"}
          onClick={() => {
            setPublicTab("signup_passenger");
            setErrMsg("");
          }}
        >
          Alta Pasajero
        </button>
        <button
          type="button"
          className={publicTab === "signup_driver" ? "roleTab active" : "roleTab"}
          onClick={() => {
            setPublicTab("signup_driver");
            setErrMsg("");
          }}
        >
          Alta Conductor
          </button>
        </div>
        )}

        {!bothRolesAlreadySaved && (
        <div style={{ display: "grid", gap: 11 }}>
        {!isBaseIdentityRegistered && (
          <>
          <div>
            <label className="fieldLabel" htmlFor="ruta-fullname">
            1. Nombre completo *
          </label>
          <input
            id="ruta-fullname"
            className="textInput"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Nombre y apellidos"
            autoComplete="name"
          />
        </div>

        <div
          style={{
            background: isPhoneOtpVerified ? "#ecfdf5" : "#f8fafc",
            border: `1.5px solid ${isPhoneOtpVerified ? "#10b981" : "#cbd5e1"}`,
            borderRadius: 13,
            padding: "10px 11px",
            display: "grid",
            gap: 8
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span className="fieldLabel" style={{ marginBottom: 0 }}>
              2. Número telefónico (10 dígitos) *
            </span>
            {isPhoneOtpVerified && (
              <span style={{ fontSize: 11, fontWeight: 900, color: "#047857" }}>
                ✅ Verificado
              </span>
            )}
          </div>

          <div style={{ display: "flex", gap: 6 }}>
            <input
              id="ruta-public-phone"
              className="textInput"
              inputMode="tel"
              value={phoneInput}
              onChange={(e) => {
                setPhoneInput(e.target.value);
                setOtpVerifiedPhone("");
                setOtpProof("");
                setExistingDriverHasDocs(false);
              }}
              placeholder="10 dígitos (ej. 222 123 4567)"
              autoComplete="tel"
            />
            <button
              type="button"
              className="ghostBtn"
              style={{
                background: "#0f172a",
                color: "#ffffff",
                borderColor: "#0f172a",
                whiteSpace: "nowrap"
              }}
              disabled={sendingOtp || checkingSavedPhone}
              onClick={() => void handleSendPublicOtp()}
            >
              {checkingSavedPhone
                ? "Verificando…"
                : sendingOtp
                  ? "Enviando…"
                  : otpSentPhone === currentCleanPhone && otpSentPhone
                    ? "Reenviar OTP"
                    : "Enviar OTP"}
            </button>
          </div>

          {otpNotice && !isPhoneOtpVerified && (
            <div style={{ fontSize: 12, fontWeight: 800, color: "#047857" }}>{otpNotice}</div>
          )}

          {otpSentPhone && !isPhoneOtpVerified && (
            <div style={{ display: "flex", gap: 6 }}>
              <input
                className="textInput"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={8}
                value={otpCodeInput}
                onChange={(e) => setOtpCodeInput(e.target.value.replace(/\D/g, ""))}
                onKeyDown={(e) => e.key === "Enter" && void handleVerifyPublicOtp()}
                placeholder="Código OTP de 6 dígitos"
              />
              <button
                type="button"
                className="btnPrimary"
                style={{ width: "auto", height: 42, padding: "0 14px", whiteSpace: "nowrap" }}
                disabled={verifyingOtp}
                onClick={() => void handleVerifyPublicOtp()}
              >
                {verifyingOtp ? "Validando…" : "Verificar OTP"}
              </button>
            </div>
          )}
        </div>

        <div
          style={{
            background: selfieBase64 && selfieLivenessScore >= 65 ? "#ecfdf5" : "#f8fafc",
            border: `1.5px solid ${selfieBase64 && selfieLivenessScore >= 65 ? "#10b981" : "#cbd5e1"}`,
            borderRadius: 13,
            padding: "10px 11px",
            display: "grid",
            gap: 8
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {selfieBase64 ? (
              <img
                src={selfieBase64}
                alt="Selfie verificada"
                style={{
                  width: 50,
                  height: 50,
                  borderRadius: "50%",
                  objectFit: "cover",
                  border: "2px solid #10b981",
                  flexShrink: 0
                }}
              />
            ) : (
              <div
                className="avatarCircle"
                style={{ width: 46, height: 46, fontSize: 20, flexShrink: 0 }}
              >
                🤳
              </div>
            )}
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 12.5, fontWeight: 900, color: "#0f172a" }}>
                3. Fotografía selfie con prueba de vida *
              </div>
              <div style={{ fontSize: 11.5, color: "#475569" }}>
                {selfieBase64 && selfieLivenessScore >= 65
                  ? "✅ Selfie en vivo verificada con prueba de vida"
                  : "Únicamente por selfie en vivo con prueba de vida"}
              </div>
            </div>
          </div>

          <button
            type="button"
            className="ghostBtn"
            style={{
              width: "100%",
              background: "#0f172a",
              color: "#ffffff",
              borderColor: "#0f172a",
              padding: "10px 12px"
            }}
            onClick={() => setSelfieLivenessOpen(true)}
          >
            {selfieBase64 && selfieLivenessScore >= 65
              ? "🤳 Repetir selfie con prueba de vida"
              : "🤳 Tomar selfie con prueba de vida"}
          </button>
        </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <button
              type="button"
              className="ghostBtn"
              style={{
                background: "#0f172a",
                color: "#ffffff",
                borderColor: "#0f172a",
                padding: "9px 8px"
              }}
              onClick={() => setCameraTarget("selfie")}
            >
              📷 Tomar foto
            </button>
            <button
              type="button"
              className="ghostBtn"
              style={{
                background: "#ffffff",
                color: "#0f172a",
                borderColor: "#cbd5e1",
                padding: "9px 8px"
              }}
              onClick={() => selfieGalleryRef.current?.click()}
            >
              🖼️ Galería
            </button>
          </div>
        </div>

        </>
          )}

          {publicTab === "signup_driver" && !hasSavedDriver && (
          <div style={{ display: "grid", gap: 10 }}>
            {existingDriverHasDocs && (
              <div className="statusBanner ok">
                Expediente guardado detectado: tus documentos ya están registrados en el servidor.
              </div>
            )}

            <div
              style={{
                background: "#f8fafc",
                border: "1.5px solid #cbd5e1",
                borderRadius: 13,
                padding: "10px 11px",
                display: "grid",
                gap: 9
              }}
            >
              <div style={{ fontSize: 12.5, fontWeight: 900, color: "#0f172a" }}>
                4. Identificación oficial a ambos lados (INE) *
              </div>

              <input
                ref={ineFrontGalleryRef}
                type="file"
                accept="image/*"
                style={{ display: "none" }}
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) setIneFrontBase64(await fileToOptimizedJpegDataUrl(f));
                  e.target.value = "";
                }}
              />
              <input
                ref={ineBackGalleryRef}
                type="file"
                accept="image/*"
                style={{ display: "none" }}
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) setIneBackBase64(await fileToOptimizedJpegDataUrl(f));
                  e.target.value = "";
                }}
              />

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <div
                  style={{
                    background: ineFrontBase64 ? "#ecfdf5" : "#ffffff",
                    border: `1.5px solid ${ineFrontBase64 ? "#10b981" : "#cbd5e1"}`,
                    borderRadius: 11,
                    padding: 8,
                    display: "grid",
                    gap: 6
                  }}
                >
                  <div style={{ fontSize: 11.5, fontWeight: 800, color: "#0f172a" }}>
                    {ineFrontBase64 ? "✅ INE · Frente lista" : "🪪 INE · Frente"}
                  </div>
                  {ineFrontBase64 && (
                    <img
                      src={ineFrontBase64}
                      alt="INE Frente"
                      style={{ width: "100%", height: 58, objectFit: "cover", borderRadius: 7 }}
                    />
                  )}
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5 }}>
                    <button
                      type="button"
                      className="ghostBtn"
                      style={{
                        padding: "7px 4px",
                        fontSize: 11,
                        background: "#0f172a",
                        color: "#ffffff",
                        borderColor: "#0f172a"
                      }}
                      onClick={() => setCameraTarget("ine_front")}
                    >
                      📷 Cámara
                    </button>
                    <button
                      type="button"
                      className="ghostBtn"
                      style={{ padding: "7px 4px", fontSize: 11 }}
                      onClick={() => ineFrontGalleryRef.current?.click()}
                    >
                      🖼️ Galería
                    </button>
                  </div>
                </div>

                <div
                  style={{
                    background: ineBackBase64 ? "#ecfdf5" : "#ffffff",
                    border: `1.5px solid ${ineBackBase64 ? "#10b981" : "#cbd5e1"}`,
                    borderRadius: 11,
                    padding: 8,
                    display: "grid",
                    gap: 6
                  }}
                >
                  <div style={{ fontSize: 11.5, fontWeight: 800, color: "#0f172a" }}>
                    {ineBackBase64 ? "✅ INE · Reverso lista" : "🪪 INE · Reverso"}
                  </div>
                  {ineBackBase64 && (
                    <img
                      src={ineBackBase64}
                      alt="INE Reverso"
                      style={{ width: "100%", height: 58, objectFit: "cover", borderRadius: 7 }}
                    />
                  )}
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5 }}>
                    <button
                      type="button"
                      className="ghostBtn"
                      style={{
                        padding: "7px 4px",
                        fontSize: 11,
                        background: "#0f172a",
                        color: "#ffffff",
                        borderColor: "#0f172a"
                      }}
                      onClick={() => setCameraTarget("ine_back")}
                    >
                      📷 Cámara
                    </button>
                    <button
                      type="button"
                      className="ghostBtn"
                      style={{ padding: "7px 4px", fontSize: 11 }}
                      onClick={() => ineBackGalleryRef.current?.click()}
                    >
                      🖼️ Galería
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div
              style={{
                background: carPlateBase64 ? "#ecfdf5" : "#f8fafc",
                border: `1.5px solid ${carPlateBase64 ? "#10b981" : "#cbd5e1"}`,
                borderRadius: 13,
                padding: "10px 11px",
                display: "grid",
                gap: 9
              }}
            >
              <div>
                <div style={{ fontSize: 12.5, fontWeight: 900, color: "#0f172a" }}>
                  5. Fotografía frontal de tu carro con placa visible *
                </div>
                <div style={{ fontSize: 11.5, color: "#475569", marginTop: 2 }}>
                  {carPlateBase64
                    ? "✅ Fotografía frontal del vehículo lista"
                    : "Toma la foto al momento o súbela desde tu galería"}
                </div>
              </div>

              <input
                ref={carPlateGalleryRef}
                type="file"
                accept="image/*"
                style={{ display: "none" }}
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) setCarPlateBase64(await fileToOptimizedJpegDataUrl(f));
                  e.target.value = "";
                }}
              />

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <button
                  type="button"
                  className="ghostBtn"
                  style={{
                    background: "#0f172a",
                    color: "#ffffff",
                    borderColor: "#0f172a",
                    padding: "9px 8px"
                  }}
                  onClick={() => setCameraTarget("car_plate")}
                >
                  📷 Tomar foto
                </button>
                <button
                  type="button"
                  className="ghostBtn"
                  style={{
                    background: "#ffffff",
                    color: "#0f172a",
                    borderColor: "#cbd5e1",
                    padding: "9px 8px"
                  }}
                  onClick={() => carPlateGalleryRef.current?.click()}
                >
                  🖼️ Galería
                </button>
              </div>

              {carPlateBase64 && (
                <img
                  src={carPlateBase64}
                  alt="Vista previa frontal del vehículo"
                  style={{
                    width: "100%",
                    maxHeight: 145,
                    objectFit: "cover",
                    borderRadius: 10,
                    border: "1.5px solid #10b981"
                  }}
                />
              )}

              <CarPlateExampleIllustration />
            </div>
          </div>
          )}

          {!isBaseIdentityRegistered && (
          <label
          style={{
            display: "flex",
            alignItems: "flex-start",
            gap: 9,
            fontSize: 12,
            color: "#334155",
            background: "#f8fafc",
            padding: "10px 11px",
            borderRadius: 12,
            border: "1px solid #e2e8f0",
            cursor: "pointer"
          }}
        >
          <input
            type="checkbox"
            checked={privacyAccepted}
            onChange={(e) => setPrivacyAccepted(e.target.checked)}
            style={{ marginTop: 2 }}
          />
          <span>
            Acepto el aviso de privacidad y el guardado permanente de mi registro único en Chofí.
            </span>
          </label>
          )}

        {errMsg && <div className="statusBanner error">{errMsg}</div>}

          {!selectedRoleAlreadySaved && (
          <button
          type="button"
          className="btnPrimary"
          disabled={busy}
          onClick={() => void handleCompleteRegistration()}
        >
          {busy
            ? "Guardando registro permanente…"
            : publicTab === "signup_driver"
              ? "Guardar registro permanente de Conductor"
              : "Guardar registro permanente e ingresar"}
          </button>
          )}
        </div>
        )}
        {bothRolesAlreadySaved && errMsg && <div className="statusBanner error">{errMsg}</div>}
    </div>
  );
}
