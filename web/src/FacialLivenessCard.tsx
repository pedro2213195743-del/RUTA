import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { QuickPhotoCaptureModal, fileToOptimizedJpegDataUrl } from "./StatsAndExampleWidgets";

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
  const galleryRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (mode !== "driver") return;
    (async () => {
      try {
        const j = await api.getFacialVerification();
        if (j?.verified && j?.document) {
          setHasPhoto(true);
          setStatusLabel(String(j.document.verificationStatus || "guardada"));
        }
      } catch {
        // Ignore
      }
    })();
  }, [mode]);

  const submitPhoto = async (dataUrl: string) => {
    if (mode === "preview") {
      setHasPhoto(true);
      setOpenCam(false);
      onToast("✅", "Fotografía lista", "Fotografía de perfil capturada correctamente.");
      return;
    }

    setUploading(true);
    setErrMsg("");
    try {
      await api.saveFacialVerification(dataUrl, 100);
      setHasPhoto(true);
      setStatusLabel("guardada");
      setOpenCam(false);
      onToast("✅", "Fotografía guardada", "Tu fotografía quedó guardada permanentemente en tu perfil.");
    } catch (err: any) {
      setErrMsg(err?.message || "Error de red al guardar la fotografía.");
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
      <QuickPhotoCaptureModal
        open={openCam}
        title="Fotografía de Perfil"
        defaultFront={true}
        aspectMode="square"
        onClose={() => setOpenCam(false)}
        onCaptured={(imageBase64) => void submitPhoto(imageBase64)}
      />

      <input
        ref={galleryRef}
        type="file"
        accept="image/*"
        style={{ display: "none" }}
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) {
            const b64 = await fileToOptimizedJpegDataUrl(f);
            await submitPhoto(b64);
          }
          e.target.value = "";
        }}
      />

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <div>
          <div style={{ fontSize: 11, fontWeight: 900, color: "#047857", textTransform: "uppercase" }}>
            Fotografía de Perfil
          </div>
          <div style={{ fontSize: 14.5, fontWeight: 900, color: "#0f172a" }}>
            {hasPhoto
              ? `Fotografía guardada (${statusLabel || "lista"})`
              : "Toma una foto o súbela desde tu galería"}
          </div>
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          <button
            type="button"
            className="btnPrimary"
            style={{ width: "auto", height: 38, padding: "0 12px", fontSize: 12.5 }}
            disabled={uploading}
            onClick={() => setOpenCam(true)}
          >
            📷 Tomar foto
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
      {errMsg && <div className="statusBanner error">{errMsg}</div>}
    </div>
  );
}
