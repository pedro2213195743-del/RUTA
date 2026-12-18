import { useEffect, useRef, useState } from "react";
import { api, getActiveSession, type RideHistoryEntry } from "./api";
import { Avatar } from "./CameraBox";

export const MIN_BIOMETRIC_LIVENESS = 0;

type PeriodMetrics = {
  day: number;
  week: number;
  month: number;
  year: number;
  total: number;
};

export function UserStatsBanner({
  role,
  refreshTrigger = 0,
  onRatingLoaded
}: {
  role: "passenger" | "driver";
  refreshTrigger?: number;
  onRatingLoaded?: (rating: { average: number; count: number }) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [myRating, setMyRating] = useState<{ average: number; count: number }>({ average: 0, count: 0 });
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
      const jwt = getActiveSession();
      if (!jwt) return;
      try {
        const d = await api.getMySummaryStats();
        if (cancelled) return;
        if (d?.trips) setTrips(d.trips);
        if (d?.earningsMxn) setEarnings(d.earningsMxn);
        if (d?.rating) {
          const avg = Number(d.rating.average || 0);
          const cnt = Number(d.rating.count || 0);
          const r = { average: Number.isFinite(avg) ? avg : 0, count: Number.isFinite(cnt) ? cnt : 0 };
          setMyRating(r);
          onRatingLoaded?.(r);
        }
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
        gap: 7,
        boxSizing: "border-box",
        width: "100%"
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
          flexWrap: "wrap",
          gap: 8,
          cursor: "pointer",
          textAlign: "left",
          boxSizing: "border-box"
        }}
      >
        <span style={{ fontSize: 11.5, fontWeight: 800, color: "#0f172a" }}>
          {role === "driver"
            ? `📊 Viajes e ingresos · Hoy: ${trips.day} ($${Number(earnings.day || 0).toFixed(0)}) · Total: $${Number(earnings.total || 0).toFixed(0)}`
            : `📊 Mis viajes · Hoy: ${trips.day} · Total: ${trips.total}`}
          <span style={{ display: "inline-flex", alignItems: "center", marginLeft: 6, background: "#fef3c7", color: "#92400e", border: "1px solid #fcd34d", borderRadius: 999, padding: "1px 7px", fontSize: 10.5, fontWeight: 800, whiteSpace: "nowrap" }}>{myRating.count > 0 ? `★ ${myRating.average.toFixed(1)} (${myRating.count})` : "★ Nuevo (sin calificar)"}</span>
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
        <div style={{ display: "grid", gap: 7, boxSizing: "border-box", width: "100%" }}>
          <div style={{ background: "#fffbeb", border: "1px solid #fcd34d", borderRadius: 10, padding: "7px 10px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6, boxSizing: "border-box", width: "100%" }}>
            <span style={{ fontSize: 11.5, fontWeight: 800, color: "#92400e" }}>
              {role === "driver" ? "Tu calificación como conductor" : "Tu calificación como pasajero/cliente"}
            </span>
            <span style={{ fontSize: 12, fontWeight: 900, color: "#78350f" }}>
              {myRating.count > 0 ? `★ ${myRating.average.toFixed(2)} · ${myRating.count} ${myRating.count === 1 ? "evaluación" : "evaluaciones"}` : "★ Nuevo · Aún sin calificaciones"}
            </span>
          </div>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(5, minmax(0, 1fr))",
              gap: 5,
              boxSizing: "border-box"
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
        Toma tu vehículo de frente completo o súbelo desde tu galería verificando que la placa sea legible.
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
        resolve(c.toDataURL("image/jpeg", 0.85));
      };
      img.onerror = () => resolve(src);
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}

export function QuickPhotoCaptureModal({
  open,
  title = "Tomar Fotografía",
  defaultFront = false,
  aspectMode = "card",
  onClose,
  onCaptured
}: {
  open: boolean;
  title?: string;
  defaultFront?: boolean;
  aspectMode?: "square" | "card";
  onClose: () => void;
  onCaptured: (imageBase64: string) => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [useFront, setUseFront] = useState(defaultFront);
  const [ready, setReady] = useState(false);
  const [errMsg, setErrMsg] = useState("");

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };

  useEffect(() => {
    setUseFront(defaultFront);
  }, [defaultFront, open]);

  useEffect(() => {
    if (!open) {
      stopCamera();
      return;
    }
    let mounted = true;
    void (async () => {
      setErrMsg("");
      setReady(false);
      stopCamera();
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error("WebRTC no disponible");
        }
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: useFront ? { ideal: "user" } : { ideal: "environment" },
              width: { ideal: 1280 },
              height: { ideal: 960 }
            },
            audio: false
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        }
        if (!mounted) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
          setReady(true);
        }
      } catch {
        if (window.RutaCamera?.captureLiveOnly) {
          window.__onRutaNativeCamera = (dataUrl, err) => {
            if (dataUrl) {
              stopCamera();
              onCaptured(dataUrl);
            } else if (mounted) {
              setErrMsg(err || "No se pudo abrir la cámara. Puedes reintentar o elegir de galería.");
            }
          };
          window.RutaCamera.captureLiveOnly(useFront);
          return;
        }
        if (mounted) {
          setErrMsg("Permite el acceso a tu cámara o selecciona la imagen desde tu galería.");
        }
      }
    })();
    return () => {
      mounted = false;
      stopCamera();
    };
  }, [open, useFront]);

  if (!open) return null;

  const handleSnap = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) {
      if (window.RutaCamera?.captureLiveOnly) {
        window.__onRutaNativeCamera = (dataUrl, err) => {
          if (dataUrl) {
            stopCamera();
            onCaptured(dataUrl);
          } else {
            setErrMsg(err || "No se pudo capturar la foto.");
          }
        };
        window.RutaCamera.captureLiveOnly(useFront);
      } else {
        setErrMsg("Esperando señal de la cámara…");
      }
      return;
    }

    const snap = document.createElement("canvas");
    if (aspectMode === "square") {
      const side = Math.min(video.videoWidth, video.videoHeight);
      const sx = (video.videoWidth - side) / 2;
      const sy = (video.videoHeight - side) / 2;
      snap.width = 640;
      snap.height = 640;
      const ctx = snap.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(video, sx, sy, side, side, 0, 0, 640, 640);
    } else {
      const scale = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight));
      snap.width = Math.max(1, Math.round(video.videoWidth * scale));
      snap.height = Math.max(1, Math.round(video.videoHeight * scale));
      const ctx = snap.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(video, 0, 0, snap.width, snap.height);
    }
    const jpegDataUrl = snap.toDataURL("image/jpeg", 0.86);
    stopCamera();
    onCaptured(jpegDataUrl);
  };

  return (
    <div className="zoomBackdrop" role="dialog" aria-modal="true">
      <div className="camBox" style={{ width: "100%", maxWidth: 390 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <div style={{ fontWeight: 900, fontSize: 15.5, textAlign: "left" }}>{title}</div>
          <button
            type="button"
            className="ghostBtn"
            style={{ padding: "5px 9px", fontSize: 11.5 }}
            onClick={() => setUseFront((prev) => !prev)}
          >
            🔄 Cambiar cámara
          </button>
        </div>

        <div style={{ fontSize: 12, color: "#cbd5e1", lineHeight: 1.35 }}>
          Toma la fotografía al instante con tu cámara o elígela desde tu galería (sin prueba de vida).
        </div>

        <div className={aspectMode === "card" ? "camViewport cardRatio" : "camViewport"}>
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={useFront ? "camVideo mirror" : "camVideo"}
            onLoadedMetadata={() => setReady(true)}
          />
          <div className={aspectMode === "card" ? "camGuideRect" : "camGuideRing"} />
        </div>

        <input
          ref={galleryInputRef}
          type="file"
          accept="image/*"
          style={{ display: "none" }}
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (f) {
              const b64 = await fileToOptimizedJpegDataUrl(f);
              stopCamera();
              onCaptured(b64);
            }
            e.target.value = "";
          }}
        />

        {errMsg && (
          <div style={{ fontSize: 12, color: "#fca5a5", fontWeight: 700 }}>
            {errMsg}
            {window.RutaCamera?.captureLiveOnly && (
              <button
                type="button"
                className="ghostBtn"
                style={{ marginTop: 6, width: "100%" }}
                onClick={() => window.RutaCamera?.captureLiveOnly?.(useFront)}
              >
                📷 Abrir cámara nativa Android
              </button>
            )}
          </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "0.9fr 1fr 1.25fr", gap: 6 }}>
          <button
            type="button"
            className="ghostBtn"
            onClick={() => {
              stopCamera();
              onClose();
            }}
          >
            Cancelar
          </button>
          <button
            type="button"
            className="ghostBtn"
            onClick={() => galleryInputRef.current?.click()}
          >
            🖼️ Galería
          </button>
          <button
            type="button"
            className="btnPrimary"
            style={{ height: 42 }}
            disabled={!ready && !window.RutaCamera?.captureLiveOnly}
            onClick={handleSnap}
          >
            📷 Capturar
          </button>
        </div>
      </div>
    </div>
  );
}

