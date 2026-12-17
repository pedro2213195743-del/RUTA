import { useEffect, useRef, useState } from "react";

export function Avatar({
name,
photoUrl,
size = 44,
onClick,
showCameraBadge = false,
title
}: {
name: string;
photoUrl?: string | null;
size?: number;
onClick?: () => void;
showCameraBadge?: boolean;
title?: string;
}) {
const [imgBroken, setImgBroken] = useState(false);

useEffect(() => {
setImgBroken(false);
}, [photoUrl]);

const initials =
(name || "R")
.trim()
.split(/\s+/)
.slice(0, 2)
.map((w) => w[0]?.toUpperCase() || "")
.join("") || "R";

const hasValidPhoto = Boolean(photoUrl && !imgBroken);

return (
<div
role={onClick ? "button" : undefined}
tabIndex={onClick ? 0 : undefined}
title={title}
onClick={onClick}
onKeyDown={
onClick
? (e) => {
if (e.key === "Enter" || e.key === " ") {
e.preventDefault();
onClick();
}
}
: undefined
}
style={{
position: "relative",
width: size,
height: size,
flexShrink: 0,
cursor: onClick ? "pointer" : undefined,
display: "inline-flex"
}}
>
{hasValidPhoto ? (
<img
src={photoUrl!}
alt={name || "Perfil"}
className="avatarCircle"
onError={() => setImgBroken(true)}
style={{
width: size,
height: size,
borderRadius: "50%",
objectFit: "cover",
display: "block"
}}
/>
) : (
<div
className="avatarCircle"
style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }}
aria-hidden="true"
>
{initials}
</div>
)}
{showCameraBadge && (
<span
aria-hidden="true"
style={{
position: "absolute",
right: -2,
bottom: -2,
width: Math.max(16, Math.round(size * 0.4)),
height: Math.max(16, Math.round(size * 0.4)),
borderRadius: "50%",
background: "#059669",
color: "#ffffff",
border: "1.5px solid #ffffff",
display: "flex",
alignItems: "center",
justifyContent: "center",
fontSize: Math.max(9, Math.round(size * 0.23)),
boxShadow: "0 2px 6px rgba(15, 23, 42, 0.28)"
}}
>
📷
</span>
)}
</div>
);
}

export function PhotoLightbox({
  item,
  onClose
}: {
  item: { src: string; title: string; expiresNote?: string } | null;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!item) return;
    try {
      window.RutaNative?.setPrivacyScreen?.(true);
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
  }, [item]);

  if (!item) return null;
  return (
    <div className="zoomBackdrop" role="dialog" aria-modal="true" onClick={onClose}>
      <div style={{ color: "#ffffff", fontWeight: 800, fontSize: 14, textAlign: "center" }}>
        <div>{item.title}</div>
        {item.expiresNote && (
          <div style={{ fontSize: 11.5, color: "#a7f3d0", marginTop: 3 }}>{item.expiresNote}</div>
        )}
      </div>
      <img
        src={item.src}
        alt={item.title}
        className="zoomImg"
        onClick={(e) => e.stopPropagation()}
      />
      <button
        type="button"
        className="ghostBtn"
        style={{ background: "#ffffff", color: "#0f172a" }}
        onClick={onClose}
      >
        Cerrar vista segura
      </button>
    </div>
  );
}

function dataUrlToJpegFile(dataUrl: string, fileName: string): File {
  const parts = dataUrl.split(",");
  const b64 = parts[1] || "";
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new File([bytes], fileName, { type: "image/jpeg" });
}

