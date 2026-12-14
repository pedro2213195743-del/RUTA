import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import type {
  AuthenticatedUser,
  PlaceAutocompleteSuggestion,
  PlaceCandidate,
  RideHistoryEntry,
  RouteQuoteOption
} from "./api";
import { MunicipalitySelector } from "./MunicipalitySelector";
import {
  INITIAL_OPERATING_HUB,
  getMunicipalityByCode
} from "./municipalitiesCatalog";
import type { CoverageMunicipality } from "./municipalitiesCatalog";
import {
  classifyGpsAccuracy,
  createPlacesSessionToken,
  decodePolyline,
  formatDurationLabel,
  projectPolylineToSvg
} from "./utils";

export type MapPoint = {
  lat: number;
  lng: number;
  label: string;
  accuracyMeters?: number | null;
  source?: "gps" | "manual" | "default";
};

export type GpsStatus = "locating" | "locked" | "error";

interface Props {
  user: AuthenticatedUser;
  origin: MapPoint;
  originConfirmed: boolean;
  gpsStatus: GpsStatus;
  mapPickTarget: "origin" | "destination";
  onChangeMapPickTarget: (target: "origin" | "destination") => void;
  onSetOrigin: (pt: MapPoint) => void;
  onLocateGps: () => void;
  destination: MapPoint | null;
  onSetDestination: (pt: MapPoint | null) => void;
  onActivePolylineChange: (encoded: string) => void;
  onPeerLocationChange: (pt: { lat: number; lng: number } | null) => void;
  onToast: (icon: string, title: string, body: string) => void;
}

const ACTIVE_RIDE_SESSION_KEY = "ruta_last_passenger_ride_id";

