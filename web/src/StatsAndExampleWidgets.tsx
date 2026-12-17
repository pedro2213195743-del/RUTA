import { useEffect, useRef, useState } from "react";
import { getAccessToken, getActiveApiBase } from "./api";

export const MIN_BIOMETRIC_LIVENESS = 65;

type PeriodMetrics = {
  day: number;
  week: number;
  month: number;
  year: number;
  total: number;
};

export function UserStatsBanner({
  role,
  refreshTrigger = 0
}: {
  role: "passenger" | "driver";
  refreshTrigger?: number;
}) {
  const [expanded, setExpanded] = useState(false);
  const [trips, setTrips] = useState<PeriodMetrics>({
    day: 0,
    week: 0,
    month: 0,
    year: 0,
    total: 0
  });
  const [earnings, setEarnings] = useState<PeriodMetrics>({
    day: 0,
    week: 0,
    month: 0,
    year: 0,
    total: 0
  });

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const jwt = getAccessToken();
      if (!jwt) return;
      try {
        const r = await fetch(`${getActiveApiBase()}/stats/my-summary`, {
          headers: { Authorization: `Bearer ${jwt}` }
        });
        if (!r.ok) return;
        const d = await r.json();
        if (cancelled) return;
        if (d?.trips) setTrips(d.trips);
        if (d?.earningsMxn) setEarnings(d.earningsMxn);
      } catch {
        // Ignore transient network errors
      }
    };
    void load();
    const iv = window.setInterval(() => void load(), 12000);
    return () => {
      cancelled = true;
      window.clearInterval(iv);
    };
  }, [role, refreshTrigger]);

  const periods: Array<{ key: keyof PeriodMetrics; label: string }> = [
    { key: "day", label: "Día" },
    { key: "week", label: "Semana" },
    { key: "month", label: "Mes" },
    { key: "year", label: "Año" },
    { key: "total", label: "Totales" }
  ];

  return (
    <div
      style={{
        background: "#f8fafc",
        border: "1px solid #cbd5e1",
        borderRadius: 11,
        padding: expanded ? "8px 10px" : "6px 10px",
        display: "grid",
        gap: 7
      }}
    >
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        style={{
          width: "100%",
          border: "none",
          background: "transparent",
          padding: 0,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 8,
          cursor: "pointer",
          textAlign: "left"
        }}
      >
        <span style={{ fontSize: 11.5, fontWeight: 800, color: "#0f172a" }}>
          {role === "driver"
            ? `📊 Viajes e ingresos · Hoy: ${trips.day} (${Number(earnings.day || 0).toFixed(0)}) · Total: ${Number(earnings.total || 0).toFixed(0)}`
            : `📊 Mis viajes · Hoy: ${trips.day} · Total: ${trips.total}`}
        </span>
        <span
          style={{
            fontSize: 11,
            fontWeight: 800,
            color: "#047857",
            whiteSpace: "nowrap",
            flexShrink: 0
          }}
        >
          {expanded ? "Minimizar ▴" : "Ver ▾"}
        </span>
      </button>

      {expanded && (
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(5, minmax(0, 1fr))",
          gap: 5
        }}
      >
        {periods.map(({ key, label }) => (
          <div
            key={key}
            style={{
              background: key === "total" ? "#0f172a" : "#ffffff",
              color: key === "total" ? "#ffffff" : "#0f172a",
              border: `1px solid ${key === "total" ? "#0f172a" : "#e2e8f0"}`,
              borderRadius: 10,
              padding: "6px 4px",
              textAlign: "center",
              display: "grid",
              gap: 2
            }}
          >
            <div
              style={{
                fontSize: 10,
                fontWeight: 800,
                color: key === "total" ? "#a7f3d0" : "#64748b",
                textTransform: "uppercase"
              }}
            >
              {label}
            </div>
            <div style={{ fontSize: 14.5, fontWeight: 900 }}>{trips[key]}</div>
            <div
              style={{
                fontSize: 9.5,
                fontWeight: 700,
                color: key === "total" ? "#cbd5e1" : "#64748b"
              }}
            >
              viajes
            </div>
            {role === "driver" && (
              <div
                style={{
                  fontSize: 10.5,
                  fontWeight: 900,
                  color: key === "total" ? "#34d399" : "#047857",
                  borderTop: `1px solid ${key === "total" ? "#334155" : "#f1f5f9"}`,
                  paddingTop: 3,
                  marginTop: 1
                }}
              >
                ${Number(earnings[key] || 0).toFixed(0)}
              </div>
            )}
          </div>
        ))}
      </div>
      )}
    </div>
  );
}