export function LiveCameraModal({
  title,
  frontCamera = false,
  fileName,
  onCaptureFile,
  onClose
}: {
  title: string;
  frontCamera?: boolean;
  fileName: string;
  onCaptureFile: (file: File) => void;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const galleryRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [useFront, setUseFront] = useState(frontCamera);
  const [camErr, setCamErr] = useState("");
  const [ready, setReady] = useState(false);

  const stopCam = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };

  const startCam = async (frontFlag: boolean) => {
    setCamErr("");
    setReady(false);
    stopCam();
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Cámara WebRTC no disponible");
      }
      let st: MediaStream;
      try {
        st = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: frontFlag ? { ideal: "user" } : { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 720 }
          },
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
        window.__onRutaNativeCamera = (dataUrl, err) => {
          if (dataUrl) {
            onCaptureFile(dataUrlToJpegFile(dataUrl, fileName));
            onClose();
          } else {
            setCamErr(err || "No se pudo capturar la imagen con la cámara.");
          }
        };
        window.RutaCamera.captureLiveOnly(frontFlag);
        return;
      }
      setCamErr("Permite el acceso a la cámara o elige una foto desde tu galería.");
    }
  };

  useEffect(() => {
    try {
      window.RutaNative?.setPrivacyScreen?.(true);
    } catch {
      // Ignore
    }
    void startCam(useFront);
    return () => {
      stopCam();
      try {
        window.RutaNative?.setPrivacyScreen?.(false);
      } catch {
        // Ignore
      }
    };
  }, [useFront]);

  const snap = () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const c = document.createElement("canvas");
    const ratio = Math.min(1, 1280 / v.videoWidth, 860 / v.videoHeight);
    c.width = Math.max(1, Math.round(v.videoWidth * ratio));
    c.height = Math.max(1, Math.round(v.videoHeight * ratio));
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(v, 0, 0, c.width, c.height);
    c.toBlob(
      (blob) => {
        if (!blob) return;
        stopCam();
        onCaptureFile(new File([blob], fileName, { type: "image/jpeg" }));
        onClose();
      },
      "image/jpeg",
      0.86
    );
  };

  return (
    <div className="zoomBackdrop" role="dialog" aria-modal="true">
      <div className="camBox" style={{ width: "100%", maxWidth: 380 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <div style={{ fontWeight: 900, fontSize: 15, textAlign: "left" }}>{title}</div>
          <button
            type="button"
            className="ghostBtn"
            style={{ padding: "5px 9px", fontSize: 11.5 }}
            onClick={() => setUseFront((p) => !p)}
          >
            🔄 Cambiar lente
          </button>
        </div>
        <div style={{ fontSize: 12, color: "#cbd5e1" }}>
          Enfoca el documento completo, legible y sin reflejos, o súbelo desde tu galería.
        </div>
        <div className="camViewport cardRatio">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={useFront ? "camVideo mirror" : "camVideo"}
            onLoadedMetadata={() => setReady(true)}
          />
          <div className="camGuideRect" />
        </div>
        <input
          ref={galleryRef}
          type="file"
          accept="image/*"
          style={{ display: "none" }}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) {
              stopCam();
              onCaptureFile(f);
              onClose();
            }
            e.target.value = "";
          }}
        />
        {camErr && (
          <div style={{ fontSize: 12, color: "#fca5a5", fontWeight: 700 }}>
            {camErr}
            {window.RutaCamera?.captureLiveOnly && (
              <button
                type="button"
                className="ghostBtn"
                style={{ marginTop: 6, width: "100%" }}
                onClick={() => window.RutaCamera?.captureLiveOnly?.(useFront)}
              >
                📷 Abrir cámara del teléfono
              </button>
            )}
          </div>
        )}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1.2fr", gap: 6 }}>
          <button
            type="button"
            className="ghostBtn"
            onClick={() => {
              stopCam();
              onClose();
            }}
          >
            Cancelar
          </button>
          <button
            type="button"
            className="ghostBtn"
            onClick={() => galleryRef.current?.click()}
          >
            🖼️ Galería
          </button>
          <button
            type="button"
            className="btnPrimary"
            style={{ height: 42 }}
            disabled={!ready}
            onClick={snap}
          >
            📷 Tomar foto
          </button>
        </div>
      </div>
    </div>
  );
}

export function IneUploadSlot({
  label,
  status,
  uploading,
  onSelectFile,
  onOpenCamera
}: {
  label: string;
  status?: "pending" | "approved" | "correction_required" | null;
  uploading: boolean;
  onSelectFile: (file: File) => void;
  onOpenCamera: () => void;
}) {
  const fileRef = useRef<HTMLInputElement | null>(null);

  const statusText =
    status === "approved"
      ? "Aprobado por administración"
      : status === "correction_required"
        ? "Requiere nueva captura legible"
        : status === "pending"
          ? "Cargado en almacenamiento privado (en revisión)"
          : "Pendiente de cargar";

  const statusColor =
    status === "approved"
      ? "#047857"
      : status === "correction_required"
        ? "#b91c1c"
        : status === "pending"
          ? "#0369a1"
          : "#64748b";

  return (
    <div className={status ? "docSlot done" : "docSlot"}>
      <div style={{ fontSize: 12, fontWeight: 800, color: "#0f172a" }}>{label}</div>
      <div style={{ fontSize: 11.5, fontWeight: 700, color: statusColor, minHeight: 32 }}>
        {uploading ? "Subiendo documento cifrado…" : statusText}
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        style={{ display: "none" }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onSelectFile(f);
          e.target.value = "";
        }}
      />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
        <button
          type="button"
          className="ghostBtn"
          style={{ padding: "7px 4px", fontSize: 11.5, background: "#0f172a", color: "#ffffff", borderColor: "#0f172a" }}
          disabled={uploading}
          onClick={onOpenCamera}
        >
          📷 Tomar foto
        </button>
        <button
          type="button"
          className="ghostBtn"
          style={{ padding: "7px 4px", fontSize: 11.5 }}
          disabled={uploading}
          onClick={() => fileRef.current?.click()}
        >
          🖼️ Galería
        </button>
      </div>
    </div>
  );
}