export function InlineBiometricLivenessModal({
  open,
  title = "Fotografía de Perfil",
  onClose,
  onCaptured
}: {
  open: boolean;
  title?: string;
  onClose: () => void;
  onCaptured: (result: { imageBase64: string; livenessScore: number }) => void;
}) {
  return (
    <QuickPhotoCaptureModal
      open={open}
      title={title}
      defaultFront={true}
      aspectMode="square"
      onClose={onClose}
      onCaptured={(imageBase64) => onCaptured({ imageBase64, livenessScore: 100 })}
    />
  );
}

export function DriverCarPlateDossierCard({
  onToast
}: {
  onToast: (ic: string, t: string, b: string) => void;
}) {
  const galleryRef = useRef<HTMLInputElement | null>(null);
  const [camOpen, setCamOpen] = useState(false);
  const [uploadedStatus, setUploadedStatus] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [errMsg, setErrMsg] = useState("");

  const loadStatus = async () => {
    const jwt = getActiveSession();
    if (!jwt) return;
    try {
      const d = await api.getCarPlatePhoto();
      if (d?.uploaded && d?.document) {
        setUploadedStatus(String(d.document.verificationStatus || "pending"));
      }
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    void loadStatus();
  }, []);

  const uploadBase64CarPhoto = async (b64: string) => {
    setUploading(true);
    setErrMsg("");
    try {
      await api.saveCarPlatePhoto(b64);
      setUploadedStatus("pending");
      onToast("🚘", "Vehículo con placa cargado", "Fotografía frontal guardada permanentemente en tu expediente.");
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
      <QuickPhotoCaptureModal
        open={camOpen}
        title="Fotografía Frontal del Vehículo con Placa"
        defaultFront={false}
        aspectMode="card"
        onClose={() => setCamOpen(false)}
        onCaptured={(imageBase64) => {
          setCamOpen(false);
          void uploadBase64CarPhoto(imageBase64);
        }}
      />

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <div>
          <div style={{ fontSize: 11, fontWeight: 900, color: "#047857", textTransform: "uppercase" }}>
            Fotografía Frontal del Vehículo con Placa
          </div>
          <div style={{ fontSize: 14, fontWeight: 900, color: "#0f172a" }}>
            Frente del auto mostrando la placa legible
          </div>
        </div>

        <input
          ref={galleryRef}
          type="file"
          accept="image/*"
          style={{ display: "none" }}
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (f) {
              const b64 = await fileToOptimizedJpegDataUrl(f);
              await uploadBase64CarPhoto(b64);
            }
            e.target.value = "";
          }}
        />

        <div style={{ display: "flex", gap: 6 }}>
          <button
            type="button"
            className="btnPrimary"
            style={{ width: "auto", height: 38, padding: "0 12px", fontSize: 12.5 }}
            disabled={uploading}
            onClick={() => setCamOpen(true)}
          >
            {uploading ? "Subiendo…" : "📷 Tomar foto"}
          </button>
          <button
            type="button"
            className="ghostBtn"
            style={{ height: 38, padding: "0 12px", fontSize: 12.5 }}
            disabled={uploading}
            onClick={() => galleryRef.current?.click()}
          >
            🖼️ Galería
          </button>
        </div>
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
      const d = await api.blockPassenger({
        rideId: target.rideId,
        reasonCode,
        notes: notes.trim()
      });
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

const SURVEY_PALETTE: Record<
  number,
  { color: string; border: string; bg: string; text: string; label: string }
> = {
  1: {
    color: "#ef4444",
    border: "#dc2626",
    bg: "#fef2f2",
    text: "#b91c1c",
    label: "1 ★ · Muy mala experiencia"
  },
  2: {
    color: "#f97316",
    border: "#ea580c",
    bg: "#fff7ed",
    text: "#c2410c",
    label: "2 ★ · Por debajo de lo esperado"
  },
  3: {
    color: "#eab308",
    border: "#ca8a04",
    bg: "#fefce8",
    text: "#a16207",
    label: "3 ★ · Servicio regular / aceptable"
  },
  4: {
    color: "#10b981",
    border: "#059669",
    bg: "#ecfdf5",
    text: "#047857",
    label: "4 ★ · Muy buen servicio"
  },
  5: {
    color: "#f59e0b",
    border: "#d97706",
    bg: "#fffbeb",
    text: "#b45309",
    label: "5 ★ · ¡Excelente servicio!"
  }
};

export function SatisfactionSurveyModal({
  open,
  rideKey = null,
  targetRole,
  personName,
  personPhotoUrl = null,
  personRatingAverage = null,
  personRatingCount = null,
  fareMxn = null,
  submitting = false,
  onSubmit,
  onClose,
  onBlockPassenger
}: {
  open: boolean;
  rideKey?: string | null;
  targetRole: "driver" | "passenger";
  personName: string;
  personPhotoUrl?: string | null;
  personRatingAverage?: number | null;
  personRatingCount?: number | null;
  fareMxn?: number | null;
  submitting?: boolean;
  onSubmit: (stars: number, comment: string) => void | Promise<void>;
  onClose: () => void;
  onBlockPassenger?: () => void;
}) {
  const [selectedStars, setSelectedStars] = useState(0);
  const [comment, setComment] = useState("");
  const [animWave, setAnimWave] = useState(0);

  useEffect(() => {
    setSelectedStars(0);
    setComment("");
  }, [open, rideKey]);

  if (!open) return null;

  const activePalette = selectedStars >= 1 && selectedStars <= 5 ? SURVEY_PALETTE[selectedStars] : null;
  const avgNum = Number(personRatingAverage || 0);
  const countNum = Number(personRatingCount || 0);
  const roleLabel = targetRole === "driver" ? "Conductor" : "Pasajero";

  const handleStarClick = (star: number) => {
    if (selectedStars === star) {
      setSelectedStars(0);
      return;
    }
    setSelectedStars(star);
    setAnimWave((w) => w + 1);
  };

  return (
    <div
      className="surveyBackdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Encuesta de satisfacción"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="surveyWindow" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className="surveyCloseX"
          aria-label="Cerrar encuesta"
          onClick={onClose}
        >
          ✕
        </button>

        <div style={{ display: "flex", alignItems: "center", gap: 8, paddingRight: 38 }}>
          <h3 style={{ margin: 0, fontSize: 18, fontWeight: 900, color: "#0f172a" }}>
            Encuesta de satisfacción
          </h3>
          <span
            style={{
              fontSize: 11,
              fontWeight: 800,
              color: "#475569",
              background: "#f1f5f9",
              border: "1px solid #e2e8f0",
              borderRadius: 999,
              padding: "2px 8px"
            }}
          >
            Opcional
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 14 }}>
          <Avatar name={personName} photoUrl={personPhotoUrl} size={48} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 15, fontWeight: 800, color: "#0f172a", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {personName}
            </div>
            <div style={{ fontSize: 12.5, color: "#64748b", marginTop: 2 }}>
              {roleLabel} · {avgNum > 0 ? avgNum.toFixed(1) + " ★ (" + countNum + ")" : "Sin calificaciones aún"}
            </div>
          </div>
          {fareMxn != null && Number.isFinite(Number(fareMxn)) && (
            <div
              style={{
                fontSize: 13,
                fontWeight: 900,
                color: "#0f172a",
                background: "#f8fafc",
                border: "1px solid #e2e8f0",
                borderRadius: 10,
                padding: "6px 9px",
                whiteSpace: "nowrap"
              }}
            >
              {"$" + Number(fareMxn).toFixed(2)}
            </div>
          )}
        </div>

        <div className="surveyStarsRow" role="radiogroup" aria-label="Calificación con estrellas">
          {[1, 2, 3, 4, 5].map((star) => {
            const lit = selectedStars > 0 && star <= selectedStars && !!activePalette;
            return (
              <button
                key={lit ? "star-" + star + "-" + animWave : "star-" + star}
                type="button"
                role="radio"
                aria-checked={selectedStars === star}
                aria-label={"Calificar con " + star + " estrellas"}
                className={"surveyStarBtn" + (lit ? " popAnim" : "")}
                style={
                  lit && activePalette
                    ? {
                        color: activePalette.color,
                        borderColor: activePalette.border,
                        background: activePalette.bg,
                        boxShadow: "0 6px 14px " + activePalette.color + "33"
                      }
                    : undefined
                }
                onClick={() => handleStarClick(star)}
              >
                <span
                  className="surveyStarGlyph"
                  style={lit ? { animationDelay: (star - 1) * 32 + "ms" } : undefined}
                >
                  ★
                </span>
              </button>
            );
          })}
        </div>

        <div
          key={activePalette ? "pill-" + selectedStars + "-" + animWave : "pill-none"}
          className="surveyMoodPill"
          style={
            activePalette
              ? {
                  background: activePalette.bg,
                  border: "1px solid " + activePalette.border,
                  color: activePalette.text
                }
              : {
                  background: "#f8fafc",
                  border: "1px solid #e2e8f0",
                  color: "#64748b"
                }
          }
        >
          {activePalette ? activePalette.label : "Toca una estrella si deseas calificar (opcional)"}
        </div>

     <div className="surveyCommentCard" style={activePalette ? { borderColor: activePalette.border + "80" } : undefined}>
         <div className="surveyCommentHeader"><span className="surveyCommentTitle"><span aria-hidden="true">{"\u270D\uFE0F"}</span><span>Nota o comentario</span><span style={{ fontSize: 10, fontWeight: 700, color: "#64748b", background: "#f1f5f9", borderRadius: 999, padding: "2px 7px", textTransform: "none", letterSpacing: 0 }}>Opcional</span></span><span className="surveyCommentCounter">{comment.length} / 500</span></div>
         <div className="surveyQuickChips">{(targetRole === "driver" ? ["Unidad limpia", "Manejo seguro", "Muy puntual", "Trato amable"] : ["Trato respetuoso", "Puntual al abordar", "Ubicación exacta", "Excelente pasajero"]).map((chip) => { const parts = comment.split(",").map((s) => s.trim()).filter(Boolean); const isActive = parts.some((p) => p.toLowerCase() === chip.toLowerCase()); return (<button key={chip} type="button" className={"surveyChipBtn" + (isActive ? " active" : "")} onClick={() => { if (isActive) { setComment(parts.filter((p) => p.toLowerCase() !== chip.toLowerCase()).join(", ")); } else { const next = parts.length > 0 ? parts.join(", ") + ", " + chip : chip; setComment(next.slice(0, 500)); } }}>{chip}</button>); })}</div>
         <textarea className="surveyTextarea" rows={3} maxLength={500} value={comment} onChange={(e) => setComment(e.target.value.slice(0, 500))} placeholder={targetRole === "driver" ? "Cuéntanos brevemente sobre la atención, limpieza o conducción…" : "Cuéntanos brevemente sobre la puntualidad y el trato del pasajero…"} />
       </div>

        <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
          <button
            type="button"
            className="ghostBtn"
            style={{ flex: 1, height: 42 }}
            onClick={onClose}
          >
            Cerrar ventana
          </button>
          {selectedStars >= 1 && selectedStars <= 5 && activePalette && (
            <button
              type="button"
              className="btnPrimary"
              disabled={submitting}
              style={{
                flex: 1,
                height: 42,
                background: activePalette.color,
                borderColor: activePalette.border,
                color: "#ffffff"
              }}
              onClick={() => void onSubmit(selectedStars, comment.trim())}
            >
              {submitting ? "Enviando…" : "Enviar " + selectedStars + " ★"}
            </button>
          )}
        </div>

        {onBlockPassenger && (
          <button
            type="button"
            className="ghostBtn"
            style={{
              width: "100%",
              marginTop: 8,
              height: 38,
              color: "#b91c1c",
              borderColor: "#fecaca",
              background: "#fef2f2",
              fontSize: 12.5,
              fontWeight: 700
            }}
            onClick={onBlockPassenger}
          >
            Reportar / Bloquear pasajero
          </button>
        )}
      </div>
    </div>
  );
}
const RIDE_CARD_THEMES = [
  { bg: "linear-gradient(135deg, #ecfdf5 0%, #d1fae5 100%)", border: "#6ee7b7", accent: "#059669", statusText: "#065f46" }, { bg: "linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%)", border: "#93c5fd", accent: "#2563eb", statusText: "#1e40af" }, { bg: "linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%)", border: "#fcd34d", accent: "#d97706", statusText: "#92400e" }, { bg: "linear-gradient(135deg, #f5f3ff 0%, #ede9fe 100%)", border: "#c4b5fd", accent: "#7c3aed", statusText: "#5b21b6" }, { bg: "linear-gradient(135deg, #f0fdfa 0%, #ccfbf1 100%)", border: "#5eead4", accent: "#0d9488", statusText: "#115e59" } ]; const CANCELLED_RIDE_THEME = { bg: "linear-gradient(135deg, #fff1f2 0%, #ffe4e6 100%)", border: "#fda4af", accent: "#e11d48", statusText: "#9f1239" };