export function CarPlateExampleIllustration() {
  return (
    <div
      style={{
        background: "linear-gradient(180deg, #dbeafe 0%, #eff6ff 48%, #334155 48%, #1e293b 100%)",
        borderRadius: 13,
        border: "1.5px solid #94a3b8",
        padding: "10px 12px 8px",
        position: "relative",
        overflow: "hidden"
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 4
        }}
      >
        <span
          style={{
            background: "#0f172a",
            color: "#ffffff",
            fontSize: 10,
            fontWeight: 900,
            padding: "2px 8px",
            borderRadius: 999
          }}
        >
          📸 IMAGEN DE EJEMPLO
        </span>
        <span
          style={{
            background: "#ecfdf5",
            color: "#047857",
            border: "1px solid #10b981",
            fontSize: 10,
            fontWeight: 900,
            padding: "2px 8px",
            borderRadius: 999
          }}
        >
          ✅ FRENTE + PLACA LEGIBLE
        </span>
      </div>

      <svg
        viewBox="0 0 320 132"
        style={{ width: "100%", height: 112, display: "block" }}
        role="img"
        aria-label="Ejemplo de fotografía frontal del vehículo mostrando claramente la placa delantera"
      >
        <path d="M16 16 H34 M16 16 V34" stroke="#10b981" strokeWidth="3" fill="none" strokeLinecap="round" />
        <path d="M304 16 H286 M304 16 V34" stroke="#10b981" strokeWidth="3" fill="none" strokeLinecap="round" />
        <path d="M16 118 H34 M16 118 V100" stroke="#10b981" strokeWidth="3" fill="none" strokeLinecap="round" />
        <path d="M304 118 H286 M304 118 V100" stroke="#10b981" strokeWidth="3" fill="none" strokeLinecap="round" />
        <ellipse cx="160" cy="116" rx="98" ry="9" fill="rgba(15,23,42,0.55)" />
        <rect x="64" y="88" width="24" height="28" rx="6" fill="#0f172a" />
        <rect x="232" y="88" width="24" height="28" rx="6" fill="#0f172a" />
        <rect x="52" y="48" width="16" height="10" rx="5" fill="#cbd5e1" stroke="#475569" strokeWidth="1.5" />
        <rect x="252" y="48" width="16" height="10" rx="5" fill="#cbd5e1" stroke="#475569" strokeWidth="1.5" />
        <path d="M92 22 C96 15 224 15 228 22 L244 54 L76 54 Z" fill="#e2e8f0" stroke="#475569" strokeWidth="2" />
        <path d="M84 52 L98 25 H222 L236 52 Z" fill="#1e293b" />
        <rect x="148" y="29" width="24" height="5" rx="2" fill="#64748b" />
        <path
          d="M66 54 H254 C261 54 264 62 264 72 V95 C264 101 259 104 252 104 H68 C61 104 56 101 56 95 V72 C56 62 59 54 66 54 Z"
          fill="#f8fafc"
          stroke="#475569"
          strokeWidth="2"
        />
        <path d="M64 65 H98 L93 78 H64 Z" fill="#fef08a" stroke="#475569" strokeWidth="1.5" />
        <path d="M256 65 H222 L227 78 H256 Z" fill="#fef08a" stroke="#475569" strokeWidth="1.5" />
        <rect x="106" y="66" width="108" height="14" rx="5" fill="#1e293b" />
        <circle cx="160" cy="73" r="4.5" fill="#94a3b8" />
        <rect x="116" y="83" width="88" height="24" rx="4" fill="#ffffff" stroke="#10b981" strokeWidth="3" />
        <rect x="118" y="85" width="84" height="4" fill="#059669" />
        <text
          x="160"
          y="102"
          textAnchor="middle"
          fill="#0f172a"
          fontSize="12.5"
          fontWeight="900"
          fontFamily="monospace"
        >
          ABC-12-34
        </text>
      </svg>

      <div style={{ fontSize: 11, color: "#e2e8f0", textAlign: "center", fontWeight: 700, marginTop: 2 }}>
        Toma tu vehículo de frente completo asegurándote de que los números y letras de la placa se lean con claridad.
      </div>
    </div>
  );
}

