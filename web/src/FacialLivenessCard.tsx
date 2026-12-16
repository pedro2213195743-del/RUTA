import { useEffect, useRef, useState } from "react";
import { getAccessToken, getActiveApiBase } from "./api";

const MIN_LIVENESS = 65;

export function FacialLivenessCard({
  mode,
  onToast
}: {
  mode: "driver" | "preview";
  onToast: (ic: string, t: string, b: string) => void;
}) {
  const [verifiedScore, setVerifiedScore] = useState<number | null>(null);
  const [statusLabel, setStatusLabel] = useState<string>("");
  const [openCam, setOpenCam] = useState(false);
  const [liveScore, setLiveScore] = useState<number>(0);
  const [testing, setTesting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [errMsg, setErrMsg] = useState("");
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    if (mode !== "driver") return;
    (async () => {
      try {
        const r = await fetch(`${getActiveApiBase()}/driver/facial-verification`, {
          headers: { Authorization: `Bearer ${getAccessToken()}` }
        });
        const j = await r.json().catch(() => ({}));
        if (r.ok && j?.verified && j?.document) {
          setVerifiedScore(Number(j.document.livenessScore || 0));
          setStatusLabel(String(j.document.verificationStatus || "pending"));
        }
      } catch {}
    })();
  }, [mode]);

  const stopCam = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };

  useEffect(() => {
    if (!openCam) { stopCam(); return; }
    let active = true;
    (async () => {
      setErrMsg(""); setLiveScore(0);
      try {
        const st = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "user" }, width: { ideal: 640 }, height: { ideal: 640 } },
          audio: false
        });
        if (!active) { st.getTracks().forEach((t) => t.stop()); return; }
        streamRef.current = st;
        if (videoRef.current) { videoRef.current.srcObject = st; await videoRef.current.play().catch(() => {}); }
      } catch {
        setErrMsg("Permite el acceso a la cámara frontal en vivo. No se permiten fotos de galería.");
      }
    })();
    return () => { active = false; stopCam(); };
  }, [openCam]);

  const runLivenessAndCapture = async () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) { setErrMsg("Esperando señal de video en vivo de la cámara frontal…"); return; }
    setTesting(true); setErrMsg("");
    const sampleW = 96, sampleH = 96;
    const sampleCanvas = document.createElement("canvas");
    sampleCanvas.width = sampleW; sampleCanvas.height = sampleH;
    const sCtx = sampleCanvas.getContext("2d");
    if (!sCtx) { setTesting(false); return; }

    let prevGray: Float32Array | null = null, motionAccum = 0, contrastAccum = 0, edgeAccum = 0;
    const frames = 12;
    for (let f = 0; f < frames; f++) {
      sCtx.drawImage(v, 0, 0, sampleW, sampleH);
      const img = sCtx.getImageData(0, 0, sampleW, sampleH).data;
      const gray = new Float32Array(sampleW * sampleH);
      let sum = 0, sumSq = 0, count = 0;
      for (let y = 18; y < 78; y++) {
        for (let x = 22; x < 74; x++) {
          const idx = (y * sampleW + x) * 4;
          const lum = 0.299 * img[idx] + 0.587 * img[idx + 1] + 0.114 * img[idx + 2];
          gray[y * sampleW + x] = lum; sum += lum; sumSq += lum * lum; count++;
        }
      }
      const mean = sum / Math.max(1, count);
      const std = Math.sqrt(Math.max(0, sumSq / Math.max(1, count) - mean * mean));
      if (mean > 28 && mean < 238) contrastAccum += Math.min(1, std / 34);
      let edges = 0, motion = 0;
      for (let y = 20; y < 76; y++) {
        for (let x = 24; x < 72; x++) {
          const p = y * sampleW + x;
          edges += Math.abs(gray[p] - gray[p - 1]) + Math.abs(gray[p] - gray[p - sampleW]);
          if (prevGray) motion += Math.abs(gray[p] - prevGray[p]);
        }
      }
      edgeAccum += Math.min(1, edges / (count * 18));
      if (prevGray) {
        const avgDiff = motion / Math.max(1, count);
        if (avgDiff >= 1.1 && avgDiff <= 38) motionAccum += Math.min(1, avgDiff / 4.2);
      }
      prevGray = gray;
      setLiveScore(Math.min(99, Math.round((contrastAccum / (f + 1)) * 34 + (edgeAccum / (f + 1)) * 26 + (f > 0 ? (motionAccum / f) * 40 : 10))));
      await new Promise((r) => window.setTimeout(r, 125));
    }

    const finalScore = Math.min(99, Math.round((contrastAccum / frames) * 34 + (edgeAccum / frames) * 26 + (motionAccum / (frames - 1)) * 40));
    setLiveScore(finalScore); setTesting(false);
    if (finalScore < MIN_LIVENESS) {
      setErrMsg(`Prueba de vida insuficiente (${finalScore}%). Se requiere mínimo ${MIN_LIVENESS}%: ilumina tu rostro y parpadea o gira levemente la cabeza.`);
      return;
    }

    const outCanvas = document.createElement("canvas");
    const side = Math.min(v.videoWidth, v.videoHeight), sx = (v.videoWidth - side) / 2, sy = (v.videoHeight - side) / 2;
    outCanvas.width = 480; outCanvas.height = 480;
    const oCtx = outCanvas.getContext("2d");
    if (!oCtx) return;
    oCtx.drawImage(v, sx, sy, side, side, 0, 0, 480, 480);
    const dataUrl = outCanvas.toDataURL("image/jpeg", 0.84);

    if (mode === "preview") {
      setVerifiedScore(finalScore); stopCam(); setOpenCam(false);
      onToast("✅", "Prueba de vida superada", `Rostro en vivo verificado al ${finalScore}% (mín. ${MIN_LIVENESS}%).`);
      return;
    }

    setUploading(true);
    try {
      const resp = await fetch(`${getActiveApiBase()}/driver/facial-verification`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${getAccessToken()}` },
        body: JSON.stringify({ imageBase64: dataUrl, livenessScore: finalScore })
      });
      const j = await resp.json().catch(() => ({}));
      if (!resp.ok) { setErrMsg(j?.error || "No se pudo registrar la verificación facial."); return; }
      setVerifiedScore(finalScore); setStatusLabel("pending"); stopCam(); setOpenCam(false);
      onToast("✅", "Verificación facial guardada", `Prueba de vida registrada con ${finalScore}% (≥ ${MIN_LIVENESS}%).`);
    } catch {
      setErrMsg("Error de red al enviar la verificación facial.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="card" style={{ display: "grid", gap: 9, border: verifiedScore && verifiedScore >= MIN_LIVENESS ? "1.5px solid #10b981" : "1.5px solid #cbd5e1" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <div>
          <div style={{ fontSize: 11, fontWeight: 900, color: "#047857", textTransform: "uppercase" }}>
            Biometría Facial en Vivo · Mínimo {MIN_LIVENESS}%
          </div>
          <div style={{ fontSize: 14.5, fontWeight: 900, color: "#0f172a" }}>
            {verifiedScore && verifiedScore >= MIN_LIVENESS
              ? `Prueba de vida aprobada: ${verifiedScore}% (${statusLabel || "verificada"})`
              : "Fotografía de verificación facial pendiente"}
          </div>
        </div>
        <button type="button" className="btnPrimary" style={{ width: "auto", height: 38, padding: "0 13px", fontSize: 12.5 }} onClick={() => setOpenCam(true)}>
          {verifiedScore ? "Repetir selfie" : "Verificar rostro"}
        </button>
      </div>
      {openCam && (
        <div className="zoomBackdrop" role="dialog" aria-modal="true">
          <div className="camBox" style={{ width: "100%", maxWidth: 380 }}>
            <div style={{ fontWeight: 900, fontSize: 15.5 }}>Verificación Facial · Prueba de Vida ≥ {MIN_LIVENESS}%</div>
            <div style={{ fontSize: 12, color: "#cbd5e1", lineHeight: 1.4 }}>
              Centra tu rostro en el óvalo con buena luz y parpadea o mueve levemente la cabeza durante 1.5 segundos (sin fotos de galería).
            </div>
            <div className="camViewport">
              <video ref={videoRef} autoPlay playsInline muted className="camVideo mirror" />
              <div className="camGuideRing" />
            </div>
            <div style={{ display: "grid", gap: 4 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 800 }}>
                <span>Prueba de vida en tiempo real</span>
                <span style={{ color: liveScore >= MIN_LIVENESS ? "#34d399" : "#fbbf24" }}>{liveScore}% / mín. {MIN_LIVENESS}%</span>
              </div>
              <div style={{ height: 8, background: "#1e293b", borderRadius: 999, overflow: "hidden" }}>
                <div style={{ width: `${Math.min(100, liveScore)}%`, height: "100%", background: liveScore >= MIN_LIVENESS ? "#10b981" : "#f59e0b", transition: "width 120ms linear" }} />
              </div>
            </div>
            {errMsg && <div style={{ fontSize: 12, color: "#fca5a5", fontWeight: 700 }}>{errMsg}</div>}
            <div className="navGrid">
              <button type="button" className="ghostBtn" disabled={testing || uploading} onClick={() => setOpenCam(false)}>Cancelar</button>
              <button type="button" className="btnPrimary" style={{ height: 42 }} disabled={testing || uploading} onClick={() => void runLivenessAndCapture()}>
                {testing ? `Analizando vida (${liveScore}%)…` : uploading ? "Guardando…" : `Capturar (≥ ${MIN_LIVENESS}%)`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