function formatRideDateMx(raw: string | null | undefined): string { if (!raw) return "Fecha no disponible"; const d = new Date(raw); if (Number.isNaN(d.getTime())) return "Fecha no disponible"; return d.toLocaleString("es-MX", { timeZone: "America/Mexico_City", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true }); } function getRideStatusLabel(status: string): string { if (status === "completed") return "Finalizado"; if (status === "cancelled") return "Cancelado"; if (status === "in_progress") return "En curso"; if (status === "accepted") return "Asignado"; return "Solicitado"; } function getRideSortTimestamp(r: RideHistoryEntry): number { const raw = r.completed_at || r.accepted_at || r.created_at; const parsed = raw ? Date.parse(raw) : 0; return Number.isFinite(parsed) ? parsed : 0; }
export interface ColoredRideHistoryListProps { rides: RideHistoryEntry[]; loading: boolean; viewerRole: "passenger" | "driver"; onRateRide: (ride: RideHistoryEntry) => void; onPreviewPhoto?: (src: string, title: string) => void; onBlockPassenger?: (rideId: string, passengerName: string) => void; } export function ColoredRideHistoryList({ rides, loading, viewerRole, onRateRide, onPreviewPhoto, onBlockPassenger }: ColoredRideHistoryListProps) { if (loading) { return <div style={{ padding: 16, textAlign: "center", color: "#64748b", fontSize: 13.5 }}>Cargando historial de viajes...</div>; } const sortedRides = [...rides].sort((a, b) => getRideSortTimestamp(b) - getRideSortTimestamp(a)); if (sortedRides.length === 0) { return <div style={{ padding: 16, textAlign: "center", color: "#64748b", fontSize: 13.5 }}>Aún no hay viajes registrados.</div>; } let colorCursor = 0;
                                                                                                                                                                                                                                                                                                                                                                                                                                                              return (<div style={{ display: "flex", flexDirection: "column", gap: 12, boxSizing: "border-box", width: "100%" }}><div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, fontSize: 12, color: "#475569", padding: "2px 4px" }}><span style={{ fontWeight: 600 }}>Ordenado del más reciente al más antiguo</span><span style={{ fontWeight: 700, color: "#0f172a" }}>{sortedRides.length} {sortedRides.length === 1 ? "viaje" : "viajes"}</span></div>{sortedRides.map((ride) => { const isCancelled = ride.status === "cancelled"; const isCompleted = ride.status === "completed"; const theme = isCancelled ? CANCELLED_RIDE_THEME : RIDE_CARD_THEMES[colorCursor++ % RIDE_CARD_THEMES.length]; const displayDate = formatRideDateMx(ride.completed_at || ride.accepted_at || ride.created_at); const statusLabel = getRideStatusLabel(ride.status); const priceNum = Number(ride.quoted_price_mxn); const priceLabel = Number.isFinite(priceNum) ? `$${priceNum.toFixed(2)} MXN` : `$${ride.quoted_price_mxn} MXN`; const distKm = (Number(ride.route_meters || 0) / 1000).toFixed(1); const counterpartRole = viewerRole === "passenger" ? "Conductor" : "Pasajero"; const hasCounterpart = Boolean(ride.counterpart_name); const counterpartDisplay = ride.counterpart_name || (viewerRole === "passenger" ? "Sin unidad asignada" : "Pasajero"); const ratingAvg = Number(ride.counterpart_rating_average); const ratingCount = Number(ride.counterpart_rating_count || 0); const hasRating = hasCounterpart && Number.isFinite(ratingAvg) && ratingCount > 0;
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         return (<article key={ride.id} style={{ background: theme.bg, border: `1.5px solid ${theme.border}`, borderLeft: `5px solid ${theme.accent}`, borderRadius: 15, padding: 14, display: "flex", flexDirection: "column", gap: 10, boxSizing: "border-box", width: "100%", overflow: "hidden" }}><div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}><div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 8 }}><span style={{ fontSize: 12, fontWeight: 600, color: "#334155" }}>{displayDate}</span><span style={{ fontSize: 11.5, fontWeight: 800, color: theme.statusText, background: "rgba(255,255,255,0.75)", border: `1px solid ${theme.border}`, borderRadius: 999, padding: "2px 9px" }}>{statusLabel}</span></div><span style={{ fontSize: 13.5, fontWeight: 800, color: "#0f172a", background: "#ffffff", border: `1px solid ${theme.border}`, borderRadius: 999, padding: "4px 11px", boxShadow: "0 1px 2px rgba(15,23,42,0.06)" }}>{priceLabel}</span></div><div style={{ background: "rgba(255,255,255,0.72)", borderRadius: 10, padding: "9px 11px", display: "flex", flexDirection: "column", gap: 6, boxSizing: "border-box" }}><div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "#0f172a" }}><span style={{ width: 9, height: 9, borderRadius: "50%", background: "#16a34a", flexShrink: 0 }} /><span style={{ fontWeight: 600 }}>Origen:</span><span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{ride.origin_label}</span></div><div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "#0f172a" }}><span style={{ width: 9, height: 9, borderRadius: "50%", background: "#dc2626", flexShrink: 0 }} /><span style={{ fontWeight: 600 }}>Destino:</span><span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{ride.destination_label}</span></div></div>
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}><div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>{hasCounterpart ? (<button type="button" onClick={() => { if (onPreviewPhoto && ride.counterpart_photo_url) { onPreviewPhoto(ride.counterpart_photo_url, counterpartDisplay); } }} style={{ border: "none", background: "transparent", padding: 0, cursor: onPreviewPhoto && ride.counterpart_photo_url ? "pointer" : "default", borderRadius: "50%", flexShrink: 0 }} aria-label={`Ver foto de ${counterpartDisplay}`}><Avatar name={counterpartDisplay} photoUrl={ride.counterpart_photo_url || null} size={38} /></button>) : (<div style={{ width: 38, height: 38, borderRadius: "50%", background: "rgba(255,255,255,0.8)", border: `1px solid ${theme.border}`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16, flexShrink: 0 }}>--</div>)}<div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}><span style={{ fontSize: 11, fontWeight: 700, color: "#64748b", textTransform: "uppercase", letterSpacing: 0.3 }}>{counterpartRole}</span><span style={{ fontSize: 13.5, fontWeight: 700, color: "#0f172a" }}>{counterpartDisplay}</span><span style={{ fontSize: 12, color: "#475569" }}>{!hasCounterpart && viewerRole === "passenger" ? "Sin unidad asignada" : hasRating ? `★ ${ratingAvg.toFixed(1)} (${ratingCount})` : "Sin calificación aún"}</span></div></div><span style={{ fontSize: 12.5, fontWeight: 700, color: "#334155", background: "rgba(255,255,255,0.75)", borderRadius: 999, padding: "3px 10px" }}>{distKm} km</span></div>
                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           {isCancelled && (<div style={{ fontSize: 12.5, fontWeight: 700, color: CANCELLED_RIDE_THEME.statusText, background: "rgba(255,255,255,0.7)", border: `1px solid ${CANCELLED_RIDE_THEME.border}`, borderRadius: 10, padding: "7px 10px" }}>Viaje cancelado antes de realizarse</div>)}{isCompleted && (<div style={{ display: "flex", flexWrap: "wrap", gap: 8, boxSizing: "border-box" }}><span style={{ fontSize: 12, fontWeight: 700, color: "#0f172a", background: "rgba(255,255,255,0.85)", border: `1px solid ${theme.border}`, borderRadius: 999, padding: "4px 10px" }}>Tu calificación: {ride.my_rating ? `${ride.my_rating.stars} ★` : "Pendiente"}</span><span style={{ fontSize: 12, fontWeight: 700, color: "#0f172a", background: "rgba(255,255,255,0.85)", border: `1px solid ${theme.border}`, borderRadius: 999, padding: "4px 10px" }}>Recibida: {ride.received_rating ? `${ride.received_rating.stars} ★` : "Pendiente"}</span></div>)}{(ride.can_rate || (viewerRole === "driver" && Boolean(onBlockPassenger) && isCompleted)) && (<div style={{ display: "flex", flexWrap: "wrap", gap: 8, boxSizing: "border-box", width: "100%" }}>{ride.can_rate && (<button type="button" onClick={() => onRateRide(ride)} style={{ flex: "1 1 180px", maxWidth: "100%", boxSizing: "border-box", background: theme.accent, color: "#ffffff", border: "none", borderRadius: 10, padding: "9px 12px", fontSize: 12.5, fontWeight: 800, cursor: "pointer" }}>{viewerRole === "passenger" ? "Calificar conductor (opcional)" : "Calificar pasajero (opcional)"}</button>)}{viewerRole === "driver" && onBlockPassenger && isCompleted && (<button type="button" onClick={() => onBlockPassenger(ride.id, ride.counterpart_name || "Pasajero")} style={{ flex: "0 1 auto", maxWidth: "100%", boxSizing: "border-box", background: "#fef2f2", color: "#b91c1c", border: "1px solid #fecaca", borderRadius: 10, padding: "9px 12px", fontSize: 12.5, fontWeight: 700, cursor: "pointer" }}>Bloquear pasajero</button>)}</div>)}</article>); })}</div>); }
