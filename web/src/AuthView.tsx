import { useEffect, useRef, useState } from "react";
import { getActiveApiBase, setAccessToken } from "./api";
import {
  CarPlateExampleIllustration,
  InlineBiometricLivenessModal,
  MIN_BIOMETRIC_LIVENESS,
  fileToOptimizedJpegDataUrl
} from "./StatsAndExampleWidgets";
import { normalizeMexicanPhone } from "./utils";

type PublicRoleTab = "signup_passenger" | "signup_driver";

const RESERVED_ADMIN_PHONE = "+522213195743";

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
  const [existingDriverHasDocs, setExistingDriverHasDocs] = useState(false);

  const [selfieModalOpen, setSelfieModalOpen] = useState(false);
  const [selfieBase64, setSelfieBase64] = useState("");
  const [livenessScore, setLivenessScore] = useState(0);

  const [ineFrontBase64, setIneFrontBase64] = useState("");
  const [ineBackBase64, setIneBackBase64] = useState("");
  const [carPlateBase64, setCarPlateBase64] = useState("");
  const ineFrontRef = useRef<HTMLInputElement | null>(null);
  const ineBackRef = useRef<HTMLInputElement | null>(null);
  const carPlateRef = useRef<HTMLInputElement | null>(null);

  const [privacyAccepted, setPrivacyAccepted] = useState(true);

  const [adminStep, setAdminStep] = useState<"form" | "otp">("form");
  const [adminPhoneInput, setAdminPhoneInput] = useState("");
  const [normalizedAdminPhone, setNormalizedAdminPhone] = useState("");
  const [adminCode, setAdminCode] = useState("");

  const [busy, setBusy] = useState(false);
  const [infoMsg, setInfoMsg] = useState("");
  const [errMsg, setErrMsg] = useState("");

  useEffect(() => {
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

  const handleSendPublicOtp = async () => {
    setErrMsg("");
    setOtpNotice("");
    const phone = normalizeMexicanPhone(phoneInput);
    if (!phone) {
      setErrMsg("Ingresa un número celular mexicano válido de 10 dígitos.");
      return;
    }
    if (phone === RESERVED_ADMIN_PHONE) {
      setErrMsg("Este número está reservado exclusivamente para el Administrador.");
      return;
    }

    setSendingOtp(true);
    try {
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
        body: JSON.stringify({ phone, code: clean })
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.verified) {
        throw new Error(data?.error || "Código OTP incorrecto o expirado.");
      }
      setOtpVerifiedPhone(phone);
      setOtpProof(String(data.otpProof || ""));
      if (data?.existingName && !fullName.trim()) {
        setFullName(String(data.existingName));
      }
      if (data?.existingRole === "driver") {
        setPublicTab("signup_driver");
        setExistingDriverHasDocs(Boolean(data?.hasDriverDocs));
      } else if (data?.existingRole === "passenger") {
        setPublicTab("signup_passenger");
      }
      setOtpNotice("Número telefónico verificado correctamente con OTP.");
    } catch (err: any) {
      setErrMsg(err?.message || "Código OTP incorrecto o expirado.");
    } finally {
      setVerifyingOtp(false);
    }
  };

  const handleCompleteRegistration = async () => {
    setErrMsg("");
    setInfoMsg("");
    const phone = normalizeMexicanPhone(phoneInput);
    if (fullName.trim().length < 3) {
      setErrMsg("Ingresa tu nombre completo (mínimo 3 caracteres).");
      return;
    }
    if (!phone) {
      setErrMsg("Ingresa un número telefónico válido de 10 dígitos.");
      return;
    }
    if (phone === RESERVED_ADMIN_PHONE) {
      setErrMsg("Este número está reservado exclusivamente para el Administrador.");
      return;
    }
    if (!isPhoneOtpVerified) {
      setErrMsg("Primero verifica tu número telefónico con el código OTP.");
      return;
    }
    if (!selfieBase64 || livenessScore < MIN_BIOMETRIC_LIVENESS) {
      setErrMsg(
        `Toma tu fotografía biométrica en vivo con prueba de vida mínima de ${MIN_BIOMETRIC_LIVENESS}%.`
      );
      return;
    }
    if (publicTab === "signup_driver" && !existingDriverHasDocs) {
      if (!ineFrontBase64 || !ineBackBase64) {
        setErrMsg("Adjunta la fotografía de tu identificación oficial (INE) por ambos lados.");
        return;
      }
      if (!carPlateBase64) {
        setErrMsg("Adjunta la fotografía frontal de tu carro donde se vea claramente la placa.");
        return;
      }
    }
    if (!privacyAccepted) {
      setErrMsg("Debes aceptar el aviso de privacidad para continuar.");
      return;
    }

    setBusy(true);
    try {
      const role = publicTab === "signup_driver" ? "driver" : "passenger";
      const resp = await fetch(`${getActiveApiBase()}/public/register-biometric`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role,
          fullName: fullName.trim(),
          phone,
          otpProof,
          privacyAccepted,
          selfieBase64,
          livenessScore,
          ...(role === "driver"
            ? {
                ineFrontBase64: ineFrontBase64 || undefined,
                ineBackBase64: ineBackBase64 || undefined,
                carFrontPlateBase64: carPlateBase64 || undefined
              }
            : {})
        })
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.accessToken) {
        throw new Error(data?.error || "No fue posible completar el registro.");
      }
      setAccessToken(data.accessToken);
      try {
        window.RutaNative?.registerPushToken?.(data.accessToken);
      } catch {
        // Web browser context
      }
      await onAuthenticated();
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
        throw new Error(data?.error || "No fue posible enviar el código SMS.");
      }
      setNormalizedAdminPhone(phone);
      setAdminStep("otp");
      setInfoMsg(data?.message || "Código SMS enviado al teléfono de Administrador.");
    } catch (err: any) {
      setErrMsg(err?.message || "No fue posible enviar el código SMS.");
    } finally {
      setBusy(false);
    }
  };

  const handleAdminVerifySms = async () => {
    setErrMsg("");
    const cleanCode = adminCode.replace(/\D/g, "");
    if (cleanCode.length < 4) {
      setErrMsg("Ingresa el código numérico recibido por SMS.");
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
      if (!resp.ok || !data?.accessToken) {
        throw new Error(data?.error || "Código SMS inválido o expirado.");
      }
      setAccessToken(data.accessToken);
      try {
        window.RutaNative?.registerPushToken?.(data.accessToken);
      } catch {
        // Ignore
      }
      await onAuthenticated();
    } catch (err: any) {
      setErrMsg(err?.message || "Código SMS inválido o expirado.");
    } finally {
      setBusy(false);
    }
  };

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
              {busy ? "Enviando código SMS…" : "Recibir código por SMS"}
            </button>
          </div>
        ) : (
          <div style={{ display: "grid", gap: 11 }}>
            {infoMsg && <div className="statusBanner ok">{infoMsg}</div>}
            <div>
              <label className="fieldLabel" htmlFor="ruta-admin-otp">
                Código SMS de Administrador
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

  return (
    <div className="card" style={{ display: "grid", gap: 12 }}>
      <InlineBiometricLivenessModal
        open={selfieModalOpen}
        title={
          publicTab === "signup_driver"
            ? "Selfie Biométrica de Conductor"
            : "Fotografía Biométrica de Pasajero"
        }
        onClose={() => setSelfieModalOpen(false)}
        onCaptured={({ imageBase64, livenessScore: score }) => {
          setSelfieBase64(imageBase64);
          setLivenessScore(score);
          setSelfieModalOpen(false);
        }}
      />

      <div>
        <h2 style={{ fontSize: 19, fontWeight: 900 }}>Registro Biométrico Chofí</h2>
        <p style={{ fontSize: 12.5, color: "#64748b", marginTop: 3, lineHeight: 1.4 }}>
          Seguridad con verificación telefónica OTP y prueba de vida facial mínima de {MIN_BIOMETRIC_LIVENESS}%.
        </p>
      </div>

      {sessionBanner && <div className="statusBanner warn">{sessionBanner}</div>}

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

      <div style={{ display: "grid", gap: 11 }}>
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
            <label className="fieldLabel" htmlFor="ruta-public-phone" style={{ marginBottom: 0 }}>
              2. Número telefónico verificado con OTP *
            </label>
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
              disabled={sendingOtp}
              onClick={() => void handleSendPublicOtp()}
            >
              {sendingOtp ? "Enviando…" : otpSentPhone === currentCleanPhone && otpSentPhone ? "Reenviar OTP" : "Enviar OTP"}
            </button>
          </div>

          {otpNotice && (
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
            background: livenessScore >= MIN_BIOMETRIC_LIVENESS ? "#ecfdf5" : "#f8fafc",
            border: `1.5px solid ${livenessScore >= MIN_BIOMETRIC_LIVENESS ? "#10b981" : "#cbd5e1"}`,
            borderRadius: 13,
            padding: "10px 11px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 10
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
            {selfieBase64 ? (
              <img
                src={selfieBase64}
                alt="Rostro biométrico"
                style={{
                  width: 48,
                  height: 48,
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
                3. Fotografía biométrica con prueba de vida *
              </div>
              <div
                style={{
                  fontSize: 11.5,
                  fontWeight: 700,
                  color: livenessScore >= MIN_BIOMETRIC_LIVENESS ? "#047857" : "#475569"
                }}
              >
                {livenessScore >= MIN_BIOMETRIC_LIVENESS
                  ? `✅ Aprobada con ${livenessScore}% de exactitud (mín. ${MIN_BIOMETRIC_LIVENESS}%)`
                  : `Cámara frontal en vivo · Exactitud mínima ${MIN_BIOMETRIC_LIVENESS}%`}
              </div>
            </div>
          </div>

          <button
            type="button"
            className="ghostBtn"
            style={{
              background: "#0f172a",
              color: "#ffffff",
              borderColor: "#0f172a",
              whiteSpace: "nowrap"
            }}
            onClick={() => setSelfieModalOpen(true)}
          >
            {selfieBase64 ? "Repetir" : "Tomar selfie"}
          </button>
        </div>

        {publicTab === "signup_driver" && (
          <div style={{ display: "grid", gap: 10 }}>
            {existingDriverHasDocs && (
              <div className="statusBanner ok">
                Expediente detectado: puedes ingresar directo con tu OTP y selfie biométrica, o actualizar tus fotos abajo.
              </div>
            )}

            <div
              style={{
                background: "#f8fafc",
                border: "1.5px solid #cbd5e1",
                borderRadius: 13,
                padding: "10px 11px",
                display: "grid",
                gap: 8
              }}
            >
              <div style={{ fontSize: 12.5, fontWeight: 900, color: "#0f172a" }}>
                4. Identificación oficial a ambos lados (INE) *
              </div>

              <input
                ref={ineFrontRef}
                type="file"
                accept="image/*"
                capture="environment"
                style={{ display: "none" }}
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) setIneFrontBase64(await fileToOptimizedJpegDataUrl(f));
                  e.target.value = "";
                }}
              />
              <input
                ref={ineBackRef}
                type="file"
                accept="image/*"
                capture="environment"
                style={{ display: "none" }}
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) setIneBackBase64(await fileToOptimizedJpegDataUrl(f));
                  e.target.value = "";
                }}
              />

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <button
                  type="button"
                  className="ghostBtn"
                  style={{
                    padding: "10px 8px",
                    background: ineFrontBase64 ? "#ecfdf5" : "#ffffff",
                    borderColor: ineFrontBase64 ? "#10b981" : "#cbd5e1"
                  }}
                  onClick={() => ineFrontRef.current?.click()}
                >
                  {ineFrontBase64 ? "✅ INE · Frente lista" : "🪪 Capturar INE Frente"}
                </button>
                <button
                  type="button"
                  className="ghostBtn"
                  style={{
                    padding: "10px 8px",
                    background: ineBackBase64 ? "#ecfdf5" : "#ffffff",
                    borderColor: ineBackBase64 ? "#10b981" : "#cbd5e1"
                  }}
                  onClick={() => ineBackRef.current?.click()}
                >
                  {ineBackBase64 ? "✅ INE · Reverso lista" : "🪪 Capturar INE Reverso"}
                </button>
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
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <div>
                  <div style={{ fontSize: 12.5, fontWeight: 900, color: "#0f172a" }}>
                    5. Fotografía frontal de tu carro con placa visible *
                  </div>
                  <div style={{ fontSize: 11.5, color: "#475569" }}>
                    {carPlateBase64
                      ? "✅ Fotografía frontal del vehículo cargada"
                      : "Guíate con la imagen de ejemplo inferior"}
                  </div>
                </div>

                <input
                  ref={carPlateRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  style={{ display: "none" }}
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) setCarPlateBase64(await fileToOptimizedJpegDataUrl(f));
                    e.target.value = "";
                  }}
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
                  onClick={() => carPlateRef.current?.click()}
                >
                  {carPlateBase64 ? "Cambiar foto" : "🚘 Tomar foto"}
                </button>
              </div>

              {carPlateBase64 && (
                <img
                  src={carPlateBase64}
                  alt="Vista previa frontal del vehículo"
                  style={{
                    width: "100%",
                    maxHeight: 140,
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
            Acepto el aviso de privacidad, verificación telefónica OTP y validación biométrica con prueba de vida ≥ {MIN_BIOMETRIC_LIVENESS}% en Chofí.
          </span>
        </label>

        {errMsg && <div className="statusBanner error">{errMsg}</div>}

        <button
          type="button"
          className="btnPrimary"
          disabled={busy}
          onClick={() => void handleCompleteRegistration()}
        >
          {busy
            ? "Registrando y validando biometría…"
            : publicTab === "signup_driver"
              ? "Completar registro de Conductor"
              : "Completar registro e ingresar como Pasajero"}
        </button>
      </div>
    </div>
  );
}
