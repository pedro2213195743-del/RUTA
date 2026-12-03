import { useEffect, useRef, useState } from "react";
import { fileToDataUrl, loadLocalDocs, resizeDataUrl } from "./proTypes";

export function Avatar({ userId, src, thumb, name, size = 46, onZoom }: { userId?: string; src?: string; thumb?: string; name: string; size?: number; onZoom?: (u: string, label: string) => void }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src, thumb, userId]);
  const local = userId ? loadLocalDocs(userId).selfie : undefined;
  const active = local || (!failed && src ? src : thumb || "");
  const initials = (name || "R").trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() || "").join("") || "R";

  if (!active) {
    return <div className="avatarCircle" style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }}>{initials}</div>;
  }
  return (
    <img
      src={active}
      alt={name}
      className="avatarCircle"
      style={{ width: size, height: size, cursor: onZoom ? "zoom-in" : "default" }}
      onError={() => setFailed(true)}
      onClick={() => onZoom?.(active, name)}
    />
  );
}

export function PhotoLightbox({ item, onClose }: { item: { src: string; title: string } | null; onClose: () => void }) {
  if (!item) return null;
  return (
    <div className="zoomBackdrop" onClick={onClose}>
      <div style={{ color: "#ffffff", fontWeight: 800, fontSize: 14, textAlign: "center" }}>{item.title}</div>
      <img src={item.src} alt={item.title} className="zoomImg" onClick={(e) => e.stopPropagation()} />
      <button type="button" className="ghostBtn" style={{ background: "#ffffff", color: "#0f172a" }} onClick={onClose}>Cerrar vista</button>
    </div>
  );
}

export function LiveCameraModal({ mode, title, onCapture, onClose }: { mode: "selfie" | "id"; title: string; onCapture: (dataUrl: string) => void; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [camErr, setCamErr] = useState("");
  const [ready, setReady] = useState(false);

  const stopCam = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };

  const startCam = async () => {
    setCamErr(""); setReady(false); stopCam();
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("Cámara WebRTC no disponible");
      let st: MediaStream;
      try {
        st = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: mode === "selfie" ? { ideal: "user" } : { ideal: "environment" }, width: { ideal: mode === "selfie" ? 640 : 1280 }, height: { ideal: mode === "selfie" ? 640 : 720 } },
          audio: false
        });
      } catch {
        st = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }
      streamRef.current = st;
      if (videoRef.current) {
        videoRef.current.srcObject = st;
        await videoRef.current.play().catch(() => {});
        setReady(true);
      }
    } catch {
      if (window.RutaCamera?.captureLiveOnly) {
        window.__onRutaNativeCamera = async (d, err) => {
          if (d) { onCapture(await resizeDataUrl(d, mode === "selfie" ? 360 : 840, mode === "selfie" ? 360 : 540, mode === "selfie", 0.76)); onClose(); }
          else setCamErr(err || "No se pudo abrir la cámara.");
        };
        window.RutaCamera.captureLiveOnly(mode === "selfie");
        return;
      }
      setCamErr("Permite el acceso a la cámara para continuar. Por seguridad no se admiten imágenes de galería para la selfie.");
    }
  };

  useEffect(() => { void startCam(); return () => stopCam(); }, [mode]);

  const snap = () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const c = document.createElement("canvas");
    if (mode === "selfie") {
      const side = Math.min(v.videoWidth, v.videoHeight), sx = (v.videoWidth - side) / 2, sy = (v.videoHeight - side) / 2;
      c.width = 360; c.height = 360;
      const ctx = c.getContext("2d");
      if (ctx) { ctx.translate(360, 0); ctx.scale(-1, 1); ctx.drawImage(v, sx, sy, side, side, 0, 0, 360, 360); }
    } else {
      const ratio = Math.min(1, 840 / v.videoWidth, 540 / v.videoHeight);
      c.width = Math.round(v.videoWidth * ratio); c.height = Math.round(v.videoHeight * ratio);
      c.getContext("2d")?.drawImage(v, 0, 0, c.width, c.height);
    }
    stopCam();
    onCapture(c.toDataURL("image/jpeg", 0.76));
    onClose();
  };

  return (
    <div className="zoomBackdrop">
      <div className="camBox" style={{ width: "100%", maxWidth: 380 }}>
        <div style={{ fontWeight: 900, fontSize: 15 }}>{title}</div>
        <div style={{ fontSize: 12, color: "#cbd5e1" }}>
          {mode === "selfie" ? "Fotografía en vivo obligatoria (sin galería). Centra tu rostro en el círculo." : "Enfoca tu identificación oficial completa y sin reflejos."}
        </div>
        <div className={mode === "selfie" ? "camViewport" : "camViewport cardRatio"}>
          <video ref={videoRef} autoPlay playsInline muted className={mode === "selfie" ? "camVideo mirror" : "camVideo"} onLoadedMetadata={() => setReady(true)} />
          <div className={mode === "selfie" ? "camGuideRing" : "camGuideRect"} />
        </div>
        {camErr && (
          <div style={{ fontSize: 12, color: "#fca5a5", fontWeight: 700 }}>
            {camErr}
            {window.RutaCamera?.captureLiveOnly && (
              <button type="button" className="ghostBtn" style={{ marginTop: 6, width: "100%" }} onClick={() => window.RutaCamera?.captureLiveOnly?.(mode === "selfie")}>📸 Abrir cámara nativa</button>
            )}
          </div>
        )}
        <div className="navGrid">
          <button type="button" className="ghostBtn" onClick={() => { stopCam(); onClose(); }}>Cancelar</button>
          <button type="button" className="btnPrimary" style={{ height: 42 }} disabled={!ready} onClick={snap}>📸 Capturar ahora</button>
        </div>
      </div>
    </div>
  );
}

export function IdDocField({ label, value, onChange, onOpenCam, onZoom }: { label: string; value: string; onChange: (v: string) => void; onOpenCam: () => void; onZoom: (s: string, t: string) => void }) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  return (
    <div className={value ? "docSlot done" : "docSlot"}>
      <div style={{ fontSize: 11.5, fontWeight: 800, color: "#0f172a" }}>{label}</div>
      {value ? (
        <img src={value} alt={label} className="docThumb" onClick={() => onZoom(value, label)} />
      ) : (
        <div style={{ height: 64, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 24, color: "#64748b" }}>🪪</div>
      )}
      <input ref={fileRef} type="file" accept="image/*" style={{ display: "none" }} onChange={async (e) => { const f = e.target.files?.[0]; if (f) onChange(await fileToDataUrl(f)); e.target.value = ""; }} />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5 }}>
        <button type="button" className="ghostBtn" style={{ padding: "6px 4px", fontSize: 11 }} onClick={onOpenCam}>📷 Cámara</button>
        <button type="button" className="ghostBtn" style={{ padding: "6px 4px", fontSize: 11 }} onClick={() => fileRef.current?.click()}>🖼️ Subir</button>
      </div>
    </div>
  );
}