export function InlineBiometricLivenessModal({
  open,
  title = "Verificación Biométrica Facial",
  onClose,
  onCaptured
}: {
  open: boolean;
  title?: string;
  onClose: () => void;
  onCaptured: (result: { imageBase64: string; livenessScore: number }) => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [liveScore, setLiveScore] = useState(0);
  const [analyzing, setAnalyzing] = useState(false);
  const [errMsg, setErrMsg] = useState("");

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };

  useEffect(() => {
    if (!open) {
      stopCamera();
      return;
    }
    let mounted = true;
    void (async () => {
      setErrMsg("");
      setLiveScore(0);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "user" }, width: { ideal: 640 }, height: { ideal: 640 } },
          audio: false
        });
        if (!mounted) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      } catch {
        setErrMsg("Permite el acceso a la cámara frontal en vivo. No se permiten fotos de galería.");
      }
    })();
    return () => {
      mounted = false;
      stopCamera();
    };
  }, [open]);

  if (!open) return null;

  const runLivenessCapture = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) {
      setErrMsg("Esperando imagen en vivo de la cámara frontal…");
      return;
    }
    setAnalyzing(true);
    setErrMsg("");

    const w = 96;
    const h = 96;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      setAnalyzing(false);
      return;
    }

    let prevLuma: Float32Array | null = null;
    let motionAccum = 0;
    let contrastAccum = 0;
    let centerFacePresence = 0;
    const totalFrames = 12;

    for (let f = 0; f < totalFrames; f++) {
      ctx.drawImage(video, 0, 0, w, h);
      const img = ctx.getImageData(0, 0, w, h).data;
      const luma = new Float32Array(w * h);
      let sum = 0;
      let sumSq = 0;
      let count = 0;

      for (let y = 18; y < 78; y++) {
        for (let x = 22; x < 74; x++) {
          const i = (y * w + x) * 4;
          const v = 0.299 * img[i] + 0.587 * img[i + 1] + 0.114 * img[i + 2];
          luma[y * w + x] = v;
          sum += v;
          sumSq += v * v;
          count++;
        }
      }

      const mean = sum / Math.max(1, count);
      const std = Math.sqrt(Math.max(0, sumSq / Math.max(1, count) - mean * mean));
      if (mean > 28 && mean < 238) {
        contrastAccum += Math.min(1, std / 32);
      }

      let edgeEnergy = 0;
      let frameDiff = 0;
      for (let y = 20; y < 76; y++) {
        for (let x = 24; x < 72; x++) {
          const idx = y * w + x;
          edgeEnergy += Math.abs(luma[idx] - luma[idx - 1]) + Math.abs(luma[idx] - luma[idx - w]);
          if (prevLuma) frameDiff += Math.abs(luma[idx] - prevLuma[idx]);
        }
      }
      centerFacePresence += Math.min(1, edgeEnergy / (count * 17));
      if (prevLuma) {
        const avgDiff = frameDiff / Math.max(1, count);
        if (avgDiff >= 0.9 && avgDiff <= 38) {
          motionAccum += Math.min(1, avgDiff / 3.9);
        }
      }
      prevLuma = luma;

      const partial = Math.min(
        99,
        Math.round(
          (contrastAccum / (f + 1)) * 35 +
            (centerFacePresence / (f + 1)) * 27 +
            (f > 0 ? (motionAccum / f) * 38 : 12)
        )
      );
      setLiveScore(partial);
      await new Promise((r) => window.setTimeout(r, 120));
    }

    const finalScore = Math.min(
      99,
      Math.round(
        (contrastAccum / totalFrames) * 35 +
          (centerFacePresence / totalFrames) * 27 +
          (motionAccum / (totalFrames - 1)) * 38
      )
    );
    setLiveScore(finalScore);
    setAnalyzing(false);

    if (finalScore < MIN_BIOMETRIC_LIVENESS) {
      setErrMsg(
        `Prueba de vida insuficiente (${finalScore}%). Mínimo requerido: ${MIN_BIOMETRIC_LIVENESS}%. Ilumina bien tu rostro y parpadea o mueve levemente la cabeza.`
      );
      return;
    }

    const snap = document.createElement("canvas");
    const side = Math.min(video.videoWidth, video.videoHeight);
    const sx = (video.videoWidth - side) / 2;
    const sy = (video.videoHeight - side) / 2;
    snap.width = 480;
    snap.height = 480;
    const sctx = snap.getContext("2d");
    if (!sctx) return;
    sctx.drawImage(video, sx, sy, side, side, 0, 0, 480, 480);
    const jpegDataUrl = snap.toDataURL("image/jpeg", 0.84);

    stopCamera();
    onCaptured({ imageBase64: jpegDataUrl, livenessScore: finalScore });
  };

  return (
    <div className="zoomBackdrop" role="dialog" aria-modal="true">
      <div className="camBox" style={{ width: "100%", maxWidth: 380 }}>
        <div style={{ fontWeight: 900, fontSize: 15.5 }}>
          {title} · Prueba de Vida ≥ {MIN_BIOMETRIC_LIVENESS}%
        </div>
        <div style={{ fontSize: 12, color: "#cbd5e1", lineHeight: 1.4 }}>
          Coloca tu rostro dentro del óvalo con buena iluminación y parpadea o gira levemente la cabeza durante 1.5 s.
        </div>

        <div className="camViewport">
          <video ref={videoRef} autoPlay playsInline muted className="camVideo mirror" />
          <div className="camGuideRing" />
        </div>

        <div style={{ display: "grid", gap: 4 }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 800 }}>
            <span>Exactitud de prueba de vida</span>
            <span style={{ color: liveScore >= MIN_BIOMETRIC_LIVENESS ? "#34d399" : "#fbbf24" }}>
              {liveScore}% / mín. {MIN_BIOMETRIC_LIVENESS}%
            </span>
          </div>
          <div style={{ height: 8, background: "#1e293b", borderRadius: 999, overflow: "hidden" }}>
            <div
              style={{
                width: `${Math.min(100, liveScore)}%`,
                height: "100%",
                background: liveScore >= MIN_BIOMETRIC_LIVENESS ? "#10b981" : "#f59e0b",
                transition: "width 120ms linear"
              }}
            />
          </div>
        </div>

        {errMsg && <div style={{ fontSize: 12, color: "#fca5a5", fontWeight: 700 }}>{errMsg}</div>}

        <div className="navGrid">
          <button type="button" className="ghostBtn" disabled={analyzing} onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="btnPrimary"
            style={{ height: 42 }}
            disabled={analyzing}
            onClick={() => void runLivenessCapture()}
          >
            {analyzing ? `Verificando vida (${liveScore}%)…` : `Capturar rostro (≥ ${MIN_BIOMETRIC_LIVENESS}%)`}
          </button>
        </div>
      </div>
    </div>
  );
}

