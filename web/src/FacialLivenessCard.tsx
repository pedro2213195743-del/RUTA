import { useEffect, useRef, useState } from "react";
import { api } from "./api";

const MIN_LIVENESS = 65;

export function LiveSelfieLivenessModal({
  open,
  title = "Selfie en Vivo · Prueba de Vida",
  onClose,
  onVerified
}: {
  open: boolean;
  title?: string;
  onClose: () => void;
  onVerified: (imageBase64: string, livenessScore: number) => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [liveScore, setLiveScore] = useState(0);
  const [testing, setTesting] = useState(false);
  const [ready, setReady] = useState(false);
  const [errMsg, setErrMsg] = useState("");

  const stopCam = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setReady(false);
  };

  useEffect(() => {
    if (!open) {
      stopCam();
      return;
    }
    let active = true;
    setErrMsg("");
    setLiveScore(0);
    setTesting(false);
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error("Cámara frontal no disponible");
        }
        let st: MediaStream;
        try {
          st = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { exact: "user" }, width: { ideal: 640 }, height: { ideal: 640 } },
            audio: false
          });
        } catch {
          st = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: "user" }, width: { ideal: 640 }, height: { ideal: 640 } },
            audio: false
          });
        }
        if (!active) {
          st.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = st;
        if (videoRef.current) {
          videoRef.current.srcObject = st;
          await videoRef.current.play().catch(() => {});
          setReady(true);
        }
      } catch {
        if (active) {
          setErrMsg("Permite el acceso a la cámara frontal. Solo se admite selfie en vivo con prueba de vida (sin galería).");
        }
      }
    })();
    return () => {
      active = false;
      stopCam();
    };
  }, [open]);

  if (!open) return null;

  const runLivenessCheckAndCapture = async () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth || !ready) {
      setErrMsg("Esperando video en vivo de la cámara frontal…");
      return;
    }
    setTesting(true);
    setErrMsg("");

    const sampleW = 96;
    const sampleH = 96;
    const sampleCanvas = document.createElement("canvas");
    sampleCanvas.width = sampleW;
    sampleCanvas.height = sampleH;
    const sCtx = sampleCanvas.getContext("2d");
    if (!sCtx) {
      setTesting(false);
      return;
    }

    let prevGray: Float32Array | null = null;
    let motionAccum = 0;
    let contrastAccum = 0;
    let edgeAccum = 0;
    const frames = 12;

    for (let f = 0; f < frames; f++) {
      sCtx.drawImage(v, 0, 0, sampleW, sampleH);
      const img = sCtx.getImageData(0, 0, sampleW, sampleH).data;
      const gray = new Float32Array(sampleW * sampleH);
      let sum = 0;
      let sumSq = 0;
      let count = 0;
      for (let y = 18; y < 78; y++) {
        for (let x = 22; x < 74; x++) {
          const idx = (y * sampleW + x) * 4;
          const lum = 0.299 * img[idx] + 0.587 * img[idx + 1] + 0.114 * img[idx + 2];
          gray[y * sampleW + x] = lum;
          sum += lum;
          sumSq += lum * lum;
          count++;
        }
      }
      const mean = sum / Math.max(1, count);
      const std = Math.sqrt(Math.max(0, sumSq / Math.max(1, count) - mean * mean));
      if (mean > 25 && mean < 240) {
        contrastAccum += Math.min(1, std / 32);
      }
      let edges = 0;
      let motion = 0;
      for (let y = 20; y < 76; y++) {
        for (let x = 24; x < 72; x++) {
          const p = y * sampleW + x;
          edges += Math.abs(gray[p] - gray[p - 1]) + Math.abs(gray[p] - gray[p - sampleW]);
          if (prevGray) {
            motion += Math.abs(gray[p] - prevGray[p]);
          }
        }
      }
      edgeAccum += Math.min(1, edges / (count * 17));
      if (prevGray) {
        const avgDiff = motion / Math.max(1, count);
        if (avgDiff >= 0.85 && avgDiff <= 40) {
          motionAccum += Math.min(1, avgDiff / 3.6);
        }
      }
      prevGray = gray;
      const partial = Math.min(
        99,
        Math.round(
          (contrastAccum / (f + 1)) * 35 +
            (edgeAccum / (f + 1)) * 27 +
            (f > 0 ? (motionAccum / f) * 38 : 12)
        )
      );
      setLiveScore(partial);
      await new Promise((r) => window.setTimeout(r, 120));
    }

    const finalScore = Math.min(
      99,
      Math.round(
        (contrastAccum / frames) * 35 +
          (edgeAccum / frames) * 27 +
          (motionAccum / (frames - 1)) * 38
      )
    );
    setLiveScore(finalScore);
    setTesting(false);

    if (finalScore < MIN_LIVENESS) {
      setErrMsg(
        "Prueba de vida no superada. Ilumina bien tu rostro, mira a la cámara frontal y parpadea o mueve levemente la cabeza."
      );
      return;
    }

    const outCanvas = document.createElement("canvas");
    const side = Math.min(v.videoWidth, v.videoHeight);
    const sx = (v.videoWidth - side) / 2;
    const sy = (v.videoHeight - side) / 2;
    outCanvas.width = 520;
    outCanvas.height = 520;
    const oCtx = outCanvas.getContext("2d");
    if (!oCtx) return;
    oCtx.drawImage(v, sx, sy, side, side, 0, 0, 520, 520);
    const dataUrl = outCanvas.toDataURL("image/jpeg", 0.86);
    stopCam();
    onVerified(dataUrl, finalScore);
  };

  return (
    <div className="zoomBackdrop" role="dialog" aria-modal="true">
      <div className="camBox" style={{ width: "min(94vw, 380px)" }}>
        <div style={{ fontWeight: 900, fontSize: 15.5, color: "#ffffff" }}>{title}</div>
        <div style={{ fontSize: 12, color: "#cbd5e1", lineHeight: 1.4 }}>
          Centra tu rostro en el óvalo con buena iluminación y parpadea o mueve levemente la cabeza al capturar (solo cámara frontal en vivo).
        </div>
        <div className="camViewport">
          <video ref={videoRef} autoPlay playsInline muted className="camVideo mirror" />
          <div className="camGuideRing" />
        </div>
        <div style={{ display: "grid", gap: 4 }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 800, color: "#e2e8f0" }}>
            <span>Validación de prueba de vida</span>
            <span style={{ color: liveScore >= MIN_LIVENESS ? "#34d399" : "#fbbf24" }}>
              {testing ? "Verificando rostro en vivo…" : liveScore >= MIN_LIVENESS ? "Verificada" : "Lista para iniciar"}
            </span>
          </div>
          <div style={{ height: 8, background: "#1e293b", borderRadius: 999, overflow: "hidden" }}>
            <div
              style={{
                width: `${Math.min(100, liveScore)}%`,
                height: "100%",
                background: liveScore >= MIN_LIVENESS ? "#10b981" : "#f59e0b",
                transition: "width 120ms linear"
              }}
            />
          </div>
        </div>
        {errMsg && <div style={{ fontSize: 12, color: "#fca5a5", fontWeight: 700 }}>{errMsg}</div>}
        <div className="navGrid">
          <button type="button" className="ghostBtn" disabled={testing} onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="btnPrimary"
            style={{ height: 42 }}
            disabled={testing || !ready}
            onClick={() => void runLivenessCheckAndCapture()}
          >
            {testing ? "Verificando prueba de vida…" : "🤳 Iniciar prueba de vida"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function FacialLivenessCard({
  mode,
  onToast
}: {
  mode: "driver" | "preview";
  onToast: (ic: string, t: string, b: string) => void;
}) {
  const [hasPhoto, setHasPhoto] = useState(false);
  const [statusLabel, setStatusLabel] = useState<string>("");
  const [openCam, setOpenCam] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [errMsg, setErrMsg] = useState("");

  useEffect(() => {
    if (mode !== "driver") return;
    (async () => {
      try {
        const j = await api.getFacialVerification();
        if (j?.verified && j?.document) {
          setHasPhoto(true);
          setStatusLabel(String(j.document.verificationStatus || "verificada"));
        }
      } catch {
        // Ignore
      }
    })();
  }, [mode]);

  const submitVerifiedSelfie = async (dataUrl: string, score: number) => {
    if (mode === "preview") {
      setHasPhoto(true);
      setOpenCam(false);
      onToast("✅", "Selfie verificada", "Prueba de vida superada correctamente.");
      return;
    }

    setUploading(true);
    setErrMsg("");
    try {
      await api.saveFacialVerification(dataUrl, score);
      setHasPhoto(true);
      setStatusLabel("verificada");
      setOpenCam(false);
      onToast("✅", "Selfie guardada", "Tu selfie con prueba de vida quedó guardada en tu perfil.");
    } catch (err: any) {
      setErrMsg(err?.message || "No se pudo guardar la selfie.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div
      className="card"
      style={{
        display: "grid",
        gap: 9,
        border: hasPhoto ? "1.5px solid #10b981" : "1.5px solid #cbd5e1"
      }}
    >
      <LiveSelfieLivenessModal
        open={openCam}
        onClose={() => setOpenCam(false)}
        onVerified={(img, score) => void submitVerifiedSelfie(img, score)}
      />

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <div>
          <div style={{ fontSize: 11, fontWeight: 900, color: "#047857", textTransform: "uppercase" }}>
            Selfie con Prueba de Vida
          </div>
          <div style={{ fontSize: 14.5, fontWeight: 900, color: "#0f172a" }}>
            {hasPhoto
              ? `Selfie verificada (${statusLabel || "lista"})`
              : "Únicamente cámara frontal en vivo con prueba de vida"}
          </div>
        </div>
        <button
          type="button"
          className="btnPrimary"
          style={{ width: "auto", height: 38, padding: "0 14px", fontSize: 12.5 }}
          disabled={uploading}
          onClick={() => setOpenCam(true)}
        >
          {hasPhoto ? "🤳 Repetir selfie" : "🤳 Tomar selfie"}
        </button>
      </div>
      {errMsg && <div className="statusBanner error">{errMsg}</div>}
    </div>
  );
}
