import { useEffect, useState } from "react";
import { api, setAccessToken } from "./api";
import { normalizeMexicanPhone } from "./utils";

type AuthMode = "login" | "signup_passenger" | "signup_driver";

interface Props {
  onAuthenticated: () => Promise<void>;
  sessionBanner?: string;
  adminUnlocked?: boolean;
}

export function AuthView({ onAuthenticated, sessionBanner, adminUnlocked = false }: Props) {
  const [mode, setMode] = useState<AuthMode>("login");
  const [step, setStep] = useState<"form" | "otp">("form");
  const [fullName, setFullName] = useState("");
  const [phoneInput, setPhoneInput] = useState("");
  const [normalizedPhone, setNormalizedPhone] = useState("");
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [infoMsg, setInfoMsg] = useState("");
  const [errMsg, setErrMsg] = useState("");

  useEffect(() => {
    try {
      window.RutaNative?.setPrivacyScreen?.(step === "otp");
    } catch {
      // Ignore outside Android WebView
    }
    return () => {
      try {
        window.RutaNative?.setPrivacyScreen?.(false);
      } catch {
        // Ignore
      }
    };
  }, [step]);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setStep("form");
    setOtpCode("");
    setErrMsg("");
    setInfoMsg("");
  };

  const handleRequestCode = async () => {
    setErrMsg("");
    setInfoMsg("");
    const phone = normalizeMexicanPhone(phoneInput);
    if (!phone) {
      setErrMsg("Ingresa un número celular mexicano válido de 10 dígitos.");
      return;
    }

    if (mode !== "login") {
      if (fullName.trim().length < 3) {
        setErrMsg("Ingresa tu nombre completo (mínimo 3 caracteres).");
        return;
      }
      if (!privacyAccepted) {
        setErrMsg("Debes aceptar el aviso de privacidad para crear tu cuenta.");
        return;
      }
    }

    setBusy(true);
    try {
      const res =
        mode === "login"
          ? await api.startOtp(phone)
          : mode === "signup_passenger"
            ? await api.startPassengerSignup(phone, fullName.trim(), privacyAccepted)
            : await api.startDriverSignup(phone, fullName.trim(), privacyAccepted);

      setNormalizedPhone(phone);
      setStep("otp");
      setInfoMsg(res.message || "Enviamos un código de verificación por SMS a tu celular.");
    } catch (err: any) {
      setErrMsg(err?.message || "No fue posible enviar el código SMS.");
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyCode = async () => {
    setErrMsg("");
    const cleanCode = otpCode.replace(/\D/g, "");
    if (cleanCode.length < 4) {
      setErrMsg("Ingresa el código numérico recibido por SMS.");
      return;
    }

    setBusy(true);
    try {
      const res =
        mode === "login"
          ? await api.verifyOtp(normalizedPhone, cleanCode)
          : mode === "signup_passenger"
            ? await api.verifyPassengerSignup(
                normalizedPhone,
                fullName.trim(),
                cleanCode,
                privacyAccepted
              )
            : await api.verifyDriverSignup(
                normalizedPhone,
                fullName.trim(),
                cleanCode,
                privacyAccepted
              );

      setAccessToken(res.accessToken);
      try {
        window.RutaNative?.registerPushToken?.(res.accessToken);
      } catch {
        // Ignore outside Android WebView
      }
      await onAuthenticated();
    } catch (err: any) {
      setErrMsg(err?.message || "Código SMS inválido o expirado.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card" style={{ display: "grid", gap: 12 }}>
      <div>
        <h2 style={{ fontSize: 19, fontWeight: 900 }}>Acceso Seguro Chofí</h2>
        <p style={{ fontSize: 12.5, color: "#64748b", marginTop: 3, lineHeight: 1.4 }}>
          Autenticación verificada por SMS en toda la República Mexicana para Pasajeros y Conductores.
        </p>
      </div>

      {adminUnlocked && (
        <div className="statusBanner ok">🛡️ Acceso de Administrador habilitado (12 golpes)</div>
      )}

      {sessionBanner && (
        <div className="statusBanner warn">{sessionBanner}</div>
      )}

      <div className="roleTabs" style={{ gridTemplateColumns: "1fr 1fr 1fr", marginBottom: 2 }}>
        <button
          type="button"
          className={mode === "login" ? "roleTab active" : "roleTab"}
          onClick={() => switchMode("login")}
        >
          Iniciar sesión
        </button>
        <button
          type="button"
          className={mode === "signup_passenger" ? "roleTab active" : "roleTab"}
          onClick={() => switchMode("signup_passenger")}
        >
          Alta Pasajero
        </button>
        <button
          type="button"
          className={mode === "signup_driver" ? "roleTab active" : "roleTab"}
          onClick={() => switchMode("signup_driver")}
        >
          Alta Conductor
        </button>
      </div>

      {step === "form" ? (
        <div style={{ display: "grid", gap: 11 }}>
          {mode !== "login" && (
            <div>
              <label className="fieldLabel" htmlFor="ruta-fullname">
                Nombre completo
              </label>
              <input
                id="ruta-fullname"
                className="textInput"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Ej. Pedro Aguirre"
                autoComplete="name"
              />
            </div>
          )}

          <div>
            <label className="fieldLabel" htmlFor="ruta-phone">
              Celular mexicano (10 dígitos)
            </label>
            <input
              id="ruta-phone"
              className="textInput"
              inputMode="tel"
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void handleRequestCode()}
              placeholder="Ej. 222 123 4567"
              autoComplete="tel"
            />
          </div>

          {mode !== "login" && (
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
                Acepto el aviso de privacidad y el tratamiento seguro de mis datos para operar servicios de movilidad en Chofí.
                {mode === "signup_driver" &&
                  " Mi cuenta requerirá cargar ambos lados de mi INE y autorización administrativa."}
              </span>
            </label>
          )}

          {errMsg && <div className="statusBanner error">{errMsg}</div>}

          <button
            type="button"
            className="btnPrimary"
            disabled={busy}
            onClick={() => void handleRequestCode()}
          >
            {busy ? "Enviando código SMS…" : "Recibir código por SMS"}
          </button>
        </div>
      ) : (
        <div style={{ display: "grid", gap: 11 }}>
          {infoMsg && <div className="statusBanner ok">{infoMsg}</div>}

          <div style={{ fontSize: 12.5, color: "#334155" }}>
            Número verificado: <b>{normalizedPhone}</b>
          </div>

          <div>
            <label className="fieldLabel" htmlFor="ruta-otp">
              Código SMS de verificación
            </label>
            <input
              id="ruta-otp"
              className="textInput"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={10}
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ""))}
              onKeyDown={(e) => e.key === "Enter" && void handleVerifyCode()}
              placeholder="Ingresa el código recibido"
            />
          </div>

          {errMsg && <div className="statusBanner error">{errMsg}</div>}

          <button
            type="button"
            className="btnPrimary"
            disabled={busy}
            onClick={() => void handleVerifyCode()}
          >
            {busy ? "Verificando código…" : "Confirmar e ingresar"}
          </button>

          <button
            type="button"
            className="ghostBtn"
            disabled={busy}
            onClick={() => {
              setStep("form");
              setOtpCode("");
              setErrMsg("");
            }}
          >
            Corregir número o reenviar
          </button>
        </div>
      )}
    </div>
  );
}