export async function fileToOptimizedJpegDataUrl(file: File, maxDim = 1280): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("No se pudo leer la fotografía."));
    reader.onload = () => {
      const src = String(reader.result || "");
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(img.width * scale));
        c.height = Math.max(1, Math.round(img.height * scale));
        const ctx = c.getContext("2d");
        if (!ctx) {
          resolve(src);
          return;
        }
        ctx.drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL("image/jpeg", 0.84));
      };
      img.onerror = () => resolve(src);
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}

export function DriverCarPlateDossierCard({
  onToast
}: {
  onToast: (ic: string, t: string, b: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [uploadedStatus, setUploadedStatus] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [errMsg, setErrMsg] = useState("");

  const loadStatus = async () => {
    const jwt = getAccessToken();
    if (!jwt) return;
    try {
      const r = await fetch(`${getActiveApiBase()}/driver/car-plate-photo`, {
        headers: { Authorization: `Bearer ${jwt}` }
      });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d?.uploaded && d?.document) {
        setUploadedStatus(String(d.document.verificationStatus || "pending"));
      }
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    void loadStatus();
  }, []);

  const handleSelectCarPhoto = async (file: File) => {
    setUploading(true);
    setErrMsg("");
    try {
      const b64 = await fileToOptimizedJpegDataUrl(file);
      const r = await fetch(`${getActiveApiBase()}/driver/car-plate-photo`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${getAccessToken()}`
        },
        body: JSON.stringify({ imageBase64: b64 })
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        throw new Error(d?.error || "No se pudo subir la fotografía del vehículo.");
      }
      setUploadedStatus("pending");
      onToast("🚘", "Vehículo con placa cargado", "Fotografía frontal guardada en tu expediente.");
    } catch (err: any) {
      setErrMsg(err?.message || "No se pudo cargar la foto del vehículo.");
    } finally {
      setUploading(false);
    }
  };
  if (uploadedStatus) {
    return null;
  }

  return (
    <div
      className="card"
      style={{
        display: "grid",
        gap: 10,
        border: uploadedStatus ? "1.5px solid #10b981" : "1.5px solid #cbd5e1"
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <div>
          <div style={{ fontSize: 11, fontWeight: 900, color: "#047857", textTransform: "uppercase" }}>
            Fotografía Frontal del Vehículo con Placa
          </div>
          <div style={{ fontSize: 14, fontWeight: 900, color: "#0f172a" }}>
            {uploadedStatus
              ? `Cargada en expediente (${uploadedStatus})`
              : "Pendiente: frente del auto mostrando la placa"}
          </div>
        </div>

        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          capture="environment"
          style={{ display: "none" }}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleSelectCarPhoto(f);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          className="btnPrimary"
          style={{ width: "auto", height: 38, padding: "0 13px", fontSize: 12.5 }}
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
        >
          {uploading ? "Subiendo…" : uploadedStatus ? "Actualizar foto" : "Tomar foto"}
        </button>
      </div>

      <CarPlateExampleIllustration />

      {errMsg && <div className="statusBanner error">{errMsg}</div>}
    </div>
  );
}

export function BlockPassengerModal({
  target,
  onClose,
  onBlocked
}: {
  target: { rideId: string; passengerName: string } | null;
  onClose: () => void;
  onBlocked: (msg: string) => void;
}) {
  const [reasonCode, setReasonCode] = useState<"non_payment" | "inappropriate_behavior">("non_payment");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [errMsg, setErrMsg] = useState("");

  if (!target) return null;

  const handleConfirmBlock = async () => {
    setBusy(true);
    setErrMsg("");
    try {
      const r = await fetch(`${getActiveApiBase()}/driver/block-passenger`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${getAccessToken()}`
        },
        body: JSON.stringify({
          rideId: target.rideId,
          reasonCode,
          notes: notes.trim()
        })
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        throw new Error(d?.error || "No fue posible bloquear al pasajero.");
      }
      setNotes("");
      onBlocked(d?.message || "Pasajero bloqueado correctamente.");
    } catch (err: any) {
      setErrMsg(err?.message || "No fue posible bloquear al pasajero.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="zoomBackdrop" role="dialog" aria-modal="true">
      <div className="card" style={{ width: "100%", maxWidth: 380, display: "grid", gap: 11 }}>
        <div>
          <span className="fieldLabel" style={{ color: "#b91c1c" }}>
            Bloqueo de Seguridad y Cobro
          </span>
          <h3 style={{ fontSize: 17, fontWeight: 900 }}>
            🚫 Bloquear pasajero: {target.passengerName}
          </h3>
          <p style={{ fontSize: 12, color: "#475569", marginTop: 3 }}>
            El pasajero quedará bloqueado en PostgreSQL y no podrá solicitar nuevos viajes.
          </p>
        </div>

        <div style={{ display: "grid", gap: 7 }}>
          <label className="fieldLabel" style={{ marginBottom: 0 }}>
            Motivo del bloqueo
          </label>
          <button
            type="button"
            className="ghostBtn"
            style={{
              textAlign: "left",
              padding: "10px 12px",
              background: reasonCode === "non_payment" ? "#fef2f2" : "#f8fafc",
              borderColor: reasonCode === "non_payment" ? "#ef4444" : "#cbd5e1",
              color: "#0f172a"
            }}
            onClick={() => setReasonCode("non_payment")}
          >
            💸 <b>Falta de pago</b> (No pagó el viaje)
          </button>
          <button
            type="button"
            className="ghostBtn"
            style={{
              textAlign: "left",
              padding: "10px 12px",
              background: reasonCode === "inappropriate_behavior" ? "#fef2f2" : "#f8fafc",
              borderColor: reasonCode === "inappropriate_behavior" ? "#ef4444" : "#cbd5e1",
              color: "#0f172a"
            }}
            onClick={() => setReasonCode("inappropriate_behavior")}
          >
            ⚠️ <b>Comportamiento inapropiado</b>
          </button>
        </div>

        <div>
          <label className="fieldLabel">Detalle opcional para administración</label>
          <input
            className="textInput"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Describe brevemente lo ocurrido…"
          />
        </div>

        {errMsg && <div className="statusBanner error">{errMsg}</div>}

        <div className="navGrid">
          <button type="button" className="ghostBtn" disabled={busy} onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="btnPrimary"
            style={{ height: 42, background: "#dc2626" }}
            disabled={busy}
            onClick={() => void handleConfirmBlock()}
          >
            {busy ? "Bloqueando…" : "Confirmar bloqueo"}
          </button>
        </div>
      </div>
    </div>
  );
}
