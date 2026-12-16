import { useEffect, useState } from "react";
import { api, getActiveApiBase, setAccessToken } from "./api";
import { normalizeMexicanPhone } from "./utils";

type AuthMode = "login" | "signup_passenger" | "signup_driver";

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
  const [mode, setMode] = useState<AuthMode>("login");
  const [step, setStep] = useState<"form" | "otp">("form");
  const [fullName, setFullName] = useState("");
  const [phoneInput, setPhoneInput] = useState("");
  const [normalizedPhone, setNormalizedPhone] = useState("");
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [infoMsg, setInfoMsg] = useState("");
  const [errMsg, setErrMsg] = useState("");

  useEffect(() => {
    setStep("form");
    setCode("");
    setErrMsg("");
    setInfoMsg("");
    setPhoneInput("");
  }, [adminUnlocked]);

  useEffect(() => {
    try {
      window.RutaNative?.setPrivacyScreen?.(step === "otp");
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
  }, [step]);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setStep("form");
    setCode("");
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

    if (adminUnlocked) {
      if (phone !== RESERVED_ADMIN_PHONE) {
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
          throw new Error(data?.error || "No fue posible enviar el código SMS de administrador.");
        }
        setNormalizedPhone(phone);
        setStep("otp");
        setInfoMsg(data?.message || "Código SMS enviado al teléfono de Administrador.");
      } catch (err: any) {
        setErrMsg(err?.message || "No fue posible enviar el código SMS.");
      } finally {
        setBusy(false);
      }
      return;
    }

    if (phone === RESERVED_ADMIN_PHONE) {
      setErrMsg("Este número no está habilitado para acceso de pasajero ni conductor.");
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
    const cleanCode = code.replace(/\D/g, "");
    if (cleanCode.length < 4) {
      setErrMsg("Ingresa el código numérico recibido por SMS.");
      return;
    }

    setBusy(true);
    try {
      if (adminUnlocked) {
        const resp = await fetch(`${getActiveApiBase()}/auth/otp/verify`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Chofi-Admin": "1"
          },
          body: JSON.stringify({ phone: normalizedPhone, code: cleanCode })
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
        return;
      }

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
        // Web browser context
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
            <h2 style={{ fontSize: 18, fontWeight: 900 }}>🛡️ Acceso Administrador</h2>
            <p style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>
              Panel desbloqueado con 12 toques en pantalla.
            </p>
          </div>
          {onHideAdmin && (
            <button type="button" className="ghostBtn" onClick={onHideAdmin}>
              Ocultar
            </button>
          )}
        </div>

        {step === "form" ? (
          <div style={{ display: "grid", gap: 11 }}>
            <div>
              <label className="fieldLabel" htmlFor="ruta-admin-phone">
                Teléfono exclusivo de Administrador (10 dígitos)
              </label>
              <input
                id="ruta-admin-phone"
                className="textInput"
                inputMode="tel"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && void handleRequestCode()}
                placeholder="Ingresa el número autorizado"
                autoComplete="tel"
              />
            </div>

            {errMsg && <div className="statusBanner error">{errMsg}</div>}

            <button
              type="button"
              className="btnPrimary"
              disabled={busy}
              onClick={() => void handleRequestCode()}
            >
              {busy ? "Enviando código SMS…" : "Recibir código de Administrador"}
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
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                onKeyDown={(e) => e.key === "Enter" && void handleVerifyCode()}
                placeholder="Código recibido por SMS"
              />
            </div>

            {errMsg && <div className="statusBanner error">{errMsg}</div>}

            <button
              type="button"
              className="btnPrimary"
              disabled={busy}
              onClick={() => void handleVerifyCode()}
            >
              {busy ? "Verificando…" : "Abrir Panel de Administrador"}
            </button>
            <button
              type="button"
              className="ghostBtn"
              disabled={busy}
              onClick={() => {
                setStep("form");
                setCode("");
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
      <div>
        <h2 style={{ fontSize: 19, fontWeight: 900 }}>Acceso Seguro Chofí</h2>
        <p style={{ fontSize: 12.5, color: "#64748b", marginTop: 3, lineHeight: 1.4 }}>
          Autenticación verificada por SMS para Pasajeros y Conductores en toda la República Mexicana.
        </p>
      </div>

      {sessionBanner && <div className="statusBanner warn">{sessionBanner}</div>}

      <div className="roleTabs" style={{ gridTemplateColumns: "1fr 1fr 1fr", marginBottom: 2 }}>
        <button
          type="button"
          className={mode === "login" ? "roleTab active" : "roleTab"}
          onClick={() => switchMode("login")}
        >
          Entrar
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
                placeholder="Nombre y apellidos"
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
                  " Mi cuenta requerirá cargar INE (frente y reverso), verificación facial con prueba de vida ≥ 65% y autorización."}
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
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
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
              setCode("");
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