export function PassengerView({
  user,
  origin,
  originConfirmed,
  gpsStatus,
  mapPickTarget,
  onChangeMapPickTarget,
  onSetOrigin,
  onLocateGps,
  destination,
  onSetDestination,
  onActivePolylineChange,
  onPeerLocationChange,
  onToast
}: Props) {
  const [editingOrigin, setEditingOrigin] = useState(false);
  const [originQuery, setOriginQuery] = useState("");
  const [originSuggestions, setOriginSuggestions] = useState<PlaceAutocompleteSuggestion[]>([]);
  const [originResults, setOriginResults] = useState<PlaceCandidate[]>([]);
  const [searchingOrigin, setSearchingOrigin] = useState(false);
  const originSessionRef = useRef<string>(createPlacesSessionToken());
  const originDebRef = useRef<number | null>(null);

  const [destQuery, setDestQuery] = useState("");
  const [destSuggestions, setDestSuggestions] = useState<PlaceAutocompleteSuggestion[]>([]);
  const [destResults, setDestResults] = useState<PlaceCandidate[]>([]);
  const [searchingDest, setSearchingDest] = useState(false);
  const destSessionRef = useRef<string>(createPlacesSessionToken());
  const destDebRef = useRef<number | null>(null);

  const [quotes, setQuotes] = useState<RouteQuoteOption[]>([]);
  const [selectedQuoteId, setSelectedQuoteId] = useState<string>("");
  const [quoting, setQuoting] = useState(false);
  const [passengerCount, setPassengerCount] = useState<number>(1);
  const [originMunicipalityCode, setOriginMunicipalityCode] = useState<string>(
    INITIAL_OPERATING_HUB.inegiCode
  );
  const [destMunicipalityCode, setDestMunicipalityCode] = useState<string>(
    INITIAL_OPERATING_HUB.inegiCode
  );
  const [requestingRide, setRequestingRide] = useState(false);

  const [activeRide, setActiveRide] = useState<any | null>(null);
  const [messages, setMessages] = useState<
    Array<{ id: string; sender_id: string; is_mine: boolean; body: string; created_at: string }>
  >([]);
  const [chatDraft, setChatDraft] = useState("");
  const [sendingChat, setSendingChat] = useState(false);

  const [shareInfo, setShareInfo] = useState<{ id: string; url: string; expiresAt: string } | null>(
    null
  );
  const [showIncidentModal, setShowIncidentModal] = useState(false);
  const [incidentCategory, setIncidentCategory] = useState("safety");
  const [incidentDesc, setIncidentDesc] = useState("");
  const [submittingIncident, setSubmittingIncident] = useState(false);

  const [ratingStatus, setRatingStatus] = useState<{
    completed: boolean;
    ratedByMe: boolean;
  } | null>(null);
  const [stars, setStars] = useState(5);
  const [ratingComment, setRatingComment] = useState("");
  const [submittingRating, setSubmittingRating] = useState(false);
  const [sharingMyGps, setSharingMyGps] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [historyRides, setHistoryRides] = useState<RideHistoryEntry[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyRatingId, setHistoryRatingId] = useState<string | null>(null);

  const [errMsg, setErrMsg] = useState("");
  const pollBusyRef = useRef(false);
  const chatPollBusyRef = useRef(false);

  // Si el GPS falla, abrir automáticamente el selector manual de origen
  useEffect(() => {
    if (gpsStatus === "error" && !originConfirmed) {
      setEditingOrigin(true);
    }
  }, [gpsStatus, originConfirmed]);

  // Recuperar viaje activo desde PostgreSQL al iniciar
  useEffect(() => {
    let cancelled = false;
    const restore = async () => {
      try {
        const res = await api.myActivePassengerRide();
        if (!cancelled && res.ride) {
          setActiveRide(res.ride);
          try {
            sessionStorage.setItem(ACTIVE_RIDE_SESSION_KEY, res.ride.id);
          } catch {
            // Ignore
          }
          if (res.ride.route_polyline) {
            onActivePolylineChange(res.ride.route_polyline);
          }
          return;
        }
        const lastId = sessionStorage.getItem(ACTIVE_RIDE_SESSION_KEY);
        if (lastId) {
          const prev = await api.getRide(lastId).catch(() => null);
          if (!cancelled && prev && prev.status === "completed") {
            const rStatus = await api.getRideRatingStatus(lastId).catch(() => null);
            if (!cancelled && rStatus && !rStatus.ratedByMe) {
              setActiveRide(prev);
              setRatingStatus({ completed: true, ratedByMe: false });
            }
          }
        }
      } catch {
        // Ignore
      }
    };
    void restore();
    return () => {
      cancelled = true;
    };
  }, [user.id]);

  // Cotizar automáticamente con Google Routes API solo cuando origen Y destino estén confirmados y válidos
  useEffect(() => {
    if (activeRide || !destination || !originConfirmed) {
      setQuotes([]);
      setSelectedQuoteId("");
      if (!activeRide) onActivePolylineChange("");
      return;
    }

    let cancelled = false;
    const runQuote = async () => {
      setQuoting(true);
      setErrMsg("");
      try {
        const res = await api.quoteRoute({
          origin: { latitude: origin.lat, longitude: origin.lng },
          destination: { latitude: destination.lat, longitude: destination.lng },
          originLabel: origin.label,
          destinationLabel: destination.label,
          originMunicipalityCode,
          destinationMunicipalityCode: destMunicipalityCode
        });
        if (cancelled) return;
        setQuotes(res.routes);
        const first = res.routes[0];
        setSelectedQuoteId(first?.quoteId || "");
        onActivePolylineChange(first?.encodedPolyline || "");
      } catch (err: any) {
        if (!cancelled) {
          setQuotes([]);
          setSelectedQuoteId("");
          onActivePolylineChange("");
          setErrMsg(err?.message || "No se encontró una ruta válida por carretera.");
        }
      } finally {
        if (!cancelled) setQuoting(false);
      }
    };
    void runQuote();
    return () => {
      cancelled = true;
    };
  }, [
    origin.lat,
    origin.lng,
    originConfirmed,
    destination?.lat,
    destination?.lng,
    originMunicipalityCode,
    destMunicipalityCode,
    Boolean(activeRide)
  ]);

  // Polling de estado y ubicación GPS del conductor cada 5s
  useEffect(() => {
    if (!activeRide?.id) {
      onPeerLocationChange(null);
      return;
    }

    let cancelled = false;
    const syncRide = async () => {
      if (pollBusyRef.current) return;
      pollBusyRef.current = true;
      try {
        const fresh = await api.getRide(activeRide.id);
        if (cancelled) return;
        setActiveRide((prev: any) => {
          if (prev && prev.status !== fresh.status) {
            if (fresh.status === "accepted") {
              onToast(
                "🚘",
                "Confirmación inmediata",
                `${fresh.driver_name || "Conductor autorizado"} aceptó tu viaje ($${Number(
                  fresh.quoted_price_mxn
                ).toFixed(2)} MXN congelados).`
              );
            } else if (fresh.status === "in_progress") {
              onToast("🛣️", "Viaje en curso", `Rumbo a ${fresh.destination_label}`);
            } else if (fresh.status === "completed") {
              onToast("🏁", "Viaje finalizado", `Tarifa congelada: $${fresh.quoted_price_mxn} MXN`);
            } else if (fresh.status === "cancelled") {
              onToast(
                "⚠️",
                "Viaje cancelado",
                "La asignación se canceló antes de iniciar. Puedes solicitar otra unidad."
              );
            }
          }
          return { ...prev, ...fresh };
        });

        if (fresh.route_polyline) {
          onActivePolylineChange(fresh.route_polyline);
        }

        if (["accepted", "in_progress"].includes(fresh.status)) {
          const loc = await api.getRideLocation(activeRide.id).catch(() => null);
          if (!cancelled && loc?.location) {
            onPeerLocationChange({
              lat: loc.location.latitude,
              lng: loc.location.longitude
            });
          }
        } else {
          onPeerLocationChange(null);
        }

        if (fresh.status === "completed") {
          const rs = await api.getRideRatingStatus(activeRide.id).catch(() => null);
          if (!cancelled && rs) {
            setRatingStatus({ completed: rs.completed, ratedByMe: rs.ratedByMe });
          }
        }
      } catch {
        // Retry next cycle
      } finally {
        pollBusyRef.current = false;
      }
    };

    const onPushWake = () => void syncRide();
    window.addEventListener("ruta:push", onPushWake);
    void syncRide();
    const timer = window.setInterval(() => void syncRide(), 5000);
    return () => {
      cancelled = true;
      window.removeEventListener("ruta:push", onPushWake);
      window.clearInterval(timer);
    };
  }, [activeRide?.id]);

  // Compartir ubicación GPS del pasajero en vivo con el conductor asignado cuando está activado
  useEffect(() => {
    if (
      !sharingMyGps ||
      !activeRide?.id ||
      !["accepted", "in_progress"].includes(activeRide.status)
    ) {
      return;
    }
    const pushPassengerGps = () => {
      navigator.geolocation?.getCurrentPosition(
        (pos) => {
          void api
            .updateRideLocation(activeRide.id, pos.coords.latitude, pos.coords.longitude)
            .catch(() => {});
        },
        () => {
          void api.updateRideLocation(activeRide.id, origin.lat, origin.lng).catch(() => {});
        },
        { enableHighAccuracy: true, timeout: 5000, maximumAge: 3000 }
      );
    };
    pushPassengerGps();
    const timer = window.setInterval(pushPassengerGps, 5000);
    return () => window.clearInterval(timer);
  }, [sharingMyGps, activeRide?.id, activeRide?.status, origin.lat, origin.lng]);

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

  const handleRateHistoryRide = async (rideId: string, selectedStars: number) => {
    setHistoryRatingId(rideId);
    try {
      await api.submitRideRating(rideId, selectedStars, "");
      onToast("⭐", "Calificación guardada", "Tu evaluación quedó registrada en el historial.");
      await refreshHistory();
    } catch (err: any) {
      setErrMsg(err?.message || "No se pudo registrar la calificación.");
    } finally {
      setHistoryRatingId(null);
    }
  };

  // Polling de chat privado cada 3s
  useEffect(() => {
    if (!activeRide?.id || !["accepted", "in_progress"].includes(activeRide.status)) {
      setMessages([]);
      return;
    }

    let cancelled = false;
    const syncChat = async () => {
      if (chatPollBusyRef.current) return;
      chatPollBusyRef.current = true;
      try {
        const res = await api.getRideMessages(activeRide.id);
        if (!cancelled) setMessages(res.messages);
      } catch {
        // Ignore
      } finally {
        chatPollBusyRef.current = false;
      }
    };

    const onChatPushWake = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      if (!detail?.event || detail.event === "ride_message") {
        void syncChat();
      }
    };
    window.addEventListener("ruta:push", onChatPushWake);
    void syncChat();
    const timer = window.setInterval(() => void syncChat(), 3000);
    return () => {
      cancelled = true;
      window.removeEventListener("ruta:push", onChatPushWake);
      window.clearInterval(timer);
    };
  }, [activeRide?.id, activeRide?.status]);

  // Autocompletado Google Places API (New) para Origen
  const handleOriginInputChange = (text: string) => {
    setOriginQuery(text);
    setOriginResults([]);
    if (originDebRef.current) window.clearTimeout(originDebRef.current);
    if (text.trim().length < 2) {
      setOriginSuggestions([]);
      return;
    }
    originDebRef.current = window.setTimeout(async () => {
      try {
        const mun = getMunicipalityByCode(originMunicipalityCode);
        const scopedInput =
          mun && !text.toLowerCase().includes(mun.name.toLowerCase())
            ? `${text.trim()}, ${mun.name}, ${mun.stateName}`
            : text.trim();
        const res = await api.autocompletePlaces(scopedInput, originSessionRef.current, {
          latitude: origin.lat,
          longitude: origin.lng
        });
        setOriginSuggestions(res.suggestions);
      } catch {
        setOriginSuggestions([]);
      }
    }, 260);
  };

  const handlePickOriginSuggestion = async (s: PlaceAutocompleteSuggestion) => {
    setSearchingOrigin(true);
    setErrMsg("");
    try {
      const res = await api.getPlaceDetails(s.placeId, originSessionRef.current);
      originSessionRef.current = createPlacesSessionToken();
      const p = res.place;
      const lbl = p.address && !p.address.includes(p.name) ? `${p.name}, ${p.address}` : p.address || p.name;
      onSetOrigin({
        lat: p.location.latitude,
        lng: p.location.longitude,
        label: lbl || s.fullText,
        accuracyMeters: null,
        source: "manual"
      });
      setOriginSuggestions([]);
      setOriginResults([]);
      setEditingOrigin(false);
    } catch (err: any) {
      setErrMsg(err?.message || "No se pudo obtener la ubicación exacta del origen.");
    } finally {
      setSearchingOrigin(false);
    }
  };

  const handleSearchOriginDirect = async () => {
    if (originQuery.trim().length < 2) return;
    setSearchingOrigin(true);
    setErrMsg("");
    try {
      const res = await api.searchPlaces(originQuery.trim(), {
        latitude: origin.lat,
        longitude: origin.lng
      });
      setOriginSuggestions([]);
      setOriginResults(res.places);
    } catch (err: any) {
      setErrMsg(err?.message || "No fue posible buscar la dirección de origen.");
    } finally {
      setSearchingOrigin(false);
    }
  };

  // Autocompletado Google Places API (New) para Destino
  const handleDestInputChange = (text: string) => {
    setDestQuery(text);
    setDestResults([]);
    if (destDebRef.current) window.clearTimeout(destDebRef.current);
    if (text.trim().length < 2) {
      setDestSuggestions([]);
      return;
    }
    destDebRef.current = window.setTimeout(async () => {
      try {
        const mun = getMunicipalityByCode(destMunicipalityCode);
        const scopedInput =
          mun && !text.toLowerCase().includes(mun.name.toLowerCase())
            ? `${text.trim()}, ${mun.name}, ${mun.stateName}`
            : text.trim();
        const res = await api.autocompletePlaces(scopedInput, destSessionRef.current, {
          latitude: origin.lat,
          longitude: origin.lng
        });
        setDestSuggestions(res.suggestions);
      } catch {
        setDestSuggestions([]);
      }
    }, 260);
  };

  const handlePickDestSuggestion = async (s: PlaceAutocompleteSuggestion) => {
    setSearchingDest(true);
    setErrMsg("");
    try {
      const res = await api.getPlaceDetails(s.placeId, destSessionRef.current);
      destSessionRef.current = createPlacesSessionToken();
      const p = res.place;
      const lbl = p.address && !p.address.includes(p.name) ? `${p.name}, ${p.address}` : p.address || p.name;
      const finalLabel = lbl || s.fullText;
      onSetDestination({
        lat: p.location.latitude,
        lng: p.location.longitude,
        label: finalLabel,
        source: "manual"
      });
      setDestQuery(finalLabel);
      setDestSuggestions([]);
      setDestResults([]);
    } catch (err: any) {
      setErrMsg(err?.message || "No se pudieron obtener las coordenadas exactas del destino.");
    } finally {
      setSearchingDest(false);
    }
  };

  const handleSearchDestDirect = async () => {
    if (destQuery.trim().length < 2) return;
    setSearchingDest(true);
    setErrMsg("");
    try {
      const res = await api.searchPlaces(destQuery.trim(), {
        latitude: origin.lat,
        longitude: origin.lng
      });
      setDestSuggestions([]);
      setDestResults(res.places);
    } catch (err: any) {
      setErrMsg(err?.message || "No fue posible buscar el destino.");
    } finally {
      setSearchingDest(false);
    }
  };

  const handleRequestRide = async () => {
    const selected = quotes.find((q) => q.quoteId === selectedQuoteId) || quotes[0];
    if (!originConfirmed || !destination || !selected) {
      setErrMsg(
        "Debes contar con un punto de partida confirmado, un destino válido y una ruta por carretera antes de solicitar."
      );
      return;
    }
    setRequestingRide(true);
    setErrMsg("");
    try {
      const created = await api.requestRide(selected.quoteId, passengerCount);
      setActiveRide(created);
      setRatingStatus(null);
      setShareInfo(null);
      try {
        sessionStorage.setItem(ACTIVE_RIDE_SESSION_KEY, created.id);
      } catch {
        // Ignore
      }
      onToast("🚕", "Solicitud publicada", "Notificando a los conductores autorizados.");
    } catch (err: any) {
      if (err?.status === 409 && err?.data?.activeRideId) {
        const existing = await api.getRide(err.data.activeRideId).catch(() => null);
        if (existing) setActiveRide(existing);
      }
      setErrMsg(err?.message || "No fue posible registrar la solicitud de viaje.");
    } finally {
      setRequestingRide(false);
    }
  };

  const handleCancelRide = async () => {
    if (!activeRide?.id) return;
    setErrMsg("");
    try {
      await api.cancelRide(activeRide.id);
      setActiveRide(null);
      setMessages([]);
      setShareInfo(null);
      onPeerLocationChange(null);
      onActivePolylineChange("");
      try {
        sessionStorage.removeItem(ACTIVE_RIDE_SESSION_KEY);
      } catch {
        // Ignore
      }
      onToast("ℹ️", "Solicitud cancelada", "Tu viaje fue cancelado correctamente.");
    } catch (err: any) {
      setErrMsg(err?.message || "No fue posible cancelar el viaje.");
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

  const handleShareRide = async () => {
    if (!activeRide?.id) return;
    try {
      const created = await api.createRideShare(activeRide.id);
      setShareInfo(created);
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(created.url).catch(() => {});
      }
      onToast("🔗", "Enlace temporal creado", "Enlace revocable listo para compartir.");
    } catch (err: any) {
      setErrMsg(err?.message || "No se pudo generar el enlace de seguimiento.");
    }
  };

  const handleRevokeShare = async () => {
    if (!activeRide?.id || !shareInfo?.id) return;
    try {
      await api.revokeRideShare(activeRide.id, shareInfo.id);
      setShareInfo(null);
      onToast("🔒", "Enlace revocado", "El enlace compartido dejó de estar activo.");
    } catch (err: any) {
      setErrMsg(err?.message || "No se pudo revocar el enlace.");
    }
  };

  const handleSOS = async () => {
    if (!activeRide?.id) return;
    try {
      const res = await api.sendRideSOS(activeRide.id, {
        latitude: origin.lat,
        longitude: origin.lng
      });
      onToast("🚨", "Alerta SOS registrada", res.message || "En emergencia real llama al 911.");
    } catch (err: any) {
      setErrMsg(err?.message || "No se pudo enviar la alerta SOS.");
    }
  };

  const handleSubmitIncident = async () => {
    if (!activeRide?.id || incidentDesc.trim().length < 10) {
      setErrMsg("Describe el incidente con al menos 10 caracteres.");
      return;
    }
    setSubmittingIncident(true);
    try {
      const res = await api.reportRideIncident(
        activeRide.id,
        incidentCategory,
        incidentDesc.trim()
      );
      setShowIncidentModal(false);
      setIncidentDesc("");
      onToast("🛡️", "Reporte enviado", res.message || "Administración revisará el incidente.");
    } catch (err: any) {
      setErrMsg(err?.message || "No se pudo registrar el reporte.");
    } finally {
      setSubmittingIncident(false);
    }
  };

  const handleSubmitRating = async () => {
    if (!activeRide?.id) return;
    setSubmittingRating(true);
    setErrMsg("");
    try {
      await api.submitRideRating(activeRide.id, stars, ratingComment.trim());
      setRatingStatus({ completed: true, ratedByMe: true });
      onToast("⭐", "Calificación registrada", "Gracias por evaluar tu servicio.");
    } catch (err: any) {
      setErrMsg(err?.message || "No se pudo guardar tu calificación.");
    } finally {
      setSubmittingRating(false);
    }
  };

  const closeCompletedRide = () => {
    setActiveRide(null);
    setSharingMyGps(false);
    setRatingStatus(null);
    setRatingComment("");
    setMessages([]);
    setShareInfo(null);
    onSetDestination(null);
    setDestQuery("");
    onActivePolylineChange("");
    onPeerLocationChange(null);
    try {
      sessionStorage.removeItem(ACTIVE_RIDE_SESSION_KEY);
    } catch {
      // Ignore
    }
  };

  if (activeRide) {
    const statusLabel =
      activeRide.status === "available"
        ? "Esperando que un conductor autorizado acepte…"
        : activeRide.status === "accepted"
          ? activeRide.driver_arrived_at
            ? "Tu conductor ya llegó al punto de partida"
            : "Conductor confirmado en camino"
          : activeRide.status === "in_progress"
            ? "Viaje en curso hacia tu destino"
            : activeRide.status === "completed"
              ? "Servicio finalizado"
              : "Viaje cancelado";

    return (
      <div className="card" style={{ display: "grid", gap: 11 }}>
        <div>
          <span className="fieldLabel" style={{ color: "#059669" }}>
            Estado de tu viaje
          </span>
          <div style={{ fontSize: 16, fontWeight: 900 }}>{statusLabel}</div>
        </div>

        <div
          style={{
            background: "#f8fafc",
            border: "1px solid #cbd5e1",
            borderRadius: 14,
            padding: "10px 12px",
            fontSize: 13,
            display: "grid",
            gap: 5
          }}
        >
          {activeRide.driver_name && (
            <div style={{ color: "#047857", fontWeight: 800 }}>
              Conductor confirmado: {activeRide.driver_name}
              {Number(activeRide.driver_rating_count || 0) > 0 && (
                <span style={{ color: "#475569", fontWeight: 700, marginLeft: 6 }}>
                  ({Number(activeRide.driver_rating_average).toFixed(1)} ★ ·{" "}
                  {activeRide.driver_rating_count})
                </span>
              )}
            </div>
          )}
          <div>
            <b>Origen:</b> {activeRide.origin_label}
          </div>
          <div>
            <b>Destino:</b> {activeRide.destination_label}
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", marginTop: 4 }}>
            <span>
              Distancia: <b>{((activeRide.route_meters || 0) / 1000).toFixed(3)} km</b> ·{" "}
              <b>{activeRide.passenger_count || 1}</b> pasajero(s)
            </span>
            <strong style={{ color: "#0f172a", fontSize: 15 }}>
              ${Number(activeRide.quoted_price_mxn).toFixed(2)} MXN
            </strong>
          </div>
        </div>

        {["accepted", "in_progress"].includes(activeRide.status) && (
          <div
            style={{
              border: "1px solid #e2e8f0",
              borderRadius: 14,
              padding: 11,
              background: "#ffffff",
              display: "grid",
              gap: 8
            }}
          >
            <span className="fieldLabel" style={{ marginBottom: 0 }}>
              Chat privado del viaje
            </span>
            <div
              style={{
                maxHeight: 150,
                overflowY: "auto",
                display: "grid",
                gap: 6,
                fontSize: 12.5
              }}
            >
              {messages.length === 0 ? (
                <span style={{ color: "#64748b" }}>
                  Coordina detalles de recogida con tu conductor asignado.
                </span>
              ) : (
                messages.map((m) => (
                  <div
                    key={m.id}
                    style={{
                      justifySelf: m.is_mine ? "end" : "start",
                      background: m.is_mine ? "#0f172a" : "#f1f5f9",
                      color: m.is_mine ? "#ffffff" : "#0f172a",
                      padding: "7px 10px",
                      borderRadius: 11,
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
                style={{ padding: "9px 11px", fontSize: 13 }}
                value={chatDraft}
                onChange={(e) => setChatDraft(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && void handleSendChat()}
                placeholder="Escribe un mensaje privado…"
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
        )}

        {["accepted", "in_progress"].includes(activeRide.status) && (
          <div style={{ display: "grid", gap: 8 }}>
            <button
              type="button"
              className="ghostBtn"
              style={
                sharingMyGps
                  ? { background: "#059669", color: "#ffffff", borderColor: "#059669" }
                  : undefined
              }
              onClick={() => {
                const next = !sharingMyGps;
                setSharingMyGps(next);
                onToast(
                  next ? "📍" : "⏸️",
                  next ? "Compartiendo tu ubicación" : "Ubicación en pausa",
                  next
                    ? "Tu conductor recibe tu posición GPS en vivo durante el servicio."
                    : "Dejaste de enviar tu ubicación GPS al conductor."
                );
              }}
            >
              {sharingMyGps
                ? "Compartiendo mi GPS con conductor (Pausar)"
                : "Compartir mi ubicación GPS con conductor"}
            </button>

            <div className="navGrid">
              <button type="button" className="ghostBtn" onClick={() => void handleShareRide()}>
                Compartir enlace
              </button>
              <button
                type="button"
                className="ghostBtn"
                style={{ color: "#b91c1c", borderColor: "#fecaca", background: "#fef2f2" }}
                onClick={() => void handleSOS()}
              >
                Alerta SOS (911)
              </button>
            </div>

            {shareInfo && (
              <div
                style={{
                  background: "#ecfdf5",
                  border: "1px solid #a7f3d0",
                  borderRadius: 12,
                  padding: "8px 10px",
                  fontSize: 12,
                  display: "grid",
                  gap: 6
                }}
              >
                <div style={{ wordBreak: "break-all" }}>
                  <b>Enlace activo:</b> {shareInfo.url}
                </div>
                <button
                  type="button"
                  className="ghostBtn"
                  onClick={() => void handleRevokeShare()}
                >
                  Revocar enlace compartido
                </button>
              </div>
            )}

            <button
              type="button"
              className="ghostBtn"
              onClick={() => setShowIncidentModal((v) => !v)}
            >
              {showIncidentModal ? "Cerrar reporte" : "Reportar incidente a administración"}
            </button>

            {showIncidentModal && (
              <div
                style={{
                  background: "#f8fafc",
                  border: "1px solid #cbd5e1",
                  borderRadius: 12,
                  padding: 10,
                  display: "grid",
                  gap: 8
                }}
              >
                <select
                  className="textInput"
                  value={incidentCategory}
                  onChange={(e) => setIncidentCategory(e.target.value)}
                >
                  <option value="safety">Seguridad</option>
                  <option value="conduct">Conducta</option>
                  <option value="vehicle">Estado del vehículo</option>
                  <option value="payment">Cobro / Tarifa</option>
                  <option value="route">Desvío de ruta</option>
                  <option value="other">Otro</option>
                </select>
                <textarea
                  className="textInput"
                  rows={3}
                  value={incidentDesc}
                  onChange={(e) => setIncidentDesc(e.target.value)}
                  placeholder="Describe lo sucedido (mínimo 10 caracteres)…"
                />
                <button
                  type="button"
                  className="btnDark"
                  disabled={submittingIncident}
                  onClick={() => void handleSubmitIncident()}
                >
                  {submittingIncident ? "Enviando…" : "Enviar reporte privado"}
                </button>
              </div>
            )}
          </div>
        )}

        {(activeRide.status === "available" ||
          (activeRide.status === "accepted" && !activeRide.started_at)) && (
          <button
            type="button"
            className="ghostBtn"
            style={{ color: "#b91c1c", borderColor: "#fecaca" }}
            onClick={() => void handleCancelRide()}
          >
            {activeRide.status === "accepted"
              ? "Cancelar viaje antes del abordaje"
              : "Cancelar solicitud"}
          </button>
        )}

        {activeRide.status === "cancelled" && (
          <button type="button" className="btnDark" onClick={closeCompletedRide}>
            Solicitar otra unidad
          </button>
        )}

        {activeRide.status === "completed" && (
          <div
            style={{
              background: "#f8fafc",
              border: "1.5px solid #cbd5e1",
              borderRadius: 14,
              padding: 12,
              display: "grid",
              gap: 9
            }}
          >
            {!ratingStatus?.ratedByMe ? (
              <>
                <span className="fieldLabel" style={{ marginBottom: 0 }}>
                  Califica a tu conductor
                </span>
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
                  placeholder="Comentario opcional sobre el viaje…"
                />
                <button
                  type="button"
                  className="btnPrimary"
                  disabled={submittingRating}
                  onClick={() => void handleSubmitRating()}
                >
                  {submittingRating ? "Guardando…" : "Enviar calificación"}
                </button>
              </>
            ) : (
              <div style={{ fontSize: 13, fontWeight: 700, color: "#047857" }}>
                Tu calificación fue registrada en el historial del viaje.
              </div>
            )}
            <button type="button" className="btnDark" onClick={closeCompletedRide}>
              Solicitar un nuevo viaje
            </button>
          </div>
        )}

        {errMsg && <div className="statusBanner error">{errMsg}</div>}
      </div>
    );
  }

  const selectedQuote = quotes.find((q) => q.quoteId === selectedQuoteId) || quotes[0] || null;
  const svgPreview = selectedQuote
    ? projectPolylineToSvg(decodePolyline(selectedQuote.encodedPolyline))
    : null;
  const gpsAccuracyInfo = classifyGpsAccuracy(origin.accuracyMeters);

  const locateMunicipalityPoint = async (
    mun: CoverageMunicipality,
    target: "origin" | "destination"
  ) => {
    if (mun.isInitialHub) {
      if (target === "origin") {
        onSetOrigin({
          lat: INITIAL_OPERATING_HUB.latitude,
          lng: INITIAL_OPERATING_HUB.longitude,
          label: INITIAL_OPERATING_HUB.fullLabel,
          accuracyMeters: null,
          source: "manual"
        });
        setEditingOrigin(false);
      } else {
        onSetDestination({
          lat: INITIAL_OPERATING_HUB.latitude,
          lng: INITIAL_OPERATING_HUB.longitude,
          label: INITIAL_OPERATING_HUB.fullLabel,
          source: "manual"
        });
        setDestQuery(INITIAL_OPERATING_HUB.fullLabel);
      }
      return;
    }

    setErrMsg("");
    try {
      const searchQ = `${mun.seatName}, ${mun.name}, ${mun.stateName}, México`;
      const res = await api.searchPlaces(searchQ, {
        latitude: origin.lat,
        longitude: origin.lng
      });
      const first = res.places?.[0];
      if (!first) {
        setErrMsg(`Escribe una calle o referencia en ${mun.name}, ${mun.stateName}.`);
        return;
      }
      const label = `${first.name || mun.seatName}, ${mun.name}, ${mun.stateName}`;
      if (target === "origin") {
        onSetOrigin({
          lat: first.location.latitude,
          lng: first.location.longitude,
          label,
          accuracyMeters: null,
          source: "manual"
        });
        setEditingOrigin(false);
      } else {
        onSetDestination({
          lat: first.location.latitude,
          lng: first.location.longitude,
          label,
          source: "manual"
        });
        setDestQuery(label);
      }
    } catch (err: any) {
      setErrMsg(err?.message || `Selecciona en el mapa o escribe la dirección en ${mun.name}.`);
    }
  };

  return (
    <div className="card" style={{ display: "grid", gap: 12 }}>
      <MunicipalitySelector
        label="Municipio de partida (Cobertura Puebla 217 · Tlaxcala 60)"
        value={originMunicipalityCode}
        onChange={(m) => setOriginMunicipalityCode(m.inegiCode)}
        helperActionLabel={
          originMunicipalityCode === INITIAL_OPERATING_HUB.inegiCode
            ? "Fijar San Bernabé"
            : "Ubicar cabecera"
        }
        onHelperAction={(m) => void locateMunicipalityPoint(m, "origin")}
      />

      <div
        style={{
          background: originConfirmed ? "#f8fafc" : "#fffbeb",
          border: `1.5px solid ${originConfirmed ? "#e2e8f0" : "#fde68a"}`,
          borderRadius: 14,
          padding: "10px 12px"
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
          <span
            className="fieldLabel"
            style={{ marginBottom: 0, color: originConfirmed ? "#059669" : "#b45309" }}
          >
            {originConfirmed ? "Punto de partida confirmado" : "Punto de partida requerido"}
          </span>
          <div style={{ display: "flex", gap: 5 }}>
            <button
              type="button"
              className="ghostBtn"
              style={{ padding: "4px 8px", fontSize: 11 }}
              onClick={() => {
                setEditingOrigin(false);
                onLocateGps();
              }}
            >
              GPS
            </button>
            <button
              type="button"
              className="ghostBtn"
              style={{
                padding: "4px 8px",
                fontSize: 11,
                background: mapPickTarget === "origin" ? "#0f172a" : "#ffffff",
                color: mapPickTarget === "origin" ? "#ffffff" : "#334155"
              }}
              onClick={() =>
                onChangeMapPickTarget(mapPickTarget === "origin" ? "destination" : "origin")
              }
            >
              {mapPickTarget === "origin" ? "Tocando mapa…" : "Mapa"}
            </button>
            <button
              type="button"
              className="ghostBtn"
              style={{ padding: "4px 8px", fontSize: 11 }}
              onClick={() => setEditingOrigin((v) => !v)}
            >
              {editingOrigin ? "Cerrar" : "Escribir"}
            </button>
          </div>
        </div>

        {!editingOrigin ? (
          <div style={{ marginTop: 5, display: "grid", gap: 3 }}>
            <div style={{ fontSize: 13.5, fontWeight: 700 }}>
              {gpsStatus === "locating" && !originConfirmed
                ? "Obteniendo ubicación GPS precisa del dispositivo…"
                : origin.label}
            </div>
            <div
              style={{
                fontSize: 11.5,
                fontWeight: 700,
                color:
                  gpsAccuracyInfo.tier === "high"
                    ? "#047857"
                    : gpsAccuracyInfo.tier === "medium"
                      ? "#0369a1"
                      : gpsAccuracyInfo.tier === "low"
                        ? "#b45309"
                        : "#64748b"
              }}
            >
              {origin.source === "manual"
                ? `Selección manual precisa (${origin.lat.toFixed(5)}, ${origin.lng.toFixed(5)})`
                : gpsStatus === "error" && !originConfirmed
                  ? "No se pudo obtener señal GPS. Toca «Mapa» o «Escribir» para fijar tu origen."
                  : gpsAccuracyInfo.label}
            </div>
          </div>
        ) : (
          <div style={{ marginTop: 8, display: "grid", gap: 7 }}>
            <div style={{ display: "flex", gap: 6 }}>
              <input
                className="textInput"
                value={originQuery}
                onChange={(e) => handleOriginInputChange(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && void handleSearchOriginDirect()}
                placeholder="Calle y número o comercio (ej. Prolongación 15 Sur 10502)…"
              />
              <button
                type="button"
                className="ghostBtn"
                disabled={searchingOrigin}
                onClick={() => void handleSearchOriginDirect()}
              >
                {searchingOrigin ? "…" : "Buscar"}
              </button>
            </div>

            {originSuggestions.length > 0 && (
              <div className="suggestList">
                {originSuggestions.map((s) => (
                  <button
                    key={s.placeId}
                    type="button"
                    className="suggestItem"
                    onClick={() => void handlePickOriginSuggestion(s)}
                  >
                    <div>
                      <b>{s.mainText}</b>
                      <small>{s.secondaryText}</small>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {originResults.length > 0 && (
              <div className="suggestList">
                {originResults.map((p) => (
                  <button
                    key={p.placeId}
                    type="button"
                    className="suggestItem"
                    onClick={() => {
                      const lbl =
                        p.address && !p.address.includes(p.name)
                          ? `${p.name}, ${p.address}`
                          : p.address || p.name;
                      onSetOrigin({
                        lat: p.location.latitude,
                        lng: p.location.longitude,
                        label: lbl,
                        accuracyMeters: null,
                        source: "manual"
                      });
                      setOriginResults([]);
                      setEditingOrigin(false);
                    }}
                  >
                    <div>
                      <b>{p.name}</b>
                      <small>{p.address}</small>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <MunicipalitySelector
        label="Municipio de destino (Puebla 217 · Tlaxcala 60)"
        value={destMunicipalityCode}
        onChange={(m) => setDestMunicipalityCode(m.inegiCode)}
        helperActionLabel={
          destMunicipalityCode === INITIAL_OPERATING_HUB.inegiCode
            ? "Ir a San Bernabé"
            : "Ubicar cabecera"
        }
        onHelperAction={(m) => void locateMunicipalityPoint(m, "destination")}
      />

      <div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 5 }}>
          <label className="fieldLabel" htmlFor="ruta-dest-input" style={{ marginBottom: 0 }}>
            Destino
          </label>
          <button
            type="button"
            className="ghostBtn"
            style={{
              padding: "3px 8px",
              fontSize: 11,
              background: mapPickTarget === "destination" ? "#0f172a" : "#f8fafc",
              color: mapPickTarget === "destination" ? "#ffffff" : "#334155"
            }}
            onClick={() => onChangeMapPickTarget("destination")}
          >
            {mapPickTarget === "destination" ? "Toque en mapa: Destino" : "Elegir destino en mapa"}
          </button>
        </div>

        <div className="destBox">
          <input
            id="ruta-dest-input"
            className="destInput"
            value={destination && !destQuery ? destination.label : destQuery}
            onChange={(e) => handleDestInputChange(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void handleSearchDestDirect()}
            placeholder="Autocompletar calle y número o establecimiento…"
          />
          {(destQuery || destination) && (
            <button
              type="button"
              className="ghostBtn"
              style={{ padding: "4px 8px" }}
              onClick={() => {
                setDestQuery("");
                setDestSuggestions([]);
                setDestResults([]);
                onSetDestination(null);
              }}
            >
              ✕
            </button>
          )}
          <button
            type="button"
            className="ghostBtn"
            style={{ background: "#0f172a", color: "#ffffff", borderColor: "#0f172a" }}
            disabled={searchingDest}
            onClick={() => void handleSearchDestDirect()}
          >
            {searchingDest ? "…" : "Buscar"}
          </button>
        </div>

        {destSuggestions.length > 0 && (
          <div className="suggestList">
            {destSuggestions.map((s) => (
              <button
                key={s.placeId}
                type="button"
                className="suggestItem"
                onClick={() => void handlePickDestSuggestion(s)}
              >
                <div>
                  <b>{s.mainText}</b>
                  <small>{s.secondaryText}</small>
                </div>
              </button>
            ))}
          </div>
        )}

        {destResults.length > 0 && (
          <div className="suggestList">
            {destResults.map((p) => (
              <button
                key={p.placeId}
                type="button"
                className="suggestItem"
                onClick={() => {
                  const lbl =
                    p.address && !p.address.includes(p.name)
                      ? `${p.name}, ${p.address}`
                      : p.address || p.name;
                  onSetDestination({
                    lat: p.location.latitude,
                    lng: p.location.longitude,
                    label: lbl,
                    source: "manual"
                  });
                  setDestQuery(lbl);
                  setDestResults([]);
                }}
              >
                <div>
                  <b>{p.name}</b>
                  <small>{p.address}</small>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      <div>
        <label className="fieldLabel">Pasajeros en el vehículo (máximo 5)</label>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 6 }}>
          {[1, 2, 3, 4, 5].map((count) => (
            <button
              key={count}
              type="button"
              className="ghostBtn"
              style={{
                background: passengerCount === count ? "#0f172a" : "#f8fafc",
                color: passengerCount === count ? "#ffffff" : "#0f172a",
                borderColor: passengerCount === count ? "#0f172a" : "#cbd5e1"
              }}
              onClick={() => setPassengerCount(count)}
            >
              {count}
            </button>
          ))}
        </div>
      </div>

      {quoting && (
        <div style={{ fontSize: 12.5, fontWeight: 700, color: "#059669" }}>
          Calculando ruta real por carretera con Google Routes ($15.00 MXN/km)…
        </div>
      )}

      {quotes.length > 0 && selectedQuote && originConfirmed && destination && (
        <div
          style={{
            background: "#f8fafc",
            border: "1.5px solid #cbd5e1",
            borderRadius: 16,
            padding: 12,
            display: "grid",
            gap: 10
          }}
        >
          {quotes.length > 1 && (
            <div style={{ display: "grid", gap: 6 }}>
              <span className="fieldLabel" style={{ marginBottom: 0 }}>
                Rutas alternativas por carretera ({quotes.length})
              </span>
              {quotes.map((q, idx) => (
                <button
                  key={q.quoteId}
                  type="button"
                  className="ghostBtn"
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    background: q.quoteId === selectedQuote.quoteId ? "#ecfdf5" : "#ffffff",
                    borderColor: q.quoteId === selectedQuote.quoteId ? "#10b981" : "#cbd5e1"
                  }}
                  onClick={() => {
                    setSelectedQuoteId(q.quoteId);
                    onActivePolylineChange(q.encodedPolyline);
                  }}
                >
                  <span>
                    Ruta {idx + 1}
                    {q.description ? ` (${q.description})` : ""}:{" "}
                    {(q.distanceMeters / 1000).toFixed(3)} km · {formatDurationLabel(q.duration)}
                  </span>
                  <b>${q.priceMxn.toFixed(2)} MXN</b>
                </button>
              ))}
            </div>
          )}

          {svgPreview && (
            <svg
              viewBox="0 0 360 110"
              style={{
                width: "100%",
                height: 82,
                background: "#ffffff",
                borderRadius: 12,
                border: "1px solid #e2e8f0"
              }}
              aria-label="Trazo vectorial de la ruta cotizada"
            >
              <path
                d={svgPreview.path}
                fill="none"
                stroke="#0f172a"
                strokeWidth="5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d={svgPreview.path}
                fill="none"
                stroke="#10b981"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx={svgPreview.start.x} cy={svgPreview.start.y} r="5" fill="#10b981" />
              <circle cx={svgPreview.end.x} cy={svgPreview.end.y} r="5" fill="#0f172a" />
            </svg>
          )}

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ fontSize: 12.5, color: "#334155" }}>
              <div>
                <b>{(selectedQuote.distanceMeters / 1000).toFixed(3)} km</b> ({selectedQuote.distanceMeters} m reales)
              </div>
              <div>
                {formatDurationLabel(selectedQuote.duration)} · $15.00 MXN/km sin redondear km
              </div>
            </div>
            <strong style={{ fontSize: 20, color: "#0f172a" }}>
              ${selectedQuote.priceMxn.toFixed(2)} MXN
            </strong>
          </div>

          <button
            type="button"
            className="btnPrimary"
            disabled={requestingRide || !originConfirmed || !destination}
            onClick={() => void handleRequestRide()}
          >
            {requestingRide
              ? "Publicando solicitud…"
              : `Solicitar unidad · $${selectedQuote.priceMxn.toFixed(2)} MXN`}
          </button>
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
          {showHistory ? "Ocultar historial de viajes" : "Ver historial de viajes y calificaciones"}
        </button>

        {showHistory && (
          <div style={{ display: "grid", gap: 8, maxHeight: 240, overflowY: "auto" }}>
            {loadingHistory ? (
              <div style={{ fontSize: 12.5, color: "#64748b" }}>Cargando historial…</div>
            ) : historyRides.length === 0 ? (
              <div style={{ fontSize: 12.5, color: "#64748b" }}>
                Aún no tienes viajes registrados en tu historial.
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
                  <div style={{ color: "#475569" }}>
                    Conductor: {h.counterpart_name || "Sin asignar"} ·{" "}
                    {(h.route_meters / 1000).toFixed(2)} km
                  </div>
                  <div style={{ color: "#334155" }}>
                    Tu calificación: {h.my_rating ? `${h.my_rating.stars} ★` : "Pendiente"} · Del conductor:{" "}
                    {h.received_rating ? `${h.received_rating.stars} ★` : "Sin calificar"}
                  </div>
                  {h.can_rate && (
                    <div style={{ display: "flex", gap: 4, marginTop: 2 }}>
                      {[1, 2, 3, 4, 5].map((s) => (
                        <button
                          key={s}
                          type="button"
                          className="ghostBtn"
                          style={{ flex: 1, padding: "5px 4px" }}
                          disabled={historyRatingId === h.id}
                          onClick={() => void handleRateHistoryRide(h.id, s)}
                        >
                          {s}★
                        </button>
                      ))}
                    </div>
                  )}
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
