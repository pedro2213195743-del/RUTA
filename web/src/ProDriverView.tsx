import { useEffect, useRef, useState } from "react";
import { api, getAccessToken } from "./api";
import type { AuthenticatedUser, DocumentItem, DriverStatus, RideHistoryEntry } from "./api";
import { Avatar, IneUploadSlot, LiveCameraModal } from "./CameraBox";
import { BlockPassengerModal, DriverCarPlateDossierCard, UserStatsBanner } from "./StatsAndExampleWidgets";
import { MunicipalitySelector } from "./MunicipalitySelector";
import { INITIAL_OPERATING_HUB } from "./municipalitiesCatalog";
import type { CoverageMunicipality } from "./municipalitiesCatalog";
import { buildGoogleMapsNavigationUrl, buildWazeNavigationUrl } from "./utils";

type NavApp = "waze" | "gmaps";

interface Props {
  user: AuthenticatedUser;
  driverGps: { lat: number; lng: number } | null;
  onActivePolylineChange: (encoded: string) => void;
  onPeerLocationChange: (pt: { lat: number; lng: number } | null) => void;
  onToast: (icon: string, title: string, body: string) => void;
  onPreviewPhoto?: (src: string, title: string) => void;
}

export function ProDriverView({
  user,
  driverGps,
  onActivePolylineChange,
  onPeerLocationChange,
  onToast,
  onPreviewPhoto
}: Props) {
  const [applicationId, setApplicationId] = useState<string>(user.driverApplication?.id || "");
  const [driverStatus, setDriverStatus] = useState<DriverStatus>(
    user.driverApplication?.status || "documentation_incomplete"
  );
  const [rejectionReason, setRejectionReason] = useState<string | null>(
    user.driverApplication?.rejectionReason || null
  );
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [loadingDossier, setLoadingDossier] = useState(true);
  const [uploadingSide, setUploadingSide] = useState<"front" | "back" | null>(null);
  const [cameraSide, setCameraSide] = useState<"front" | "back" | null>(null);

  const [online, setOnline] = useState(true);
  const [togglingOnline, setTogglingOnline] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [historyRides, setHistoryRides] = useState<RideHistoryEntry[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [operatingMunicipalityCode, setOperatingMunicipalityCode] = useState<string>(
    INITIAL_OPERATING_HUB.inegiCode
  );
  const [navPref, setNavPrefState] = useState<NavApp>(() => {
    try {
      if (typeof document !== "undefined" && document.cookie.includes("chofi_gps_nav=gmaps")) {
        return "gmaps";
      }
    } catch {
      // Ignore
    }
    return "waze";
  });
  const setNavPref = (next: NavApp) => {
    setNavPrefState(next);
    try {
      if (typeof document !== "undefined") {
        document.cookie = `chofi_gps_nav=${next}; Path=/; Max-Age=315360000; SameSite=Lax`;
      }
    } catch {
      // Ignore
    }
  };
  const [availableRides, setAvailableRides] = useState<any[]>([]);
  const [activeRide, setActiveRide] = useState<any | null>(null);
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const [messages, setMessages] = useState<
    Array<{ id: string; sender_id: string; is_mine: boolean; body: string; created_at: string }>
  >([]);
  const [chatDraft, setChatDraft] = useState("");
  const [sendingChat, setSendingChat] = useState(false);

  const [completedRideForRating, setCompletedRideForRating] = useState<any | null>(null);
  const [stars, setStars] = useState(5);
  const [ratingComment, setRatingComment] = useState("");
  const [submittingRating, setSubmittingRating] = useState(false);

  const [blockTarget, setBlockTarget] = useState<{ rideId: string; passengerName: string } | null>(null);
  const [statsTick, setStatsTick] = useState(0);
  const [errMsg, setErrMsg] = useState("");
  const pollBusyRef = useRef(false);
  const seenAvailIdsRef = useRef<Set<string>>(new Set());
  const chatBusyRef = useRef(false);
  const [startPinInput, setStartPinInput] = useState("");
  const [driverOwnRating, setDriverOwnRating] = useState<{ average: number; count: number }>({ average: 0, count: 0 });
  const dismissedRatingIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    setStartPinInput("");
  }, [activeRide?.id]);

  const refreshDossier = async () => {
    setLoadingDossier(true);
    setErrMsg("");
    try {
      const mine = await api.myDriverApplication().catch(async (err) => {
        if (err?.status === 404) {
          const created = await api.createDriverApplication();
          return {
            id: created.applicationId,
            status: created.status,
            is_online: false,
            operating_municipality_code: INITIAL_OPERATING_HUB.inegiCode,
            rejection_reason: null,
            documents: []
          };
        }
        throw err;
      });
      setApplicationId(mine.id);
      setDriverStatus(mine.status);
      setOnline(Boolean(mine.is_online ?? mine.status === "authorized"));
      if (mine.operating_municipality_code) {
        setOperatingMunicipalityCode(mine.operating_municipality_code);
      }
      setRejectionReason(mine.rejection_reason ?? null);
      setDocuments(mine.documents || []);
    } catch (err: any) {
      setErrMsg(err?.message || "No se pudo consultar tu expediente de conductor.");
    } finally {
      setLoadingDossier(false);
    }
  };

  useEffect(() => {
    void refreshDossier();
  }, [user.id]);

  const handleUploadIne = async (side: "front" | "back", file: File) => {
    if (!applicationId) return;
    setUploadingSide(side);
    setErrMsg("");
    try {
      await api.uploadDocument(applicationId, side, file);
      onToast(
        "🪪",
        side === "front" ? "INE Frente cargada" : "INE Reverso cargada",
        "Guardada en almacenamiento privado para revisión administrativa."
      );
      await refreshDossier();
    } catch (err: any) {
      setErrMsg(err?.message || "No fue posible cargar la fotografía de tu INE.");
    } finally {
      setUploadingSide(null);
    }
  };

  useEffect(() => {
    if (driverStatus !== "authorized") return;

    let cancelled = false;
    const syncRides = async () => {
      if (pollBusyRef.current) return;
      pollBusyRef.current = true;
      try {
        const mine = await api.myActiveDriverRide();
        if (cancelled) return;
        const rawRide = mine.ride || null;
        const activeItem = rawRide && rawRide.status === "completed" ? null : rawRide;
        if (rawRide && rawRide.status === "completed") {
          setActiveRide(null);
          onActivePolylineChange("");
          onPeerLocationChange(null);
          if (rawRide.id && !dismissedRatingIdsRef.current.has(rawRide.id)) {
            setCompletedRideForRating((prev: any) => (prev?.id === rawRide.id ? prev : rawRide));
          }
        } else {
          setActiveRide(activeItem);
          if (activeItem?.route_polyline) {
            onActivePolylineChange(activeItem.route_polyline);
          } else if (!activeItem) {
            onActivePolylineChange("");
          }
        }

        if (activeItem && ["accepted", "in_progress"].includes(activeItem.status)) {
          const peerLoc = await api.getRideLocation(activeItem.id).catch(() => null);
          if (!cancelled && peerLoc?.location) {
            onPeerLocationChange({
              lat: peerLoc.location.latitude,
              lng: peerLoc.location.longitude
            });
          } else if (!cancelled) {
            onPeerLocationChange(null);
          }
        } else if (!cancelled) {
          onPeerLocationChange(null);
        }

        if (!activeItem && online) {
          const avail = await api.availableRides();
          if (!cancelled) {
            if (typeof avail.isOnline === "boolean") setOnline(avail.isOnline);
            const incoming = avail.rides || [];
            for (const item of incoming) {
              if (item?.id && !seenAvailIdsRef.current.has(item.id)) {
                seenAvailIdsRef.current.add(item.id);
                onToast(
                  "🔔",
                  "Nueva solicitud de viaje",
                  `${item.passenger_name || "Pasajero"} · $${Math.round(Number(item.quoted_price_mxn || 0))} MXN`
                );
              }
            }
            setAvailableRides(incoming);
          }
        } else if (!online) {
          setAvailableRides([]);
        }
      } catch (err: any) {
        if (err?.status === 403) {
          void refreshDossier();
        }
      } finally {
        pollBusyRef.current = false;
      }
    };

    const onPushWake = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      if (detail?.event === "ride_cancelled") {
        onToast("⚠️", "Viaje cancelado", "El pasajero canceló el servicio antes del abordaje.");
      }
      void syncRides();
    };
    window.addEventListener("ruta:push", onPushWake);
    void syncRides();
    const timer = window.setInterval(() => void syncRides(), 2000);
    return () => {
      cancelled = true;
      window.removeEventListener("ruta:push", onPushWake);
      window.clearInterval(timer);
    };
  }, [driverStatus, online]);

  useEffect(() => {
    if (!activeRide?.id || !["accepted", "in_progress"].includes(activeRide.status)) {
      try {
        window.RutaNative?.stopTracking?.();
      } catch {
        // Ignore
      }
      return;
    }

    const token = getAccessToken();
    try {
      window.RutaNative?.startTracking?.(activeRide.id, token);
    } catch {
      // Ignore outside Android WebView
    }

    const pushWebGps = () => {
      navigator.geolocation?.getCurrentPosition(
        (pos) => {
          void api
            .updateRideLocation(activeRide.id, pos.coords.latitude, pos.coords.longitude)
            .catch(() => {});
        },
        () => undefined,
        { enableHighAccuracy: true, timeout: 5000, maximumAge: 3000 }
      );
    };

    pushWebGps();
    const timer = window.setInterval(pushWebGps, 5000);
    return () => {
      window.clearInterval(timer);
    };
  }, [activeRide?.id, activeRide?.status]);

  useEffect(() => {
    if (!activeRide?.id || !["accepted", "in_progress"].includes(activeRide.status)) {
      setMessages([]);
      return;
    }

    let cancelled = false;
    const syncChat = async () => {
      if (chatBusyRef.current) return;
      chatBusyRef.current = true;
      try {
        const res = await api.getRideMessages(activeRide.id);
        if (!cancelled) setMessages(res.messages);
      } catch {
        // Ignore
      } finally {
        chatBusyRef.current = false;
      }
    };

    const onChatWake = () => void syncChat();
    window.addEventListener("ruta:push", onChatWake);
    void syncChat();
    const timer = window.setInterval(() => void syncChat(), 3000);
    return () => {
      cancelled = true;
      window.removeEventListener("ruta:push", onChatWake);
      window.clearInterval(timer);
    };
  }, [activeRide?.id, activeRide?.status]);

  const handleAcceptRide = async (rideId: string) => {
    setAcceptingId(rideId);
    setErrMsg("");
    try {
      await api.acceptRide(rideId);
      const mine = await api.myActiveDriverRide();
      setActiveRide(mine.ride || null);
      setAvailableRides((prev) => prev.filter((r) => r.id !== rideId));
      onToast("✅", "Viaje asignado", "La tarifa quedó congelada en PostgreSQL.");
    } catch (err: any) {
      if (err?.status === 409) {
        onToast("⚡", "Viaje ya tomado", err.message || "Otro conductor aceptó primero.");
        const avail = await api.availableRides().catch(() => ({ rides: [] }));
        setAvailableRides(avail.rides);
      } else {
        setErrMsg(err?.message || "No fue posible aceptar el viaje.");
      }
    } finally {
      setAcceptingId(null);
    }
  };

  const handleMarkArrived = async () => {
    if (!activeRide?.id) return;
    setActionBusy(true);
    setErrMsg("");
    try {
      await api.markDriverArrived(activeRide.id);
      const mine = await api.myActiveDriverRide();
      setActiveRide(mine.ride || null);
      onToast("📍", "Llegada notificada", "El pasajero recibió aviso de tu llegada.");
    } catch (err: any) {
      setErrMsg(err?.message || "No se pudo registrar tu llegada.");
    } finally {
      setActionBusy(false);
    }
  };

  const handleStartRide = async () => {
    if (!activeRide?.id) return;
    const cleanPin = startPinInput.replace(/\D/g, "").slice(0, 4);
    if (cleanPin.length !== 4) {
      const msg = "Ingresa el código PIN de 4 dígitos que te proporcionó el pasajero.";
      setErrMsg(msg);
      onToast("🔐", "PIN requerido", msg);
      return;
    }
    setActionBusy(true);
    setErrMsg("");
    try {
      await api.startRide(activeRide.id, cleanPin);
      setStartPinInput("");
      const mine = await api.myActiveDriverRide();
      setActiveRide(mine.ride || null);
      onToast("🛣️", "Viaje iniciado", "Dirígete al destino acordado.");
    } catch (err: any) {
      const msg = err?.message || "PIN incorrecto o no se pudo iniciar el viaje.";
      setErrMsg(msg);
      onToast("⚠️", "No se pudo iniciar", msg);
    } finally {
      setActionBusy(false);
    }
  };

  const handleDriverCancelBeforeStart = async () => {
    if (!activeRide?.id || activeRide.status !== "accepted") return;
    setActionBusy(true);
    setErrMsg("");
    try {
      await api.driverCancelRide(activeRide.id);
      setActiveRide(null);
      onActivePolylineChange("");
      onPeerLocationChange(null);
      onToast("⚠️", "Asignación cancelada", "Se notificó inmediatamente al pasajero.");
    } catch (err: any) {
      setErrMsg(err?.message || "No se pudo cancelar la asignación.");
    } finally {
      setActionBusy(false);
    }
  };

  const handleCompleteRide = async () => {
    if (!activeRide?.id) return;
    setActionBusy(true);
    setErrMsg("");
    try {
      const finishedSnapshot = { ...activeRide };
      await api.completeRide(activeRide.id);
      try {
        window.RutaNative?.stopTracking?.();
      } catch {
        // Ignore
      }
      setActiveRide(null);
      onActivePolylineChange("");
      setCompletedRideForRating(finishedSnapshot);
      setStatsTick((n) => n + 1);
      onToast(
        "🏁",
        "Servicio finalizado",
        `Importe a cobrar: $${Number(finishedSnapshot.quoted_price_mxn).toFixed(2)} MXN`
      );
    } catch (err: any) {
      setErrMsg(err?.message || "No se pudo finalizar el viaje.");
    } finally {
      setActionBusy(false);
    }
  };

  const handleSendChat = async () => {
    if (!activeRide?.id || !chatDraft.trim() || sendingChat) return;
    setSendingChat(true);
    try {
      await api.sendRideMessage(activeRide.id, chatDraft.trim());
      setChatDraft("");
      const res = await api.getRideMessages(activeRide.id);
      setMessages(res.messages);
    } catch (err: any) {
      setErrMsg(err?.message || "No se pudo enviar el mensaje.");
    } finally {
      setSendingChat(false);
    }
  };

  const refreshHistory = async () => {
    setLoadingHistory(true);
    try {
      const res = await api.getRideHistory();
      setHistoryRides(res.rides || []);
    } catch {
      // Ignore
    } finally {
      setLoadingHistory(false);
    }
  };

  const handleToggleOnline = async () => {
    if (togglingOnline) return;
    const nextState = !online;
    setTogglingOnline(true);
    setErrMsg("");
    try {
      const res = await api.setDriverAvailability(nextState);
      setOnline(res.isOnline);
      if (!res.isOnline) {
        setAvailableRides([]);
        onToast("⏸️", "Recepción pausada", "No recibirás nuevas solicitudes hasta reactivarla.");
      } else {
        const avail = await api.availableRides().catch(() => ({ rides: [] }));
        setAvailableRides(avail.rides || []);
        onToast("🟢", "Disponible en línea", "Recibiendo solicitudes y notificaciones en tiempo real.");
      }
    } catch (err: any) {
      setErrMsg(err?.message || "No se pudo actualizar tu disponibilidad en el servidor.");
    } finally {
      setTogglingOnline(false);
    }
  };

  const handleSubmitPassengerRating = async () => {
    if (!completedRideForRating?.id) return;
    setSubmittingRating(true);
    try {
      await api.submitRideRating(completedRideForRating.id, stars, ratingComment.trim());
      dismissedRatingIdsRef.current.add(completedRideForRating.id);
      setCompletedRideForRating(null);
      setStatsTick((prev) => prev + 1);
      setRatingComment("");
      if (showHistory) void refreshHistory();
      onToast("⭐", "Evaluación guardada", "Listo para recibir nuevos viajes.");
    } catch (err: any) {
      setErrMsg(err?.message || "No se pudo guardar la calificación.");
    } finally {
      setSubmittingRating(false);
    }
  };

  if (loadingDossier) {
    return (
      <div className="card" style={{ textAlign: "center", fontSize: 13.5, fontWeight: 700 }}>
        Verificando expediente de conductor en servidor…
      </div>
    );
  }

  if (driverStatus !== "authorized") {
    const frontDoc = documents.find((d) => d.type === "ine_front");
    const backDoc = documents.find((d) => d.type === "ine_back");
    const canUpload = !["rejected", "suspended"].includes(driverStatus);

    return (
      <div className="card" style={{ display: "grid", gap: 12 }}>
        {cameraSide && (
          <LiveCameraModal
            title={
              cameraSide === "front"
                ? "Capturar INE Oficial · Frente"
                : "Capturar INE Oficial · Reverso"
            }
            fileName={`ine_${cameraSide}_${Date.now()}.jpg`}
            onCaptureFile={(file) => void handleUploadIne(cameraSide, file)}
            onClose={() => setCameraSide(null)}
          />
        )}

        <div>
          <span className="fieldLabel">Expediente de Conductor</span>
          <h3 style={{ fontSize: 18, fontWeight: 900 }}>
            {driverStatus === "documentation_incomplete"
              ? "Carga tu INE oficial por ambos lados"
              : driverStatus === "correction_required"
                ? "Se solicitó corrección en tus documentos"
                : driverStatus === "rejected"
                  ? "Solicitud no autorizada"
                  : driverStatus === "suspended"
                    ? "Cuenta de conductor suspendida"
                    : "Expediente en revisión administrativa"}
          </h3>
          <p style={{ fontSize: 12.5, color: "#475569", marginTop: 4, lineHeight: 1.45 }}>
            Estado actual: <b>{driverStatus}</b>. Solo los conductores autorizados dentro del cupo máximo de 30 pueden ver y aceptar viajes.
          </p>
        </div>

        {rejectionReason && (
          <div className="statusBanner warn">
            <b>Observación de administración:</b> {rejectionReason}
          </div>
        )}

        {canUpload && (
          <div className="docGrid">
            <IneUploadSlot
              label="INE · Frente"
              status={frontDoc?.verificationStatus ?? null}
              uploading={uploadingSide === "front"}
              onSelectFile={(file) => void handleUploadIne("front", file)}
              onOpenCamera={() => setCameraSide("front")}
            />
            <IneUploadSlot
              label="INE · Reverso"
              status={backDoc?.verificationStatus ?? null}
              uploading={uploadingSide === "back"}
              onSelectFile={(file) => void handleUploadIne("back", file)}
              onOpenCamera={() => setCameraSide("back")}
            />
          </div>
        )}

        {canUpload && <DriverCarPlateDossierCard onToast={onToast} />}

        {errMsg && <div className="statusBanner error">{errMsg}</div>}

        <button type="button" className="btnDark" onClick={() => void refreshDossier()}>
          Actualizar estado de mi expediente
        </button>
      </div>
    );
  }

  const isNative = Boolean(window.RutaNative);

  return (
    <div className="card" style={{ display: "grid", gap: 12 }}>
      <div className="driverHero" style={{ marginBottom: 0, flexWrap: "wrap", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Avatar
            name={user.fullName}
            photoUrl={user.photoDataUrl}
            size={46}
            onClick={
              user.photoDataUrl
                ? () => onPreviewPhoto?.(user.photoDataUrl!, `Conductor · ${user.fullName}`)
                : undefined
            }
          />
          <div>
            <div style={{ fontSize: 11, fontWeight: 800, color: "#a7f3d0", textTransform: "uppercase" }}>
              Conductor Autorizado Chofí
            </div>
            <div style={{ fontSize: 17, fontWeight: 900, marginTop: 2 }}>{user.fullName}</div>
            <div style={{ display: "inline-flex", alignItems: "center", gap: 4, marginTop: 4, background: "rgba(255,255,255,0.14)", border: "1px solid rgba(251,191,36,0.5)", borderRadius: 999, padding: "2px 8px", fontSize: 11, fontWeight: 800, color: "#fef3c7" }}>
              {driverOwnRating.count > 0 ? `★ ${driverOwnRating.average.toFixed(1)} · ${driverOwnRating.count} evaluación(es)` : "★ Nuevo · Sin calificaciones aún"}
            </div>
          </div>
        </div>
        <button
          type="button"
          disabled={togglingOnline}
          onClick={() => void handleToggleOnline()}
          style={{
            padding: "9px 13px",
            borderRadius: 11,
            border: "none",
            fontWeight: 800,
            fontSize: 12.5,
            cursor: "pointer",
            background: online ? "#ef4444" : "#10b981",
            color: "#ffffff"
          }}
        >
          {online ? "Pausar recepción" : "Ponerme disponible"}
        </button>
      </div>

      <BlockPassengerModal
        target={blockTarget}
        onClose={() => setBlockTarget(null)}
        onBlocked={(msg) => {
          setBlockTarget(null);
          onToast("🚫", "Pasajero bloqueado", msg);
        }}
      />

      <UserStatsBanner role="driver" refreshTrigger={statsTick} onRatingLoaded={setDriverOwnRating} />

      <MunicipalitySelector
        label="Municipio base de operación (Puebla 217 · Tlaxcala 60)"
        value={operatingMunicipalityCode}
        onChange={(m: CoverageMunicipality) => {
          setOperatingMunicipalityCode(m.inegiCode);
          void api
            .updateDriverMunicipality(m.inegiCode)
            .then(() =>
              onToast(
                "🗺️",
                "Municipio base actualizado",
                `${m.name}, ${m.stateName} (Clave INEGI ${m.inegiCode})`
              )
            )
            .catch(() => {});
        }}
      />

      <div
        style={{
          background: "#f8fafc",
          border: "1.5px solid #cbd5e1",
          borderRadius: 12,
          padding: "9px 11px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8
        }}
      >
        <span style={{ fontSize: 12, fontWeight: 800, color: "#0f172a" }}>
          🧭 GPS navegador:
        </span>
        <div style={{ display: "flex", gap: 6 }}>
          <button
            type="button"
            className="ghostBtn"
            style={
              navPref === "waze"
                ? { background: "#4f46e5", color: "#ffffff", borderColor: "#4f46e5" }
                : undefined
            }
            onClick={() => setNavPref("waze")}
          >
            🟣 Waze
          </button>
          <button
            type="button"
            className="ghostBtn"
            style={
              navPref === "gmaps"
                ? { background: "#2563eb", color: "#ffffff", borderColor: "#2563eb" }
                : undefined
            }
            onClick={() => setNavPref("gmaps")}
          >
            🔵 Google Maps
          </button>
        </div>
      </div>

      {completedRideForRating ? (
        <div className="reqItem" style={{ marginBottom: 0, display: "grid", gap: 9 }}>
          <span className="fieldLabel" style={{ marginBottom: 0 }}>Califica al pasajero del viaje finalizado</span>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Avatar name={completedRideForRating.passenger_name || completedRideForRating.counterpart_name || "Cliente"} photoUrl={completedRideForRating.passenger_photo_url || completedRideForRating.counterpart_photo_url} size={42} />
            <div>
              <div style={{ fontWeight: 900, fontSize: 14, color: "#0f172a" }}>{completedRideForRating.passenger_name || completedRideForRating.counterpart_name || "Cliente"}</div>
              <div style={{ fontSize: 11.5, color: "#92400e", fontWeight: 800 }}>
                {Number(completedRideForRating.passenger_rating_count ?? completedRideForRating.counterpart_rating_count ?? 0) > 0
                  ? `★ ${Number(completedRideForRating.passenger_rating_average ?? completedRideForRating.counterpart_rating_average ?? 0).toFixed(1)} · ${completedRideForRating.passenger_rating_count ?? completedRideForRating.counterpart_rating_count} evaluación(es)`
                  : "★ Cliente nuevo · Sin calificaciones previas"}
              </div>
            </div>
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                className="ghostBtn"
                style={{
                  flex: 1,
                  background: stars >= n ? "#0f172a" : "#ffffff",
                  color: stars >= n ? "#fbbf24" : "#64748b"
                }}
                onClick={() => setStars(n)}
              >
                {n} ★
              </button>
            ))}
          </div>
          <input
            className="textInput"
            value={ratingComment}
            onChange={(e) => setRatingComment(e.target.value)}
            placeholder="Comentario opcional…"
          />
          <div className="navGrid">
            <button
              type="button"
              className="ghostBtn"
              onClick={() => {
                if (completedRideForRating?.id) dismissedRatingIdsRef.current.add(completedRideForRating.id);
                setCompletedRideForRating(null);
              }}
            >
              Más tarde
            </button>
            <button
              type="button"
              className="btnPrimary"
              style={{ height: 42 }}
              disabled={submittingRating}
              onClick={() => void handleSubmitPassengerRating()}
            >
              Enviar calificación
            </button>
          </div>
          <button
            type="button"
            className="ghostBtn"
            style={{ color: "#b91c1c", borderColor: "#fecaca", background: "#fef2f2" }}
            onClick={() =>
              setBlockTarget({
                rideId: completedRideForRating.id,
                passengerName: completedRideForRating.passenger_name || "Pasajero"
              })
            }
          >
            🚫 Bloquear pasajero (No pagó / Comportamiento inapropiado)
          </button>
        </div>
      ) : activeRide ? (
        <div className="reqItem" style={{ marginBottom: 0, display: "grid", gap: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span className="fieldLabel" style={{ marginBottom: 0, color: "#059669" }}>
              {activeRide.status === "accepted"
                ? activeRide.driver_arrived_at
                  ? "Esperando abordaje del pasajero"
                  : "En camino por el pasajero"
                : "Viaje en curso"}
            </span>
            <strong style={{ fontSize: 17, color: "#0f172a" }}>
              ${Number(activeRide.quoted_price_mxn).toFixed(2)} MXN
            </strong>
          </div>

          <div style={{ fontSize: 13, color: "#334155", display: "grid", gap: 4 }}>
            {activeRide.passenger_name && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  background: "#f8fafc",
                  border: "1px solid #cbd5e1",
                  borderRadius: 12,
                  padding: "8px 10px",
                  marginBottom: 4
                }}
              >
                <Avatar
                  name={activeRide.passenger_name}
                  photoUrl={activeRide.passenger_photo_url}
                  size={48}
                  title="Ampliar foto del pasajero"
                  onClick={
                    activeRide.passenger_photo_url
                      ? () =>
                          onPreviewPhoto?.(
                            activeRide.passenger_photo_url,
                            `Pasajero · ${activeRide.passenger_name}`
                          )
                      : undefined
                  }
                />
                <div>
                  <div style={{ fontSize: 11, fontWeight: 800, color: "#059669", textTransform: "uppercase" }}>
                    Pasajero del viaje
                  </div>
                  <div style={{ fontWeight: 900, fontSize: 14, color: "#0f172a" }}>
                    {activeRide.passenger_name}
                  </div>
                  <div style={{ fontSize: 11.5, color: "#92400e", fontWeight: 800 }}>{Number(activeRide.passenger_rating_count || 0) > 0 ? `★ ${Number(activeRide.passenger_rating_average).toFixed(1)} · ${activeRide.passenger_rating_count} evaluación(es)` : "★ Cliente nuevo"}</div>
                </div>
              </div>
            )}
            <div>
              <b>Origen:</b> {activeRide.origin_label}
              {typeof activeRide.origin_lat === "number" && typeof activeRide.origin_lng === "number" && (
                <div style={{ fontSize: 11, color: "#64748b" }}>
                  Coord. origen: {activeRide.origin_lat.toFixed(5)}, {activeRide.origin_lng.toFixed(5)}
                </div>
              )}
            </div>
            <div>
              <b>Destino:</b> {activeRide.destination_label}
              {typeof activeRide.destination_lat === "number" &&
                typeof activeRide.destination_lng === "number" && (
                  <div style={{ fontSize: 11, color: "#64748b" }}>
                    Coord. destino: {activeRide.destination_lat.toFixed(5)},{" "}
                    {activeRide.destination_lng.toFixed(5)}
                  </div>
                )}
            </div>
            <div>
              <b>Distancia carretera:</b> {((activeRide.route_meters || 0) / 1000).toFixed(3)} km (
              {activeRide.route_meters} m)
            </div>
          </div>

          {activeRide.status === "accepted" ? (
            <div className="navGrid">
              <a
                className={navPref === "waze" ? "wazeBtn pref" : "wazeBtn"}
                href={buildWazeNavigationUrl({
                  destinationLat: activeRide.origin_lat,
                  destinationLng: activeRide.origin_lng,
                  destinationLabel: activeRide.origin_label,
                  originLat: driverGps?.lat,
                  originLng: driverGps?.lng
                })}
                target={isNative ? undefined : "_blank"}
                rel="noreferrer"
              >
                Abrir Waze (Origen)
              </a>
              <a
                className={navPref === "gmaps" ? "gmapsBtn pref" : "gmapsBtn"}
                href={buildGoogleMapsNavigationUrl({
                  destinationLat: activeRide.origin_lat,
                  destinationLng: activeRide.origin_lng,
                  destinationLabel: activeRide.origin_label,
                  originLat: driverGps?.lat,
                  originLng: driverGps?.lng
                })}
                target={isNative ? undefined : "_blank"}
                rel="noreferrer"
              >
                Google Maps (Origen)
              </a>
            </div>
          ) : (
            <div className="navGrid">
              <a
                className={navPref === "waze" ? "wazeBtn pref" : "wazeBtn"}
                href={buildWazeNavigationUrl({
                  originLat: activeRide.origin_lat,
                  originLng: activeRide.origin_lng,
                  destinationLat: activeRide.destination_lat,
                  destinationLng: activeRide.destination_lng,
                  destinationLabel: activeRide.destination_label
                })}
                target={isNative ? undefined : "_blank"}
                rel="noreferrer"
              >
                Abrir Waze (Destino)
              </a>
              <a
                className={navPref === "gmaps" ? "gmapsBtn pref" : "gmapsBtn"}
                href={buildGoogleMapsNavigationUrl({
                  originLat: activeRide.origin_lat,
                  originLng: activeRide.origin_lng,
                  destinationLat: activeRide.destination_lat,
                  destinationLng: activeRide.destination_lng,
                  destinationLabel: activeRide.destination_label
                })}
                target={isNative ? undefined : "_blank"}
                rel="noreferrer"
              >
                Google Maps (Destino)
              </a>
            </div>
          )}

          {activeRide.status === "accepted" && !activeRide.driver_arrived_at && (
            <button
              type="button"
              className="btnDark"
              disabled={actionBusy}
              onClick={() => void handleMarkArrived()}
            >
              {actionBusy ? "Registrando…" : "Ya llegué al punto de partida"}
            </button>
          )}

          {activeRide.status === "accepted" && activeRide.driver_arrived_at && (
            <div style={{ background: "#ecfdf5", border: "1.5px solid #10b981", borderRadius: 12, padding: 12, display: "grid", gap: 8 }}>
              <div style={{ fontWeight: 900, fontSize: 13.5, color: "#065f46" }}>
                Código PIN de seguridad del pasajero (4 dígitos)
              </div>
              <div style={{ fontSize: 12, color: "#047857" }}>
                Ingresa el código de 4 dígitos que muestra el pasajero en su pantalla para iniciar el viaje.
              </div>
              <input
                type="tel"
                inputMode="numeric"
                maxLength={4}
                value={startPinInput}
                onChange={(e) => setStartPinInput(e.target.value.replace(/\D/g, "").slice(0, 4))}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && startPinInput.length === 4 && !actionBusy) {
                    void handleStartRide();
                  }
                }}
                placeholder="••••"
                style={{
                  width: "100%",
                  textAlign: "center",
                  fontSize: 28,
                  fontWeight: 900,
                  letterSpacing: 12,
                  padding: "10px 12px",
                  borderRadius: 10,
                  border: "2px solid #059669",
                  background: "#ffffff",
                  color: "#0f172a"
                }}
              />
              <button
                type="button"
                className="btnPrimary"
                disabled={actionBusy || startPinInput.length < 4}
                onClick={() => void handleStartRide()}
              >
                {actionBusy ? "Iniciando…" : "Verificar PIN e iniciar viaje"}
              </button>
            </div>
          )}

          {activeRide.status === "accepted" && (
            <button
              type="button"
              className="ghostBtn"
              style={{ color: "#b91c1c", borderColor: "#fecaca" }}
              disabled={actionBusy}
              onClick={() => void handleDriverCancelBeforeStart()}
            >
              Cancelar asignación antes de abordar
            </button>
          )}

          {activeRide.status === "in_progress" && (
            <button
              type="button"
              className="btnPrimary"
              disabled={actionBusy}
              onClick={() => void handleCompleteRide()}
            >
              {actionBusy
                ? "Finalizando…"
                : `Finalizar servicio · Cobrar $${Number(activeRide.quoted_price_mxn).toFixed(2)} MXN`}
            </button>
          )}

          <div
            style={{
              borderTop: "1px solid #cbd5e1",
              paddingTop: 9,
              display: "grid",
              gap: 7
            }}
          >
            <span className="fieldLabel" style={{ marginBottom: 0 }}>
              Chat privado con el pasajero
            </span>
            <div style={{ maxHeight: 130, overflowY: "auto", display: "grid", gap: 5, fontSize: 12.5 }}>
              {messages.length === 0 ? (
                <span style={{ color: "#64748b" }}>Sin mensajes en este viaje.</span>
              ) : (
                messages.map((m) => (
                  <div
                    key={m.id}
                    style={{
                      justifySelf: m.is_mine ? "end" : "start",
                      background: m.is_mine ? "#0f172a" : "#ffffff",
                      color: m.is_mine ? "#ffffff" : "#0f172a",
                      border: "1px solid #cbd5e1",
                      padding: "6px 9px",
                      borderRadius: 10,
                      maxWidth: "85%"
                    }}
                  >
                    {m.body}
                  </div>
                ))
              )}
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <input
                className="textInput"
                style={{ padding: "8px 10px", fontSize: 13 }}
                value={chatDraft}
                onChange={(e) => setChatDraft(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && void handleSendChat()}
                placeholder="Mensaje al pasajero…"
              />
              <button
                type="button"
                className="ghostBtn"
                disabled={sendingChat}
                onClick={() => void handleSendChat()}
              >
                Enviar
              </button>
            </div>
          </div>
        </div>
      ) : !online ? (
        <div style={{ textAlign: "center", padding: "14px 8px", color: "#64748b", fontWeight: 700 }}>
          Recepción pausada. Activa &ldquo;Ponerme disponible&rdquo; para recibir solicitudes.
        </div>
      ) : availableRides.length === 0 ? (
        <div style={{ textAlign: "center", padding: "16px 8px", color: "#047857", fontWeight: 800 }}>
          Disponible en línea · Consultando solicitudes cada 2 segundos…
        </div>
      ) : (
        <div style={{ display: "grid", gap: 9 }}>
          <span className="fieldLabel" style={{ marginBottom: 0 }}>
            Solicitudes disponibles ({availableRides.length})
          </span>
          {availableRides.map((r) => (
            <div key={r.id} className="reqItem" style={{ marginBottom: 0 }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 9,
                  marginBottom: 8
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
                  <Avatar
                    name={r.passenger_name || "Pasajero"}
                    photoUrl={r.passenger_photo_url}
                    size={40}
                    onClick={
                      r.passenger_photo_url
                        ? () =>
                            onPreviewPhoto?.(
                              r.passenger_photo_url,
                              `Pasajero · ${r.passenger_name || "Chofí"}`
                            )
                        : undefined
                    }
                  />
                  <div>
                    <div style={{ fontWeight: 900, fontSize: 13.5, color: "#0f172a" }}>
                      {r.passenger_name || "Pasajero Chofí"}
                    </div>
                    <div style={{ fontSize: 11.5, fontWeight: 800, color: "#059669" }}>
                      {((r.route_meters || 0) / 1000).toFixed(2)} km
                      {Number(r.passenger_rating_count || 0) > 0
                        ? ` · ⭐ ${Number(r.passenger_rating_average).toFixed(1)} ★ (${r.passenger_rating_count})`
                        : " · ⭐ Cliente nuevo"}
                    </div>
                  </div>
                </div>
                <strong style={{ fontSize: 17, color: "#0f172a" }}>
                  ${Number(r.quoted_price_mxn).toFixed(2)} MXN
                </strong>
              </div>
              <div style={{ fontSize: 12.5, color: "#334155", marginBottom: 10 }}>
                <div>
                  <b>Origen:</b> {r.origin_label}
                </div>
                <div>
                  <b>Destino:</b> {r.destination_label}
                </div>
              </div>
              <button
                type="button"
                className="btnDark"
                style={{ height: 42 }}
                disabled={acceptingId === r.id}
                onClick={() => void handleAcceptRide(r.id)}
              >
                {acceptingId === r.id ? "Asignando en PostgreSQL…" : "Aceptar viaje"}
              </button>
            </div>
          ))}
        </div>
      )}

      <div style={{ borderTop: "1px solid #e2e8f0", paddingTop: 10, display: "grid", gap: 8 }}>
        <button
          type="button"
          className="ghostBtn"
          onClick={() => {
            const next = !showHistory;
            setShowHistory(next);
            if (next) void refreshHistory();
          }}
        >
          {showHistory ? "Ocultar historial y calificaciones" : "Ver historial de servicios y calificaciones"}
        </button>

        {showHistory && (
          <div style={{ display: "grid", gap: 8, maxHeight: 240, overflowY: "auto" }}>
            {loadingHistory ? (
              <div style={{ fontSize: 12.5, color: "#64748b" }}>Cargando historial…</div>
            ) : historyRides.length === 0 ? (
              <div style={{ fontSize: 12.5, color: "#64748b" }}>
                Aún no tienes servicios registrados en tu historial.
              </div>
            ) : (
              historyRides.map((h) => (
                <div
                  key={h.id}
                  style={{
                    background: "#f8fafc",
                    border: "1px solid #cbd5e1",
                    borderRadius: 12,
                    padding: "9px 11px",
                    fontSize: 12,
                    display: "grid",
                    gap: 4
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 800 }}>
                    <span>{h.status.toUpperCase()}</span>
                    <span>${Number(h.quoted_price_mxn).toFixed(2)} MXN</span>
                  </div>
                  <div>
                    <b>{h.origin_label}</b> → <b>{h.destination_label}</b>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#475569" }}>
                    <Avatar
                      name={h.counterpart_name || "Pasajero"}
                      photoUrl={h.counterpart_photo_url}
                      size={32}
                      onClick={
                        h.counterpart_photo_url
                          ? () =>
                              onPreviewPhoto?.(
                                h.counterpart_photo_url!,
                                `Pasajero · ${h.counterpart_name || "Chofí"}`
                              )
                          : undefined
                      }
                    />
                    <span>
                      Pasajero: <b>{h.counterpart_name || "Pasajero"}</b> · {Number(h.counterpart_rating_count || 0) > 0 ? `${Number(h.counterpart_rating_average).toFixed(1)} ★ (${h.counterpart_rating_count})` : "⭐ Nuevo"} · {(h.route_meters / 1000).toFixed(2)} km
                    </span>
                  </div>
                  <div style={{ color: "#334155" }}>
                    Tu evaluación: {h.my_rating ? `${h.my_rating.stars} ★` : "Pendiente"} · Recibida:{" "}
                    {h.received_rating ? `${h.received_rating.stars} ★` : "Sin calificar"}
                  </div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 2 }}>
                    {h.can_rate && (
                      <button
                        type="button"
                        className="ghostBtn"
                        style={{ flex: 1 }}
                        onClick={() => { dismissedRatingIdsRef.current.delete(h.id); setCompletedRideForRating(h); }}
                      >
                        ⭐ Calificar pasajero
                      </button>
                    )}
                    <button
                      type="button"
                      className="ghostBtn"
                      style={{ flex: 1, color: "#b91c1c", borderColor: "#fecaca", background: "#fef2f2" }}
                      onClick={() =>
                        setBlockTarget({
                          rideId: h.id,
                          passengerName: h.counterpart_name || "Pasajero"
                        })
                      }
                    >
                      🚫 Bloquear pasajero
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {errMsg && <div className="statusBanner error">{errMsg}</div>}
    </div>
  );
}
