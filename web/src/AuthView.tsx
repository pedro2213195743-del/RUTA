import { useEffect, useState } from "react";
import { getActiveApiBase, setAccessToken } from "./api";
import { normalizeMexicanPhone } from "./utils";

type PublicRoleTab = "signup_passenger" | "signup_driver";

const RESERVED_ADMIN_PHONE = "+522213195743";

function getOrCreateDevicePhone(role: "passenger" | "driver"): string {
  const storageKey = `chofi_dev_id_${role}`;
  try {
    const existing = sessionStorage.getItem(storageKey);
    if (existing && /^\+528[01]\d{8}$/.test(existing)) {
      return existing;
    }
  } catch {
    // Ignore storage error
  }
  const prefix = role === "driver" ? "+5281" : "+5280";
  const arr = new Uint32Array(2);
  crypto.getRandomValues(arr);
  const digits = (String(arr[0]) + String(arr[1])).replace(/\D/g, "").padEnd(8, "7").slice(0, 8);
  const generated = `${prefix}${digits}`;
  try {
    sessionStorage.setItem(storageKey, generated);
  } catch {
    // Ignore storage error
  }
  return generated;
}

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
  const [fullName, setFullName] = useState(() => {
    try {
      return sessionStorage.getItem("chofi_public_name") || "";
    } catch {
      return "";
    }
  });
  const [privacyAccepted, setPrivacyAccepted] = useState(true);

  const [adminStep, setAdminStep] = useState<"form" | "otp">("form");
  const [adminPhoneInput, setAdminPhoneInput] = useState("");
  const [normalizedAdminPhone, setNormalizedAdminPhone] = useState("");
  const [code, setCode] = useState("");

  const [busy, setBusy] = useState(false);
  const [infoMsg, setInfoMsg] = useState("");
  const [errMsg, setErrMsg] = useState("");

  useEffect(() => {
    setAdminStep("form");
    setCode("");
    setErrMsg("");
    setInfoMsg("");
    setAdminPhoneInput("");
  }, [adminUnlocked]);

  useEffect(() => {
    try {
      window.RutaNative?.setPrivacyScreen?.(adminUnlocked && adminStep === "otp");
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
  }, [adminUnlocked, adminStep]);

  const handlePublicAccess = async () => {
    setErrMsg("");
    setInfoMsg("");
    if (fullName.trim().length < 3) {
      setErrMsg("Ingresa tu nombre completo (mínimo 3 caracteres).");
      return;
    }
    if (!privacyAccepted) {
      setErrMsg("Debes aceptar el aviso de privacidad para continuar.");
      return;
    }

    setBusy(true);
    try {
      const role = publicTab === "signup_driver" ? "driver" : "passenger";
      const devicePhone = getOrCreateDevicePhone(role);
      try {
        sessionStorage.setItem("chofi_public_name", fullName.trim());
      } catch {
        // Ignore
      }
      const resp = await fetch(`${getActiveApiBase()}/public/direct-access`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role,
          fullName: fullName.trim(),
          phone: devicePhone,
          privacyAccepted
        })
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.accessToken) {
        throw new Error(data?.error || "No fue posible completar tu acceso.");
      }
      setAccessToken(data.accessToken);
      try {
        window.RutaNative?.registerPushToken?.(data.accessToken);
      } catch {
        // Web browser context
      }
      await onAuthenticated();
    } catch (err: any) {
      setErrMsg(err?.message || "No fue posible completar tu acceso.");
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
    const cleanCode = code.replace(/\D/g, "");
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
              Acceso exclusivo por SMS desbloqueado con 12 toques.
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
                Celular mexicano (10 dígitos)
              </label>
              <input
                id="ruta-admin-phone"
                className="textInput"
                inputMode="tel"
                value={adminPhoneInput}
                onChange={(e) => setAdminPhoneInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && void handleAdminRequestSms()}
                placeholder="Número exclusivo de Administrador"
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
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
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
        <h2 style={{ fontSize: 19, fontWeight: 900 }}>Chofí</h2>
        <p style={{ fontSize: 12.5, color: "#64748b", marginTop: 3, lineHeight: 1.4 }}>
          Selecciona tu perfil para comenzar en toda la República Mexicana.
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
            Nombre completo
          </label>
          <input
            id="ruta-fullname"
            className="textInput"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void handlePublicAccess()}
            placeholder="Nombre y apellidos"
            autoComplete="name"
          />
        </div>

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
            Acepto el aviso de privacidad y el tratamiento seguro de mis datos en Chofí.
            {publicTab === "signup_driver" &&
              " Mi cuenta requerirá INE (frente y reverso), verificación facial con prueba de vida ≥ 65% y autorización."}
          </span>
        </label>

        {errMsg && <div className="statusBanner error">{errMsg}</div>}

        <button
          type="button"
          className="btnPrimary"
          disabled={busy}
          onClick={() => void handlePublicAccess()}
        >
          {busy
            ? "Ingresando…"
            : publicTab === "signup_driver"
              ? "Continuar como Conductor"
              : "Continuar como Pasajero"}
        </button>
      </div>
    </div>
  );
}
