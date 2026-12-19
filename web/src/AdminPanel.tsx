import { useEffect, useState } from "react";
import { api } from "./api";
import type { Application, ApplicationDetail } from "./api";
import { sanitizeCsvCell } from "./utils";

type AdminTab = "summary" | "applications" | "monitor" | "roster" | "reports";

interface Props {
  onOpenSecurePreview: (src: string, title: string, expiresNote?: string) => void;
  onToast: (icon: string, title: string, body: string) => void;
}

function todayIsoMx(): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Mexico_City",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === "year")?.value || "2026";
  const m = parts.find((p) => p.type === "month")?.value || "01";
  const d = parts.find((p) => p.type === "day")?.value || "01";
  return `${y}-${m}-${d}`;
}

export function AdminPanel({ onOpenSecurePreview, onToast }: Props) {
  const [tab, setTab] = useState<AdminTab>("summary");
  const [summary, setSummary] = useState<any | null>(null);
  const [sysHealth, setSysHealth] = useState<any | null>(null);

  const [smsCfg, setSmsCfg] = useState<any | null>(null);
  const [smsProvider, setSmsProvider] = useState<"textbee" | "smsmasivos" | "twilio">("textbee");
  const [textbeeCred, setTextbeeCred] = useState("");
  const [textbeeDeviceId, setTextbeeDeviceId] = useState("");
  const [smsmasivosCred, setSmsmasivosCred] = useState("");
  const [twilioSid, setTwilioSid] = useState("");
  const [twilioCred, setTwilioCred] = useState("");
  const [twilioVerifySid, setTwilioVerifySid] = useState("");
  const [twilioFromNumber, setTwilioFromNumber] = useState("");
  const [smsTestPhone, setSmsTestPhone] = useState("");
  const [smsBusy, setSmsBusy] = useState(false);

  const [applications, setApplications] = useState<Application[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [selectedApp, setSelectedApp] = useState<ApplicationDetail | null>(null);
  const [decisionReason, setDecisionReason] = useState("");
  const [decisionMode, setDecisionMode] = useState<"correction" | "reject" | null>(null);

  const [monitorData, setMonitorData] = useState<any | null>(null);

  const [roster, setRoster] = useState<any[]>([]);
  const [sanctionTarget, setSanctionTarget] = useState<string | null>(null);
  const [sanctionType, setSanctionType] = useState<"warning" | "suspension">("warning");
  const [sanctionReason, setSanctionReason] = useState("");
  const [activeSanctions, setActiveSanctions] = useState<Record<string, any[]>>({});
  const [liftNote, setLiftNote] = useState("");

  const [incidents, setIncidents] = useState<any[]>([]);
  const [reportFrom, setReportFrom] = useState(todayIsoMx);
  const [reportTo, setReportTo] = useState(todayIsoMx);
  const [reportGroup, setReportGroup] = useState<"day" | "week" | "month">("day");
  const [reportData, setReportData] = useState<any | null>(null);

  const [busy, setBusy] = useState(false);
  const [errMsg, setErrMsg] = useState("");

  const loadSummary = async () => {
    setErrMsg("");
    try {
      const [sum, health, sms] = await Promise.all([
        api.adminDashboardSummary(),
        api.adminSystemHealth().catch(() => null),
        api.adminGetSmsProvider().catch(() => null)
      ]);
      setSummary(sum);
      setSysHealth(health);
      if (sms) {
        setSmsCfg(sms);
        if (sms.activeProvider === "textbee" || sms.activeProvider === "smsmasivos" || sms.activeProvider === "twilio") {
          setSmsProvider(sms.activeProvider);
        }
        if (sms.textbeeDeviceId) setTextbeeDeviceId(sms.textbeeDeviceId);
        if (sms.twilioFromNumber) setTwilioFromNumber(sms.twilioFromNumber);
      }
    } catch (err: any) {
      setErrMsg(err?.message || "No se pudo cargar el resumen operativo.");
    }
  };

  const saveSmsProvider = async () => {
    setSmsBusy(true);
    setErrMsg("");
    try {
      const payload: Record<string, any> = { activeProvider: smsProvider };
      if (smsProvider === "textbee") {
        if (textbeeCred.trim()) payload.textbeeCred = textbeeCred.trim();
        if (textbeeDeviceId.trim()) payload.textbeeDeviceId = textbeeDeviceId.trim();
      } else if (smsProvider === "smsmasivos") {
        if (smsmasivosCred.trim()) payload.smsmasivosCred = smsmasivosCred.trim();
      } else if (smsProvider === "twilio") {
        if (twilioSid.trim()) payload.twilioSid = twilioSid.trim();
        if (twilioCred.trim()) payload.twilioCred = twilioCred.trim();
        if (twilioVerifySid.trim()) payload.twilioVerifySid = twilioVerifySid.trim();
        if (twilioFromNumber.trim()) payload.twilioFromNumber = twilioFromNumber.trim();
      }
      await api.adminSaveSmsProvider(payload);
      const refreshed = await api.adminGetSmsProvider().catch(() => null);
      if (refreshed) {
        setSmsCfg(refreshed);
        if (refreshed.activeProvider === "textbee" || refreshed.activeProvider === "smsmasivos" || refreshed.activeProvider === "twilio") {
          setSmsProvider(refreshed.activeProvider);
        }
      }
      setTextbeeCred("");
      setSmsmasivosCred("");
      setTwilioCred("");
      onToast("✅", "Proveedor SMS guardado", "Se activó " + smsProvider + " para el envío de códigos OTP.");
    } catch (err: any) {
      setErrMsg(err?.message || "No se pudo guardar la configuración SMS.");
    } finally {
      setSmsBusy(false);
    }
  };

  const testSmsProvider = async () => {
    const cleanPhone = smsTestPhone.replace(/\D/g, "").slice(-10);
    if (cleanPhone.length !== 10) {
      setErrMsg("Ingresa un número celular válido de 10 dígitos para probar SMS.");
      return;
    }
    setSmsBusy(true);
    setErrMsg("");
    try {
      await api.adminTestSmsProvider(cleanPhone);
      onToast("📲", "SMS OTP enviado", "Se envió un código OTP real de prueba al " + cleanPhone + ".");
    } catch (err: any) {
      setErrMsg(err?.message || "No se pudo enviar el SMS de prueba.");
    } finally {
      setSmsBusy(false);
    }
  };

  const loadApplications = async (filter = statusFilter) => {
    setErrMsg("");
    try {
      const res = await api.listApplications(filter || undefined);
      setApplications(res.applications);
    } catch (err: any) {
      setErrMsg(err?.message || "No se pudieron listar las solicitudes.");
    }
  };

  const openApplicationDetail = async (id: string) => {
    setBusy(true);
    setErrMsg("");
    try {
      const detail = await api.getApplication(id);
      setSelectedApp(detail);
      setDecisionMode(null);
      setDecisionReason("");
    } catch (err: any) {
      setErrMsg(err?.message || "No se pudo abrir el expediente.");
    } finally {
      setBusy(false);
    }
  };

  const loadMonitor = async () => {
    setErrMsg("");
    try {
      setMonitorData(await api.adminRideMonitor());
    } catch (err: any) {
      setErrMsg(err?.message || "No se pudo consultar el monitor de viajes.");
    }
  };

  const loadRoster = async () => {
    setErrMsg("");
    try {
      const res = await api.adminDriverRoster();
      setRoster(res.drivers);
    } catch (err: any) {
      setErrMsg(err?.message || "No se pudo cargar el padrón de conductores.");
    }
  };

  const loadReportsAndIncidents = async () => {
    setErrMsg("");
    try {
      const [inc, rep] = await Promise.all([
        api.adminSecurityIncidents(),
        api.adminReports(reportFrom, reportTo, reportGroup)
      ]);
      setIncidents(inc.incidents || []);
      setReportData(rep);
    } catch (err: any) {
      setErrMsg(err?.message || "No se pudieron cargar reportes o incidentes.");
    }
  };

  useEffect(() => {
    if (tab === "summary") void loadSummary();
    else if (tab === "applications") void loadApplications();
    else if (tab === "monitor") void loadMonitor();
    else if (tab === "roster") void loadRoster();
    else if (tab === "reports") void loadReportsAndIncidents();
  }, [tab]);

  const handleViewPrivateIne = async (docId: string, label: string) => {
    setBusy(true);
    setErrMsg("");
    try {
      const signed = await api.documentUrl(docId);
      onOpenSecurePreview(
        signed.url,
        label,
        `Enlace privado S3 válido por ${signed.expiresInSeconds} segundos`
      );
    } catch (err: any) {
      setErrMsg(err?.message || "No se pudo generar el enlace firmado del documento.");
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyDoc = async (
    docId: string,
    decision: "approved" | "correction_required"
  ) => {
    if (!selectedApp) return;
    setBusy(true);
    setErrMsg("");
    try {
      await api.verifyDocument(docId, decision);
      await openApplicationDetail(selectedApp.id);
      await loadApplications();
      onToast("🪪", "Documento revisado", `Estado actualizado a ${decision}.`);
    } catch (err: any) {
      setErrMsg(err?.message || "No se pudo registrar la revisión documental.");
    } finally {
      setBusy(false);
    }
  };

  const handleApproveDriver = async () => {
    if (!selectedApp) return;
    setBusy(true);
    setErrMsg("");
    try {
      await api.approve(selectedApp.id);
      onToast("✅", "Conductor autorizado", "Cupo validado atómicamente en PostgreSQL.");
      await openApplicationDetail(selectedApp.id);
      await loadApplications();
      await loadSummary();
    } catch (err: any) {
      setErrMsg(err?.message || "No fue posible autorizar la solicitud.");
    } finally {
      setBusy(false);
    }
  };

  const handleCorrectionOrReject = async () => {
    if (!selectedApp || !decisionMode || !decisionReason.trim()) {
      setErrMsg("Escribe el motivo obligatorio para el conductor.");
      return;
    }
    setBusy(true);
    setErrMsg("");
    try {
      if (decisionMode === "correction") {
        await api.correction(selectedApp.id, decisionReason.trim());
        onToast("✏️", "Corrección solicitada", "El conductor deberá recargar su documento.");
      } else {
        await api.reject(selectedApp.id, decisionReason.trim());
        onToast("🚫", "Solicitud rechazada", "Se registró en la bitácora administrativa.");
      }
      setDecisionMode(null);
      setDecisionReason("");
      await openApplicationDetail(selectedApp.id);
      await loadApplications();
    } catch (err: any) {
      setErrMsg(err?.message || "No se pudo guardar la resolución.");
    } finally {
      setBusy(false);
    }
  };

  const handleAddSanction = async (appId: string) => {
    if (sanctionReason.trim().length < 5) {
      setErrMsg("Indica el motivo de la medida administrativa (mínimo 5 caracteres).");
      return;
    }
    setBusy(true);
    setErrMsg("");
    try {
      await api.addDriverSanction(appId, sanctionType, sanctionReason.trim());
      setSanctionReason("");
      setSanctionTarget(null);
      const list = await api.listDriverSanctions(appId);
      setActiveSanctions((prev) => ({ ...prev, [appId]: list.sanctions }));
      await loadRoster();
      onToast("🛡️", "Medida aplicada", `Se registró ${sanctionType} en PostgreSQL.`);
    } catch (err: any) {
      setErrMsg(err?.message || "No se pudo aplicar la sanción.");
    } finally {
      setBusy(false);
    }
  };

  const handleLiftSanction = async (appId: string, sanctionId: string) => {
    if (liftNote.trim().length < 4) {
      setErrMsg("Escribe una nota de levantamiento.");
      return;
    }
    setBusy(true);
    setErrMsg("");
    try {
      await api.liftDriverSanction(appId, sanctionId, liftNote.trim());
      setLiftNote("");
      const list = await api.listDriverSanctions(appId);
      setActiveSanctions((prev) => ({ ...prev, [appId]: list.sanctions }));
      await loadRoster();
      onToast("✅", "Medida levantada", "Estado del conductor actualizado.");
    } catch (err: any) {
      setErrMsg(err?.message || "No se pudo levantar la sanción.");
    } finally {
      setBusy(false);
    }
  };

  const exportCsv = () => {
    if (!reportData?.timeline) return;
    const rows = [
      ["Periodo", "Solicitados", "Completados", "Cancelados", "Tarifa_Bruta_MXN"]
        .map(sanitizeCsvCell)
        .join(","),
      ...reportData.timeline.map((row: any) =>
        [
          row.period,
          row.requested,
          row.completed,
          row.cancelled,
          row.gross_driver_fare_mxn
        ]
          .map(sanitizeCsvCell)
          .join(",")
      )
    ];
    const blob = new Blob(["\uFEFF" + rows.join("\n")], {
      type: "text/csv;charset=utf-8;"
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ruta-reporte-${reportFrom}-${reportTo}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div className="card" style={{ padding: 10 }}>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(5, 1fr)",
            gap: 5
          }}
        >
          {(
            [
              ["summary", "Resumen"],
              ["applications", "INE"],
              ["monitor", "GPS"],
              ["roster", "Padrón"],
              ["reports", "Reportes"]
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className="ghostBtn"
              style={{
                padding: "8px 4px",
                fontSize: 11.5,
                background: tab === key ? "#0f172a" : "#f8fafc",
                color: tab === key ? "#ffffff" : "#334155",
                borderColor: tab === key ? "#0f172a" : "#e2e8f0"
              }}
              onClick={() => setTab(key)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {errMsg && <div className="statusBanner error">{errMsg}</div>}

      {tab === "summary" && (
        <div className="card" style={{ display: "grid", gap: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h3 style={{ fontSize: 17, fontWeight: 900 }}> Operación e Infraestructura</h3>
            <button type="button" className="ghostBtn" onClick={() => void loadSummary()}>
              Actualizar
            </button>
          </div>

          {summary && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <div className="reqItem" style={{ marginBottom: 0 }}>
                <div style={{ fontSize: 11, fontWeight: 800, color: "#64748b" }}>
                  CONDUCTORES AUTORIZADOS
                </div>
                <div style={{ fontSize: 21, fontWeight: 900, color: "#047857" }}>
                  {summary.drivers.authorized} / {summary.capacity}
                </div>
                <div style={{ fontSize: 11.5, color: "#475569" }}>
                  {summary.drivers.pending} en revisión · {summary.drivers.suspended} suspendidos
                </div>
              </div>
              <div className="reqItem" style={{ marginBottom: 0 }}>
                <div style={{ fontSize: 11, fontWeight: 800, color: "#64748b" }}>VIAJES HOY</div>
                <div style={{ fontSize: 21, fontWeight: 900, color: "#0f172a" }}>
                  {summary.rides.completed_today} completados
                </div>
                <div style={{ fontSize: 11.5, color: "#475569" }}>
                  {summary.rides.active} activos · {summary.openIncidents} incidentes abiertos
                </div>
              </div>
            </div>
          )}

          {sysHealth && (
            <div
              style={{
                background: "#f8fafc",
                border: "1px solid #cbd5e1",
                borderRadius: 14,
                padding: 12,
                fontSize: 12.5,
                display: "grid",
                gap: 6
              }}
            >
              <span className="fieldLabel" style={{ marginBottom: 0 }}>
                Monitoreo de Servicios (v{sysHealth.version})
              </span>
              <div>
                <b>PostgreSQL:</b> {sysHealth.database} · <b>Bucket S3 privado:</b>{" "}
                {sysHealth.storage.bucket} (TTL URL {sysHealth.storage.signedUrlTtlSeconds}s)
              </div>
              <div>
                <b>Google Maps/Routes:</b>{" "}
                {sysHealth.integrations.googleMapsConfigured ? "Configurado" : "Pendiente"} ·{" "}
                <b>Twilio SMS:</b>{" "}
                {sysHealth.integrations.twilioVerifyConfigured ? "Configurado" : "Pendiente"} ·{" "}
                <b>Firebase FCM:</b>{" "}
                {sysHealth.integrations.firebasePushConfigured ? "Configurado" : "Pendiente"}
              </div>
              <div>
                <b>Peticiones HTTP:</b> {sysHealth.metrics.totalRequests} · <b>Errores 5xx:</b>{" "}
                {sysHealth.metrics.http5xxCount} · <b>Errores BD:</b>{" "}
                {sysHealth.metrics.dbErrorCount} · <b>RAM:</b> {sysHealth.metrics.memoryRssMb} MB
              </div>
            </div>
          )}

          <div style={{ padding: 14, borderRadius: 14, background: "linear-gradient(135deg, rgba(16,185,129,0.14), rgba(5,150,105,0.08))", border: "1.5px solid #10b981", fontSize: 12.5, display: "grid", gap: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
              <span className="fieldLabel" style={{ marginBottom: 0, color: "#065f46" }}>📲 Proveedor SMS OTP (Sin Modo Trial)</span>
              <span style={{ fontSize: 11, fontWeight: 700, padding: "3px 8px", borderRadius: 999, background: smsCfg?.textbeeConfigured || smsCfg?.smsmasivosConfigured || smsCfg?.customTwilioConfigured || smsCfg?.envTwilioConfigured ? "#d1fae5" : "#fef3c7", color: smsCfg?.textbeeConfigured || smsCfg?.smsmasivosConfigured || smsCfg?.customTwilioConfigured || smsCfg?.envTwilioConfigured ? "#065f46" : "#92400e" }}>
                {smsCfg?.textbeeConfigured ? "TextBee Gratis conectado" : smsCfg?.smsmasivosConfigured ? "SMS Masivos conectado" : smsCfg?.customTwilioConfigured || smsCfg?.envTwilioConfigured ? "Twilio conectado" : "Sin proveedor conectado"}
              </span>
            </div>
            {smsCfg && (
              <div style={{ fontSize: 11.5, color: "#065f46" }}>
                Activo: <b>{smsCfg.activeProvider || "—"}</b> · TextBee Gratis: <b>{smsCfg.textbeeConfigured ? "Conectado" : "Pendiente"}</b> · SMS Masivos: <b>{smsCfg.smsmasivosConfigured ? "Conectado" : "Pendiente"}</b> · Twilio: <b>{smsCfg.customTwilioConfigured || smsCfg.envTwilioConfigured ? "Conectado" : "Pendiente"}</b>
              </div>
            )}
            <select className="miniInput" value={smsProvider} onChange={(e) => setSmsProvider(e.target.value as "textbee" | "smsmasivos" | "twilio")}>
              <option value="textbee">🐝 TextBee Gratis (Sin tarjeta · Sin modo Trial · Usa tu SIM Android)</option>
              <option value="smsmasivos">🇲🇽 SMS Masivos México (Nube directa Telcel / AT&amp;T / Movistar)</option>
              <option value="twilio">☁️ Twilio SMS / Verify (Cuenta completa sin Trial)</option>
            </select>
            {smsProvider === "textbee" && (
              <div style={{ display: "grid", gap: 8 }}>
                <div style={{ fontSize: 12, color: "#064e3b", lineHeight: 1.4 }}>
                  <b>2 pasos rápidos:</b> 1) Instala la app TextBee en un Android con tu SIM. 2) Copia tu llave y opcionalmente el Device ID desde el panel de TextBee.
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <a href="https://textbee.dev/download" target="_blank" rel="noopener noreferrer" className="btnSecondary" style={{ textDecoration: "none", display: "inline-flex", alignItems: "center" }}>1. Descargar App TextBee</a>
                  <a href="https://app.textbee.dev/dashboard" target="_blank" rel="noopener noreferrer" className="btnSecondary" style={{ textDecoration: "none", display: "inline-flex", alignItems: "center" }}>2. Abrir Panel / Llave</a>
                </div>
                <input type="text" className="miniInput" placeholder="Pega aquí tu llave de TextBee" value={textbeeCred} onChange={(e) => setTextbeeCred(e.target.value)} />
                <input type="text" className="miniInput" placeholder="Device ID opcional" value={textbeeDeviceId} onChange={(e) => setTextbeeDeviceId(e.target.value)} />
              </div>
            )}
            {smsProvider === "smsmasivos" && (
              <div style={{ display: "grid", gap: 8 }}>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <a href="https://www.smsmasivos.com.mx/api-sms" target="_blank" rel="noopener noreferrer" className="btnSecondary" style={{ textDecoration: "none", display: "inline-flex", alignItems: "center" }}>Abrir API SMS Masivos México</a>
                </div>
                <input type="text" className="miniInput" placeholder="Pega aquí tu llave de SMS Masivos" value={smsmasivosCred} onChange={(e) => setSmsmasivosCred(e.target.value)} />
              </div>
            )}
            {smsProvider === "twilio" && (
              <div style={{ display: "grid", gap: 8 }}>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <a href="https://console.twilio.com/us1/billing/manage-billing/upgrade" target="_blank" rel="noopener noreferrer" className="btnSecondary" style={{ textDecoration: "none", display: "inline-flex", alignItems: "center" }}>Quitar modo Trial en Twilio Console</a>
                </div>
                <input type="text" className="miniInput" placeholder="Account SID de Twilio (opcional)" value={twilioSid} onChange={(e) => setTwilioSid(e.target.value)} />
                <input type="text" className="miniInput" placeholder="Auth Token / llave de Twilio (opcional)" value={twilioCred} onChange={(e) => setTwilioCred(e.target.value)} />
                <input type="text" className="miniInput" placeholder="Verify Service SID (opcional)" value={twilioVerifySid} onChange={(e) => setTwilioVerifySid(e.target.value)} />
                <input type="text" className="miniInput" placeholder="Número Twilio From (ej. +52..., opcional)" value={twilioFromNumber} onChange={(e) => setTwilioFromNumber(e.target.value)} />
              </div>
            )}
            <button type="button" className="btnPrimary" disabled={smsBusy} onClick={() => void saveSmsProvider()} style={{ background: "#059669", borderColor: "#047857" }}>💾 Guardar y activar proveedor SMS</button>
            <div style={{ display: "flex", gap: 8, alignItems: "center", paddingTop: 4, borderTop: "1px solid rgba(16,185,129,0.3)" }}>
              <input type="tel" className="miniInput" style={{ flex: 1 }} placeholder="Celular de prueba de 10 dígitos" value={smsTestPhone} onChange={(e) => setSmsTestPhone(e.target.value)} />
              <button type="button" className="btnSecondary" disabled={smsBusy} onClick={() => void testSmsProvider()} style={{ whiteSpace: "nowrap" }}>Probar SMS</button>
            </div>
          </div>

          <div style={{ padding: 14, borderRadius: 14, background: "linear-gradient(135deg, rgba(16,185,129,0.14), rgba(5,150,105,0.08))", border: "1.5px solid #10b981", fontSize: 12.5, display: "grid", gap: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
              <span className="fieldLabel" style={{ marginBottom: 0, color: "#065f46" }}>📲 Proveedor SMS OTP (Sin Modo Trial)</span>
              <span style={{ fontSize: 11, fontWeight: 700, padding: "3px 8px", borderRadius: 999, background: smsCfg?.textbeeConfigured || smsCfg?.smsmasivosConfigured || smsCfg?.customTwilioConfigured || smsCfg?.envTwilioConfigured ? "#d1fae5" : "#fef3c7", color: smsCfg?.textbeeConfigured || smsCfg?.smsmasivosConfigured || smsCfg?.customTwilioConfigured || smsCfg?.envTwilioConfigured ? "#065f46" : "#92400e" }}>
                {smsCfg?.textbeeConfigured ? "TextBee Gratis conectado" : smsCfg?.smsmasivosConfigured ? "SMS Masivos conectado" : smsCfg?.customTwilioConfigured || smsCfg?.envTwilioConfigured ? "Twilio conectado" : "Sin proveedor conectado"}
              </span>
            </div>
            {smsCfg && (
              <div style={{ fontSize: 11.5, color: "#065f46" }}>
                Activo: <b>{smsCfg.activeProvider || "—"}</b> · TextBee Gratis: <b>{smsCfg.textbeeConfigured ? "Conectado" : "Pendiente"}</b> · SMS Masivos: <b>{smsCfg.smsmasivosConfigured ? "Conectado" : "Pendiente"}</b> · Twilio: <b>{smsCfg.customTwilioConfigured || smsCfg.envTwilioConfigured ? "Conectado" : "Pendiente"}</b>
              </div>
            )}
            <select className="miniInput" value={smsProvider} onChange={(e) => setSmsProvider(e.target.value as "textbee" | "smsmasivos" | "twilio")}>
              <option value="textbee">🐝 TextBee Gratis (Sin tarjeta · Sin modo Trial · Usa tu SIM Android)</option>
              <option value="smsmasivos">🇲🇽 SMS Masivos México (Nube directa Telcel / AT&amp;T / Movistar)</option>
              <option value="twilio">☁️ Twilio SMS / Verify (Cuenta completa sin Trial)</option>
            </select>
            {smsProvider === "textbee" && (
              <div style={{ display: "grid", gap: 8 }}>
                <div style={{ fontSize: 12, color: "#064e3b", lineHeight: 1.4 }}>
                  <b>2 pasos rápidos:</b> 1) Instala la app TextBee en un Android con tu SIM. 2) Copia tu llave y opcionalmente el Device ID desde el panel de TextBee.
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <a href="https://textbee.dev/download" target="_blank" rel="noopener noreferrer" className="btnSecondary" style={{ textDecoration: "none", display: "inline-flex", alignItems: "center" }}>1. Descargar App TextBee</a>
                  <a href="https://app.textbee.dev/dashboard" target="_blank" rel="noopener noreferrer" className="btnSecondary" style={{ textDecoration: "none", display: "inline-flex", alignItems: "center" }}>2. Abrir Panel / Llave</a>
                </div>
                <input type="text" className="miniInput" placeholder="Pega aquí tu llave de TextBee" value={textbeeCred} onChange={(e) => setTextbeeCred(e.target.value)} />
                <input type="text" className="miniInput" placeholder="Device ID opcional" value={textbeeDeviceId} onChange={(e) => setTextbeeDeviceId(e.target.value)} />
              </div>
            )}
            {smsProvider === "smsmasivos" && (
              <div style={{ display: "grid", gap: 8 }}>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <a href="https://www.smsmasivos.com.mx/api-sms" target="_blank" rel="noopener noreferrer" className="btnSecondary" style={{ textDecoration: "none", display: "inline-flex", alignItems: "center" }}>Abrir API SMS Masivos México</a>
                </div>
                <input type="text" className="miniInput" placeholder="Pega aquí tu llave de SMS Masivos" value={smsmasivosCred} onChange={(e) => setSmsmasivosCred(e.target.value)} />
              </div>
            )}
            {smsProvider === "twilio" && (
              <div style={{ display: "grid", gap: 8 }}>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <a href="https://console.twilio.com/us1/billing/manage-billing/upgrade" target="_blank" rel="noopener noreferrer" className="btnSecondary" style={{ textDecoration: "none", display: "inline-flex", alignItems: "center" }}>Quitar modo Trial en Twilio Console</a>
                </div>
                <input type="text" className="miniInput" placeholder="Account SID de Twilio (opcional)" value={twilioSid} onChange={(e) => setTwilioSid(e.target.value)} />
                <input type="text" className="miniInput" placeholder="Auth Token / llave de Twilio (opcional)" value={twilioCred} onChange={(e) => setTwilioCred(e.target.value)} />
                <input type="text" className="miniInput" placeholder="Verify Service SID (opcional)" value={twilioVerifySid} onChange={(e) => setTwilioVerifySid(e.target.value)} />
                <input type="text" className="miniInput" placeholder="Número Twilio From (ej. +52..., opcional)" value={twilioFromNumber} onChange={(e) => setTwilioFromNumber(e.target.value)} />
              </div>
            )}
            <button type="button" className="btnPrimary" disabled={smsBusy} onClick={() => void saveSmsProvider()} style={{ background: "#059669", borderColor: "#047857" }}>💾 Guardar y activar proveedor SMS</button>
            <div style={{ display: "flex", gap: 8, alignItems: "center", paddingTop: 4, borderTop: "1px solid rgba(16,185,129,0.3)" }}>
              <input type="tel" className="miniInput" style={{ flex: 1 }} placeholder="Celular de prueba de 10 dígitos" value={smsTestPhone} onChange={(e) => setSmsTestPhone(e.target.value)} />
              <button type="button" className="btnSecondary" disabled={smsBusy} onClick={() => void testSmsProvider()} style={{ whiteSpace: "nowrap" }}>Probar SMS</button>
            </div>
          </div>
        </div>
      )}

      {tab === "applications" && (
        <div className="card" style={{ display: "grid", gap: 11 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <span className="fieldLabel" style={{ marginBottom: 0 }}>
              Expedientes e INE ({applications.length})
            </span>
            <select
              className="miniInput"
              style={{ width: "auto" }}
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                void loadApplications(e.target.value);
              }}
            >
              <option value="">Todos</option>
              <option value="pending">Pendientes</option>
              <option value="under_review">En revisión</option>
              <option value="correction_required">Corrección</option>
              <option value="authorized">Autorizados</option>
              <option value="rejected">Rechazados</option>
            </select>
          </div>

          {selectedApp ? (
            <div className="reqItem" style={{ marginBottom: 0, display: "grid", gap: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <b style={{ fontSize: 15 }}>{selectedApp.full_name || "Solicitante"}</b>
                  <div style={{ fontSize: 12, color: "#475569" }}>
                    Estado: <b>{selectedApp.status}</b>
                  </div>
                </div>
                <button
                  type="button"
                  className="ghostBtn"
                  onClick={() => setSelectedApp(null)}
                >
                  Volver
                </button>
              </div>

              <div style={{ display: "grid", gap: 8 }}>
                {selectedApp.documents.length === 0 ? (
                  <div style={{ fontSize: 12.5, color: "#64748b" }}>
                    El conductor aún no ha cargado fotografías de su INE.
                  </div>
                ) : (
                  selectedApp.documents.map((doc) => (
                    <div
                      key={doc.id}
                      style={{
                        background: "#ffffff",
                        border: "1px solid #cbd5e1",
                        borderRadius: 12,
                        padding: 10,
                        display: "grid",
                        gap: 7
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5 }}>
                        <b>{doc.type === "ine_front" ? "INE · Frente" : "INE · Reverso"}</b>
                        <span>Estado: {doc.verificationStatus}</span>
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6 }}>
                        <button
                          type="button"
                          className="ghostBtn"
                          disabled={busy}
                          onClick={() =>
                            void handleViewPrivateIne(
                              doc.id,
                              `${selectedApp.full_name || "Conductor"} · ${doc.type}`
                            )
                          }
                        >
                          Ver (60s)
                        </button>
                        <button
                          type="button"
                          className="ghostBtn"
                          style={{ color: "#047857", borderColor: "#a7f3d0" }}
                          disabled={busy}
                          onClick={() => void handleVerifyDoc(doc.id, "approved")}
                        >
                          Aprobar lado
                        </button>
                        <button
                          type="button"
                          className="ghostBtn"
                          style={{ color: "#b45309", borderColor: "#fde68a" }}
                          disabled={busy}
                          onClick={() => void handleVerifyDoc(doc.id, "correction_required")}
                        >
                          Pedir foto
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {!["authorized", "rejected", "suspended"].includes(selectedApp.status) && (
                <div style={{ display: "grid", gap: 7 }}>
                  <button
                    type="button"
                    className="btnPrimary"
                    disabled={busy}
                    onClick={() => void handleApproveDriver()}
                  >
                    Autorizar conductor (valida cupo máx. 10,000)
                  </button>
                  <div className="navGrid">
                    <button
                      type="button"
                      className="ghostBtn"
                      onClick={() => setDecisionMode("correction")}
                    >
                      Solicitar corrección
                    </button>
                    <button
                      type="button"
                      className="ghostBtn"
                      style={{ color: "#b91c1c", borderColor: "#fecaca" }}
                      onClick={() => setDecisionMode("reject")}
                    >
                      Rechazar solicitud
                    </button>
                  </div>
                </div>
              )}

              {decisionMode && (
                <div style={{ display: "grid", gap: 7 }}>
                  <input
                    className="textInput"
                    value={decisionReason}
                    onChange={(e) => setDecisionReason(e.target.value)}
                    placeholder={
                      decisionMode === "correction"
                        ? "Indica qué documento debe repetir…"
                        : "Indica el motivo de rechazo…"
                    }
                  />
                  <button
                    type="button"
                    className="btnDark"
                    disabled={busy}
                    onClick={() => void handleCorrectionOrReject()}
                  >
                    Confirmar resolución
                  </button>
                </div>
              )}
            </div>
          ) : applications.length === 0 ? (
            <div style={{ fontSize: 13, color: "#64748b" }}>No hay solicitudes en este filtro.</div>
          ) : (
            applications.map((a) => (
              <div
                key={a.id}
                className="reqItem"
                style={{
                  marginBottom: 0,
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center"
                }}
              >
                <div>
                  <b style={{ fontSize: 14 }}>{a.full_name || "Conductor"}</b>
                  <div style={{ fontSize: 12, color: "#475569" }}>
                    Estado: <b>{a.status}</b> · Documentos: {a.document_count}/2
                  </div>
                </div>
                <button
                  type="button"
                  className="ghostBtn"
                  onClick={() => void openApplicationDetail(a.id)}
                >
                  Revisar
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {tab === "monitor" && (
        <div className="card" style={{ display: "grid", gap: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span className="fieldLabel" style={{ marginBottom: 0 }}>
              Monitor de Viajes Activos y Frescura GPS
            </span>
            <button type="button" className="ghostBtn" onClick={() => void loadMonitor()}>
              Actualizar
            </button>
          </div>
          {!monitorData?.rides?.length ? (
            <div style={{ fontSize: 13, color: "#64748b" }}>
              No hay viajes activos en este momento.
            </div>
          ) : (
            monitorData.rides.map((r: any) => (
              <div key={r.id} className="reqItem" style={{ marginBottom: 0, fontSize: 12.5 }}>
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <b>Estado: {r.status}</b>
                  <span>GPS: {r.gps_status}</span>
                </div>
                <div>
                  {r.origin_label} → {r.destination_label}
                </div>
                <div>Tarifa congelada: ${Number(r.quoted_price_mxn).toFixed(2)} MXN</div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === "roster" && (
        <div className="card" style={{ display: "grid", gap: 10 }}>
          <span className="fieldLabel" style={{ marginBottom: 0 }}>
            Padrón y Sanciones Auditables ({roster.length})
          </span>
          {roster.length === 0 ? (
            <div style={{ fontSize: 13, color: "#64748b" }}>Sin conductores registrados.</div>
          ) : (
            roster.map((d) => (
              <div key={d.id} className="reqItem" style={{ marginBottom: 0, display: "grid", gap: 8 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div>
                    <b style={{ fontSize: 14 }}>{d.full_name || "Conductor"}</b>
                    <div style={{ fontSize: 12, color: "#475569" }}>
                      Estado: <b>{d.status}</b> · Sanciones activas: {d.active_sanctions}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 5 }}>
                    <button
                      type="button"
                      className="ghostBtn"
                      onClick={async () => {
                        setSanctionTarget(sanctionTarget === d.id ? null : d.id);
                        const list = await api.listDriverSanctions(d.id).catch(() => ({ sanctions: [] }));
                        setActiveSanctions((prev) => ({ ...prev, [d.id]: list.sanctions }));
                      }}
                    >
                      Gestionar
                    </button>
                  </div>
                </div>

                {sanctionTarget === d.id && (
                  <div style={{ display: "grid", gap: 7, borderTop: "1px solid #cbd5e1", paddingTop: 8 }}>
                    <div style={{ display: "flex", gap: 6 }}>
                      <select
                        className="miniInput"
                        value={sanctionType}
                        onChange={(e) => setSanctionType(e.target.value as "warning" | "suspension")}
                      >
                        <option value="warning">Amonestación</option>
                        <option value="suspension">Suspensión inmediata</option>
                      </select>
                      <input
                        className="miniInput"
                        value={sanctionReason}
                        onChange={(e) => setSanctionReason(e.target.value)}
                        placeholder="Motivo auditable…"
                      />
                      <button
                        type="button"
                        className="ghostBtn"
                        disabled={busy}
                        onClick={() => void handleAddSanction(d.id)}
                      >
                        Aplicar
                      </button>
                    </div>

                    {(activeSanctions[d.id] || [])
                      .filter((s) => !s.lifted_at)
                      .map((s) => (
                        <div
                          key={s.id}
                          style={{
                            background: "#ffffff",
                            padding: 8,
                            borderRadius: 10,
                            border: "1px solid #e2e8f0",
                            fontSize: 12,
                            display: "grid",
                            gap: 6
                          }}
                        >
                          <div>
                            <b>{s.sanction_type}:</b> {s.reason}
                          </div>
                          <div style={{ display: "flex", gap: 6 }}>
                            <input
                              className="miniInput"
                              value={liftNote}
                              onChange={(e) => setLiftNote(e.target.value)}
                              placeholder="Nota de levantamiento…"
                            />
                            <button
                              type="button"
                              className="ghostBtn"
                              disabled={busy}
                              onClick={() => void handleLiftSanction(d.id, s.id)}
                            >
                              Levantar
                            </button>
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {tab === "reports" && (
        <div className="card" style={{ display: "grid", gap: 12 }}>
          <span className="fieldLabel" style={{ marginBottom: 0 }}>
            Reportes Operativos (America/Mexico_City) e Incidentes SOS
          </span>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr auto", gap: 6 }}>
            <input
              type="date"
              className="miniInput"
              value={reportFrom}
              onChange={(e) => setReportFrom(e.target.value)}
            />
            <input
              type="date"
              className="miniInput"
              value={reportTo}
              onChange={(e) => setReportTo(e.target.value)}
            />
            <select
              className="miniInput"
              value={reportGroup}
              onChange={(e) => setReportGroup(e.target.value as "day" | "week" | "month")}
            >
              <option value="day">Día</option>
              <option value="week">Semana</option>
              <option value="month">Mes</option>
            </select>
          </div>

          <div className="navGrid">
            <button
              type="button"
              className="btnDark"
              style={{ height: 40 }}
              onClick={() => void loadReportsAndIncidents()}
            >
              Consultar periodo
            </button>
            <button
              type="button"
              className="ghostBtn"
              disabled={!reportData?.timeline?.length}
              onClick={exportCsv}
            >
              Exportar CSV seguro
            </button>
          </div>

          {reportData?.totals && (
            <div className="reqItem" style={{ marginBottom: 0, fontSize: 12.5, display: "grid", gap: 4 }}>
              <div>
                <b>Solicitados:</b> {reportData.totals.requested} · <b>Completados:</b>{" "}
                {reportData.totals.completed} · <b>Cancelados:</b> {reportData.totals.cancelled} (
                {reportData.totals.cancellation_rate_percent}%)
              </div>
              <div>
                <b>Tarifa bruta de viajes completados:</b> ${reportData.totals.gross_driver_fare_mxn}{" "}
                MXN
              </div>
            </div>
          )}

          <div>
            <span className="fieldLabel">Bandeja de Incidentes y SOS ({incidents.length})</span>
            {incidents.length === 0 ? (
              <div style={{ fontSize: 12.5, color: "#64748b" }}>Sin incidentes reportados.</div>
            ) : (
              incidents.slice(0, 10).map((inc) => (
                <div key={inc.id} className="reqItem" style={{ fontSize: 12.5 }}>
                  <div>
                    <b>[{inc.status}]</b> {inc.category}: {inc.description}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
