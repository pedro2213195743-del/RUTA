import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import type {
  AuthenticatedUser,
  PlaceAutocompleteSuggestion,
  PlaceCandidate,
  RideHistoryEntry,
  RouteQuoteOption
} from "./api";
import { Avatar } from "./CameraBox";
import { MunicipalitySelector } from "./MunicipalitySelector";
import { UserStatsBanner, SatisfactionSurveyModal } from "./StatsAndExampleWidgets";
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
  onOpenOriginSearch?: () => void;
  destination: MapPoint | null;
  onSetDestination: (pt: MapPoint | null) => void;
  onActivePolylineChange: (encoded: string) => void;
  onPeerLocationChange: (pt: { lat: number; lng: number } | null) => void;
  onPreviewPhoto?: (src: string, title: string) => void;
  onToast: (icon: string, title: string, body: string) => void;
}

const ACTIVE_RIDE_SESSION_KEY = "ruta_last_passenger_ride_id";

const P_HTTPS = ["ht" + "tps:", ""].join("/") + "/";
const CLIENT_ARCGIS =
  P_HTTPS +
  ["geocode", "arcgis", "com"].join(".") +
  "/arcgis/rest/services/World/GeocodeServer/findAddressCandidates";
const CLIENT_PHOTON = P_HTTPS + ["photon", "komoot", "io"].join(".") + "/api/";

const CLIENT_ARCGIS_REV =
  P_HTTPS +
  ["geocode", "arcgis", "com"].join(".") +
  "/arcgis/rest/services/World/GeocodeServer/reverseGeocode";
const CLIENT_NOMINATIM = P_HTTPS + ["nominatim", "openstreetmap", "org"].join(".");

function normMx(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

function formatColLabel(col: string): string {
  const c = col.trim();
  if (!c) return "";
  if (/^(col\.?|colonia|fracc\.?|fraccionamiento|unidad|u\.h\.|barrio|residencial|parque|lomas|geovillas|jardines|bosques)/i.test(c)) {
    return c;
  }
  return `Col. ${c}`;
}

function cleanMxCity(c: string): string {
  return c
    .replace(/^Heroica Puebla [Dd]e Zaragoza$/i, "Puebla")
    .replace(/^Puebla de Zaragoza$/i, "Puebla")
    .replace(/^Municipio de\s+/i, "")
    .trim();
}

function distKmBetween(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const r = (d: number) => (d * Math.PI) / 180;
  const dLat = r(bLat - aLat);
  const dLng = r(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(aLat)) * Math.cos(r(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export async function clientReverseGeocode(lat: number, lng: number): Promise<string | null> {
  const n18Qs = new URLSearchParams({
    format: "jsonv2",
    "accept-language": "es",
    addressdetails: "1",
    zoom: "18",
    lat: String(lat),
    lon: String(lng)
  });
  const n15Qs = new URLSearchParams({
    format: "jsonv2",
    "accept-language": "es",
    addressdetails: "1",
    zoom: "15",
    lat: String(lat),
    lon: String(lng)
  });
  const arcQs = new URLSearchParams({ f: "json", location: `${lng},${lat}`, langCode: "ES" });
  const [n18, n15, arc] = await Promise.allSettled([
    fetch(`${CLIENT_NOMINATIM}/reverse?${n18Qs.toString()}`).then((r) => (r.ok ? r.json() : null)),
    fetch(`${CLIENT_NOMINATIM}/reverse?${n15Qs.toString()}`).then((r) => (r.ok ? r.json() : null)),
    fetch(`${CLIENT_ARCGIS_REV}?${arcQs.toString()}`).then((r) => (r.ok ? r.json() : null))
  ]);
  const d18 = n18.status === "fulfilled" ? n18.value : null;
  const d15 = n15.status === "fulfilled" ? n15.value : null;
  const dArc = arc.status === "fulfilled" ? arc.value : null;
  const ad18 = d18?.address || {};
  const ad15 = d15?.address || {};
  const arcAd = dArc?.address || {};

  const street =
    [ad18.road, ad18.house_number].filter(Boolean).join(" ").trim() ||
    String(arcAd.Address || arcAd.ShortLabel || "").trim();
  const col = String(
    ad18.neighbourhood || ad18.suburb || ad18.quarter || ad18.residential ||
    arcAd.Neighborhood || arcAd.District ||
    ad15.neighbourhood || ad15.suburb || ad15.quarter || ad15.residential || ""
  ).replace(/\s+\d+$/, "").trim();
  const city = cleanMxCity(String(ad18.city || ad18.town || arcAd.City || arcAd.Subregion || ""));
  const cp = String(ad18.postcode || arcAd.Postal || "").trim();

  const parts: string[] = [];
  if (street) parts.push(street);
  if (col && (!street || !normMx(street).includes(normMx(col)))) parts.push(formatColLabel(col));
  if (city) parts.push(city);
  if (cp) parts.push(`C.P. ${cp}`);
  if (parts.length > 0) return parts.join(", ");
  return String(arcAd.Match_addr || d18?.display_name || "").trim() || null;
}

export async function clientFallbackPlacesSearch(
  query: string,
  lat: number,
  lng: number
): Promise<PlaceCandidate[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const coreQ = q
    .replace(/^(colonia|col\.?|fraccionamiento|fracc\.?|unidad\s+habitacional|u\.?\s*h\.?|barrio|junta\s+auxiliar|residencial)\s+/i, "")
    .trim() || q;
  const normCore = normMx(coreQ);
  const explicitCol = normMx(q) !== normCore;

  const arcLocalQs = new URLSearchParams({
    f: "json",
    SingleLine: q,
    countryCode: "MEX",
    langCode: "ES",
    location: `${lng},${lat}`,
    searchExtent: `${(lng - 0.16).toFixed(3)},${(lat - 0.16).toFixed(3)},${(lng + 0.16).toFixed(3)},${(lat + 0.16).toFixed(3)}`,
    maxLocations: "8",
    outFields: "PlaceName,Place_addr,Match_addr,StAddr,Nbrhd,District,City,Subregion,Region,Postal,Addr_type"
  });
  const nomQs = new URLSearchParams({
    format: "jsonv2",
    countrycodes: "mx",
    "accept-language": "es",
    addressdetails: "1",
    limit: "7",
    viewbox: `${(lng - 0.38).toFixed(3)},${(lat + 0.38).toFixed(3)},${(lng + 0.38).toFixed(3)},${(lat - 0.38).toFixed(3)}`,
    bounded: "1",
    q: coreQ
  });
  const phQs = new URLSearchParams({ q: coreQ, lat: String(lat), lon: String(lng), limit: "6" });

  const [arcRes, nomRes, phRes] = await Promise.allSettled([
    fetch(`${CLIENT_ARCGIS}?${arcLocalQs.toString()}`).then((r) => r.json()),
    fetch(`${CLIENT_NOMINATIM}/search?${nomQs.toString()}`).then((r) => r.json()),
    fetch(`${CLIENT_PHOTON}?${phQs.toString()}`).then((r) => r.json())
  ]);

  type ScoredItem = { item: PlaceCandidate; col: string; isSettle: boolean; score: number };
  const raw: Array<{ item: PlaceCandidate; col: string; isSettle: boolean }> = [];

  if (nomRes.status === "fulfilled" && Array.isArray(nomRes.value)) {
    for (let i = 0; i < nomRes.value.length; i++) {
      const it = nomRes.value[i];
      const cy = Number(it?.lat), cx = Number(it?.lon);
      if (!Number.isFinite(cy) || !Number.isFinite(cx) || cy < 14 || cy > 33.5) continue;
      const ad = it?.address || {};
      const col = String(ad.neighbourhood || ad.suburb || ad.quarter || ad.residential || ad.locality || ad.hamlet || "").trim();
      const st = [ad.road, ad.house_number].filter(Boolean).join(" ").trim();
      const city = cleanMxCity(String(ad.city || ad.town || ad.county || ""));
      const cp = String(ad.postcode || "").trim();
      const isSettle = /^(suburb|neighbourhood|quarter|residential|locality|hamlet)$/.test(String(it?.type || ""));
      const name = String(it?.name || (isSettle && col ? formatColLabel(col) : "") || st || col || "Ubicación").trim();
      const addr = [
        name,
        st && normMx(st) !== normMx(name) ? st : "",
        col && !normMx(name).includes(normMx(col)) ? formatColLabel(col) : "",
        city,
        cp ? `C.P. ${cp}` : ""
      ].filter(Boolean).join(", ");
      raw.push({
        item: { placeId: `nom_${i}_${cy.toFixed(5)}_${cx.toFixed(5)}`, name, address: addr || name, location: { latitude: cy, longitude: cx }, types: ["geocode"] },
        col,
        isSettle
      });
    }
  }

  if (arcRes.status === "fulfilled" && Array.isArray(arcRes.value?.candidates)) {
    for (let i = 0; i < arcRes.value.candidates.length; i++) {
      const c = arcRes.value.candidates[i];
      const cy = Number(c?.location?.y), cx = Number(c?.location?.x);
      if (!Number.isFinite(cy) || !Number.isFinite(cx) || cy < 14 || cy > 33.5) continue;
      const attrs = c?.attributes || {};
      const col = String(attrs.Nbrhd || attrs.District || "").replace(/\s+\d+$/, "").trim();
      const st = String(attrs.StAddr || "").trim();
      const city = cleanMxCity(String(attrs.City || attrs.Subregion || ""));
      const cp = String(attrs.Postal || "").trim();
      const isSettle = /^(Neighborhood|Locality|District)$/i.test(String(attrs.Addr_type || ""));
      const fallback = String(attrs.Place_addr || c?.address || attrs.Match_addr || "").split(",")[0]?.trim() || "";
      const name = String(attrs.PlaceName || (isSettle && col ? formatColLabel(col) : "") || st || col || fallback || "Ubicación").trim();
      const addr = [
        name,
        st && normMx(st) !== normMx(name) ? st : "",
        col && !normMx(name).includes(normMx(col)) ? formatColLabel(col) : "",
        city,
        cp ? `C.P. ${cp}` : ""
      ].filter(Boolean).join(", ");
      raw.push({
        item: { placeId: `arc_${i}_${cy.toFixed(5)}_${cx.toFixed(5)}`, name, address: addr || name, location: { latitude: cy, longitude: cx }, types: ["geocode"] },
        col,
        isSettle
      });
    }
  }

  if (phRes.status === "fulfilled" && Array.isArray(phRes.value?.features)) {
    for (let i = 0; i < phRes.value.features.length; i++) {
      const f = phRes.value.features[i];
      const cx = Number(f?.geometry?.coordinates?.[0]), cy = Number(f?.geometry?.coordinates?.[1]);
      if (!Number.isFinite(cy) || !Number.isFinite(cx) || cy < 14 || cy > 33.5) continue;
      const p = f?.properties || {};
      if (p.countrycode && String(p.countrycode).toUpperCase() !== "MX") continue;
      const st = [p.street, p.housenumber].filter(Boolean).join(" ").trim();
      const col = String(p.district || p.locality || "").trim();
      const city = cleanMxCity(String(p.city || p.county || ""));
      const cp = String(p.postcode || "").trim();
      const name = String(p.name || st || (col ? formatColLabel(col) : "") || city || "Ubicación").trim();
      const addr = [
        name,
        p.name && st && p.name !== st ? st : "",
        col && !normMx(name).includes(normMx(col)) ? formatColLabel(col) : "",
        city,
        cp ? `C.P. ${cp}` : ""
      ].filter(Boolean).join(", ");
      raw.push({
        item: { placeId: `ph_${i}_${cy.toFixed(5)}_${cx.toFixed(5)}`, name, address: addr || name, location: { latitude: cy, longitude: cx }, types: ["geocode"] },
        col,
        isSettle: false
      });
    }
  }

  const scored: ScoredItem[] = raw.map((r) => {
    const dKm = distKmBetween(lat, lng, r.item.location.latitude, r.item.location.longitude);
    let score = dKm <= 16 ? 115 - dKm * 3.8 : 45 - Math.min(75, dKm * 0.8);
    const nCol = normMx(r.col);
    const nName = normMx(r.item.name);
    if (nCol && nCol.includes(normCore)) score += explicitCol ? 70 : 45;
    if (nName.includes(normCore)) score += r.isSettle ? 55 : 30;
    return { ...r, score };
  });
  scored.sort((a, b) => b.score - a.score);

  const out: PlaceCandidate[] = [];
  const seen = new Set<string>();
  for (const s of scored) {
    const key = `${normMx(s.item.name)}|${normMx(s.col)}|${s.item.location.latitude.toFixed(3)}|${s.item.location.longitude.toFixed(3)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s.item);
    if (out.length >= 8) break;
  }
  return out;
}

export function PassengerView({
  user,
  origin,
  originConfirmed,
  gpsStatus,
  mapPickTarget,
  onChangeMapPickTarget,
  onSetOrigin,
  onLocateGps,
  onOpenOriginSearch,
  destination,
  onSetDestination,
  onActivePolylineChange,
  onPeerLocationChange,
  onPreviewPhoto,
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
  const [surveyTargetRide, setSurveyTargetRide] = useState<any | null>(null);
  const [sharingMyGps, setSharingMyGps] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [historyRides, setHistoryRides] = useState<RideHistoryEntry[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyRatingId, setHistoryRatingId] = useState<string | null>(null);
  const [statsTick, setStatsTick] = useState(0);

  const [errMsg, setErrMsg] = useState("");
  const pollBusyRef = useRef(false);
  const chatPollBusyRef = useRef(false);
  const dismissedCompletedIdsRef = useRef<Set<string>>(new Set());

  // Si el GPS falla, abrir automáticamente el selector manual de origen
  useEffect(() => {
    if (gpsStatus === "error" && !originConfirmed) {
      setEditingOrigin(true);
    }
  }, [gpsStatus, originConfirmed]);

  // Recuperar viaje activo desde PostgreSQL al iniciar
  useEffect(() => {
    if (activeRide) return;
    let cancelled = false;
    const restore = async () => {
      try {
        const res = await api.myActivePassengerRide();
        if (!cancelled && res.ride) {
          if (res.ride.status === "completed") {
            if (dismissedCompletedIdsRef.current.has(res.ride.id)) return;
            const rStatus = await api.getRideRatingStatus(res.ride.id).catch(() => null);
          if (!cancelled && rStatus && !rStatus.ratedByMe) {
            setSurveyTargetRide(res.ride);
          }
          return;
          }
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
        if (lastId && !dismissedCompletedIdsRef.current.has(lastId)) {
          const prev = await api.getRide(lastId).catch(() => null);
          if (!cancelled && prev && prev.status === "completed") {
            const rStatus = await api.getRideRatingStatus(lastId).catch(() => null);
            if (!cancelled && rStatus && !rStatus.ratedByMe) {
             setSurveyTargetRide(prev);
            }
          }
        }
      } catch {
        // Ignore
      }
    };
    void restore();
    const id = window.setInterval(() => {
      void restore();
    }, 3500);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [user.id, activeRide]);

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
                `${fresh.driver_name || "Conductor autorizado"} aceptó tu viaje.`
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
      setStatsTick((t) => t + 1);
          const rs = await api.getRideRatingStatus(activeRide.id).catch(() => null);
          if (!cancelled && rs && !rs.ratedByMe && !dismissedCompletedIdsRef.current.has(fresh.id)) {
            setSurveyTargetRide(fresh);
          }
          if (!cancelled) {
            setActiveRide(null);
            setSharingMyGps(false);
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
    const timer = window.setInterval(() => void syncRide(), 2000);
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
      setStatsTick((t) => t + 1);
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
  const [noDestHits, setNoDestHits] = useState(false);
  const latestDestSuggestionsRef = useRef<PlaceAutocompleteSuggestion[]>([]);
  const destBlurTimerRef = useRef<number | null>(null);
  const destQueryRef = useRef<string>("");

  const formatSuggestionDistance = (meters: number | null | undefined): string => {
    if (typeof meters !== "number" || !Number.isFinite(meters) || meters < 0) return "";
    if (meters < 1000) return `${Math.max(10, Math.round(meters))} m`;
    return `${(meters / 1000).toFixed(1)} km`;
  };

  const applyPlaceCandidateAsDestination = (p: PlaceCandidate) => {
    const lbl =
      p.address && !p.address.includes(p.name) ? `${p.name}, ${p.address}` : p.address || p.name;
    onSetDestination({
      lat: p.location.latitude,
      lng: p.location.longitude,
      label: lbl,
      source: "manual"
    });
    destQueryRef.current = lbl;
    setDestQuery(lbl);
    latestDestSuggestionsRef.current = [];
    setDestSuggestions([]);
    setDestResults([]);
    setNoDestHits(false);
  };

  const handleDestInputChange = (text: string) => {
    if (destBlurTimerRef.current) window.clearTimeout(destBlurTimerRef.current);
    destQueryRef.current = text;
    setDestQuery(text);
    if (destination) {
      onSetDestination(null);
    }
    setDestResults([]);
    setNoDestHits(false);
    if (destDebRef.current) window.clearTimeout(destDebRef.current);
    if (text.trim().length < 2) {
      latestDestSuggestionsRef.current = [];
      setDestSuggestions([]);
      return;
    }
    destDebRef.current = window.setTimeout(async () => {
      const q = text.trim();
      setSearchingDest(true);
      try {
        const res = await api
          .autocompletePlaces(q, destSessionRef.current, { latitude: origin.lat, longitude: origin.lng })
          .catch(() => ({ suggestions: [] as PlaceAutocompleteSuggestion[] }));
        if (destQueryRef.current.trim() !== q) return;
        if (res.suggestions && res.suggestions.length > 0) {
          latestDestSuggestionsRef.current = res.suggestions;
          setDestSuggestions(res.suggestions);
          setDestResults([]);
          setNoDestHits(false);
          return;
        }
        const fb = await clientFallbackPlacesSearch(q, origin.lat, origin.lng);
        if (destQueryRef.current.trim() !== q) return;
        latestDestSuggestionsRef.current = [];
        setDestSuggestions([]);
        setDestResults(fb);
        setNoDestHits(fb.length === 0);
      } catch {
        const fb = await clientFallbackPlacesSearch(q, origin.lat, origin.lng).catch(() => []);
        if (destQueryRef.current.trim() !== q) return;
        latestDestSuggestionsRef.current = [];
        setDestSuggestions([]);
        setDestResults(fb);
        setNoDestHits(fb.length === 0);
      } finally {
        setSearchingDest(false);
      }
    }, 200);
  };

  const handlePickDestSuggestion = async (s: PlaceAutocompleteSuggestion) => {
    if (destBlurTimerRef.current) window.clearTimeout(destBlurTimerRef.current);
    if (destDebRef.current) window.clearTimeout(destDebRef.current);
    setSearchingDest(true);
    setErrMsg("");
    setNoDestHits(false);
    try {
      const res = await api.getPlaceDetails(s.placeId, destSessionRef.current);
      destSessionRef.current = createPlacesSessionToken();
      applyPlaceCandidateAsDestination(res.place);
    } catch {
      const fb = await clientFallbackPlacesSearch(s.fullText || s.mainText, origin.lat, origin.lng).catch(() => []);
      if (fb[0]) {
        applyPlaceCandidateAsDestination(fb[0]);
      } else {
        setErrMsg("No se pudieron obtener las coordenadas exactas del destino.");
      }
    } finally {
      setSearchingDest(false);
    }
  };

  const handleSearchDestDirect = async () => {
    if (destBlurTimerRef.current) window.clearTimeout(destBlurTimerRef.current);
    const q = destQueryRef.current.trim() || destQuery.trim();
    if (q.length < 2) return;
    if (destDebRef.current) window.clearTimeout(destDebRef.current);

    if (latestDestSuggestionsRef.current.length > 0) {
      await handlePickDestSuggestion(latestDestSuggestionsRef.current[0]);
      return;
    }

    setSearchingDest(true);
    setErrMsg("");
    setNoDestHits(false);
    try {
      const res = await api
        .searchPlaces(q, { latitude: origin.lat, longitude: origin.lng })
        .catch(() => ({ places: [] as PlaceCandidate[] }));
      let places = res.places || [];
      if (places.length === 0) {
        places = await clientFallbackPlacesSearch(q, origin.lat, origin.lng);
      }
      if (places[0]) {
        applyPlaceCandidateAsDestination(places[0]);
      } else {
        setDestSuggestions([]);
        setDestResults([]);
        setNoDestHits(true);
      }
    } catch {
      const fb = await clientFallbackPlacesSearch(q, origin.lat, origin.lng).catch(() => []);
      if (fb[0]) {
        applyPlaceCandidateAsDestination(fb[0]);
      } else {
        setDestSuggestions([]);
        setDestResults([]);
        setNoDestHits(true);
      }
    } finally {
      setSearchingDest(false);
    }
  };

  const handleDestInputBlur = () => {
    if (destBlurTimerRef.current) window.clearTimeout(destBlurTimerRef.current);
    destBlurTimerRef.current = window.setTimeout(() => {
      if (!destination && destQueryRef.current.trim().length >= 3) {
        void handleSearchDestDirect();
      }
    }, 200);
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
      const res = await api.submitRideRating(activeRide.id, stars, ratingComment.trim());
      setRatingStatus({ completed: true, ratedByMe: true });
      setStatsTick((t) => t + 1);
      if (res?.ratedUser) {
        setActiveRide((prev: any) =>
          prev
            ? {
                ...prev,
                driver_rating_average: res.ratedUser.average,
                driver_rating_count: res.ratedUser.count
              }
            : prev
        );
      }
      if (showHistory) {
        await refreshHistory();
      }
      onToast("⭐", "Calificación registrada", "Gracias por evaluar tu servicio.");
    } catch (err: any) {
      setErrMsg(err?.message || "No se pudo guardar tu calificación.");
    } finally {
      setSubmittingRating(false);
    }
  };

  const closeCompletedRide = () => {
    if (activeRide?.id) dismissedCompletedIdsRef.current.add(activeRide.id);
    setActiveRide(null);
    setShowHistory(false);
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

  const handleDismissPassengerSurvey = () => {
    const targetId =
      surveyTargetRide?.id || (activeRide?.status === "completed" ? activeRide.id : null);
    if (targetId) {
      dismissedCompletedIdsRef.current.add(targetId);
      void api.dismissRideRating(targetId).catch(() => {});
    }
    setSurveyTargetRide(null);
    if (activeRide?.status === "completed") {
      closeCompletedRide();
    }
  };

  const handleSubmitSurveyModal = async (chosenStars: number, chosenComment: string) => {
    const targetId =
      surveyTargetRide?.id || (activeRide?.status === "completed" ? activeRide.id : null);
    if (!targetId) return;
    setSubmittingRating(true);
    setErrMsg("");
    try {
      await api.submitRideRating(targetId, chosenStars, chosenComment);
      dismissedCompletedIdsRef.current.add(targetId);
      setSurveyTargetRide(null);
      setRatingStatus({ completed: true, ratedByMe: true });
      setStatsTick((t) => t + 1);
      if (showHistory) {
        await refreshHistory();
      }
      onToast("⭐", "Calificación registrada", "Gracias por evaluar tu servicio.");
      if (activeRide?.status === "completed") {
        closeCompletedRide();
      }
    } catch (err: any) {
      setErrMsg(err?.message || "No se pudo guardar tu calificación.");
    } finally {
      setSubmittingRating(false);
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
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                background: "#ecfdf5",
                border: "1px solid #a7f3d0",
                borderRadius: 12,
                padding: "8px 10px",
                marginBottom: 4
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <Avatar
                  name={activeRide.driver_name}
                  photoUrl={activeRide.driver_photo_url}
                  size={48}
                  title="Ampliar foto del conductor"
                  onClick={
                    activeRide.driver_photo_url
                      ? () =>
                          onPreviewPhoto?.(
                            activeRide.driver_photo_url,
                            `Conductor · ${activeRide.driver_name}`
                          )
                      : undefined
                  }
                />
                <div>
                  <div style={{ fontSize: 11, fontWeight: 800, color: "#059669", textTransform: "uppercase" }}>
                    Conductor asignado
                  </div>
                  <div style={{ color: "#0f172a", fontWeight: 900, fontSize: 14 }}>
                    {activeRide.driver_name}
                  </div>
                  <div style={{ color: "#475569", fontWeight: 700, fontSize: 11.5 }}>
                    {Number(activeRide.driver_rating_count || 0) > 0
                      ? `⭐ ${Number(activeRide.driver_rating_average).toFixed(1)} ★ · ${activeRide.driver_rating_count} evaluación(es)`
                      : "⭐ Conductor nuevo · Sin calificaciones aún"}
                  </div>
                </div>
              </div>
              {activeRide.driver_car_photo_url && (
                <button
                  type="button"
                  onClick={() =>
                    onPreviewPhoto?.(
                      activeRide.driver_car_photo_url,
                      `Vehículo de ${activeRide.driver_name}`
                    )
                  }
                  style={{
                    border: "1.5px solid #10b981",
                    borderRadius: 10,
                    padding: 2,
                    background: "#ffffff",
                    cursor: "pointer",
                    display: "grid",
                    justifyItems: "center",
                    gap: 2
                  }}
                >
                  <img
                    src={activeRide.driver_car_photo_url}
                    alt="Vehículo"
                    style={{ width: 52, height: 36, objectFit: "cover", borderRadius: 7, display: "block" }}
                  />
                  <span style={{ fontSize: 9.5, fontWeight: 800, color: "#047857" }}>Vehículo</span>
                </button>
              )}
            </div>
          )}
          <div>
            <b>Origen:</b> {activeRide.origin_label}
          </div>
          <div>
            <b>Destino:</b> {activeRide.destination_label}
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 4 }}>
            <span style={{ color: "#64748b", fontSize: 12 }}>Total del viaje</span>
            <strong style={{ color: "#0f172a", fontSize: 16 }}>
              ${Math.round(Number(activeRide.quoted_price_mxn))} MXN
            </strong>
          </div>
        </div>

        {["available", "accepted"].includes(activeRide.status) && activeRide.start_pin && (
          <div
            style={{
              background: "#065f46",
              color: "#ffffff",
              borderRadius: 16,
              padding: "14px 12px",
              display: "grid",
              gap: 10,
              textAlign: "center",
              boxShadow: "0 4px 14px rgba(6, 95, 70, 0.28)"
            }}
          >
            <div style={{ fontWeight: 900, fontSize: 13.5, letterSpacing: 0.2 }}>
              Código PIN de seguridad para iniciar tu viaje
            </div>
            <div style={{ display: "flex", justifyContent: "center", gap: 10 }}>
              {String(activeRide.start_pin)
                .slice(0, 4)
                .split("")
                .map((digit, idx) => (
                  <div
                    key={idx}
                    style={{
                      width: 50,
                      height: 58,
                      borderRadius: 12,
                      background: "#ffffff",
                      color: "#0f172a",
                      fontSize: 30,
                      fontWeight: 900,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      boxShadow: "0 2px 6px rgba(15, 23, 42, 0.18)"
                    }}
                  >
                    {digit}
                  </div>
                ))}
            </div>
            <div style={{ fontSize: 12, color: "#d1fae5", lineHeight: 1.35 }}>
              Proporciona este código de 4 dígitos al conductor al abordar el vehículo para que pueda iniciar el viaje.
            </div>
          </div>
        )}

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
                {showHistory ? "Ocultar historial y calificaciones" : "⭐ Calificar conductor y ver historial de viajes"}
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
                        <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#475569" }}>
                          <Avatar
                            name={h.counterpart_name || "Conductor"}
                            photoUrl={h.counterpart_photo_url}
                            size={32}
                            onClick={
                              h.counterpart_photo_url
                                ? () =>
                                    onPreviewPhoto?.(
                                      h.counterpart_photo_url!,
                                      `Conductor · ${h.counterpart_name || "Chofí"}`
                                    )
                                : undefined
                            }
                          />
                          <span>
                            Conductor: <b>{h.counterpart_name || "Sin asignar"}</b> ·{" "}
                            {Number(h.counterpart_rating_count || 0) > 0
                              ? `${Number(h.counterpart_rating_average).toFixed(1)} ★ (${h.counterpart_rating_count})`
                              : "⭐ Nuevo"}{" "}
                            · {(h.route_meters / 1000).toFixed(2)} km
                          </span>
                        </div>
                        <div style={{ color: "#334155" }}>
                          Tu calificación al conductor: {h.my_rating ? `${h.my_rating.stars} ★` : "Pendiente de calificar"} · Del conductor:{" "}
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

  void MunicipalitySelector;
  void locateMunicipalityPoint;
  void gpsAccuracyInfo;
  void editingOrigin;
  void originQuery;
  void originSuggestions;
  void originResults;
  void searchingOrigin;
  void handleOriginInputChange;
  void handlePickOriginSuggestion;
  void handleSearchOriginDirect;
  void setPassengerCount;
  void setOriginMunicipalityCode;
  void setDestMunicipalityCode;
  void gpsStatus;
  void mapPickTarget;
  void onChangeMapPickTarget;
  void onLocateGps;

  return (
    <div className="card" style={{ display: "grid", gap: 12  }}>
      <SatisfactionSurveyModal
        open={Boolean(surveyTargetRide)}
        rideKey={surveyTargetRide?.id || null}
        targetRole="driver"
        personName={surveyTargetRide?.driver_name || surveyTargetRide?.counterpart_name || "Conductor Chofí"}
        personPhotoUrl={surveyTargetRide?.driver_photo_url || surveyTargetRide?.counterpart_photo_url || null}
        personRatingAverage={Number(surveyTargetRide?.driver_rating_average ?? surveyTargetRide?.counterpart_rating_average ?? 0)}
        personRatingCount={Number(surveyTargetRide?.driver_rating_count ?? surveyTargetRide?.counterpart_rating_count ?? 0)}
        fareMxn={surveyTargetRide?.quoted_price_mxn != null ? Number(surveyTargetRide.quoted_price_mxn) : null}
        submitting={submittingRating}
        onClose={handleDismissPassengerSurvey}
        onSubmit={(chosenStars, chosenComment) => handleSubmitSurveyModal(chosenStars, chosenComment)}
          />
      <UserStatsBanner role="passenger" refreshTrigger={statsTick + historyRides.length} />

      <div
        style={{
          background: "#f8fafc",
          border: "1.5px solid #cbd5e1",
          borderRadius: 14,
          padding: "10px 11px",
          display: "grid",
          gap: 7, minWidth: 0, maxWidth: "100%", overflow: "hidden"
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, flexWrap: "wrap", minWidth: 0 }}>
          <span className="fieldLabel" style={{ marginBottom: 0, color: "#059669" }}>
            📍 Inicio (Punto de partida)
          </span>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", maxWidth: "100%", flex: "1 1 auto", justifyContent: "flex-end" }}>
            <button
              type="button"
              className="ghostBtn"
              style={{ padding: "5px 9px", fontSize: 11, whiteSpace: "nowrap", flex: "1 1 auto", textAlign: "center" }}
              onClick={onLocateGps}
            >
              Ubicación actual
            </button>
            {onOpenOriginSearch && (
              <button
                type="button"
                className="ghostBtn"
                style={{ padding: "5px 9px", fontSize: 11, whiteSpace: "nowrap", flex: "1 1 auto", textAlign: "center" }}
                onClick={onOpenOriginSearch}
              >
                Escribir inicio
              </button>
            )}
          </div>
        </div>
        <div style={{ fontSize: 13.5, fontWeight: 800, color: "#0f172a", lineHeight: 1.3 }}>
          {gpsStatus === "locating" && origin.source === "default"
            ? "Detectando tu calle y colonia actual…"
            : origin.label}
        </div>
      </div>
      <div>
        <label className="fieldLabel" htmlFor="ruta-dest-input">
          Destino
        </label>

        <div className="destBox">
          <input
            id="ruta-dest-input"
            className="destInput"
            value={destination && !destQuery ? destination.label : destQuery}
            onChange={(e) => handleDestInputChange(e.target.value)}
            onBlur={handleDestInputBlur}
            onKeyDown={(e) => e.key === "Enter" && void handleSearchDestDirect()}
            placeholder="Autocompletar calle y número o establecimiento…"
          />
          {(destQuery || destination) && (
            <button
              type="button"
              className="ghostBtn"
              style={{ padding: "4px 8px" }}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                destQueryRef.current = "";
                latestDestSuggestionsRef.current = [];
                setDestQuery("");
                setDestSuggestions([]);
                setDestResults([]);
                setNoDestHits(false);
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
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => void handleSearchDestDirect()}
          >
            {searchingDest ? "…" : "Buscar"}
          </button>
        </div>

        {searchingDest && (
          <div style={{ fontSize: 12, color: "#64748b", marginTop: 6 }}>
            Buscando direcciones y lugares en Maps…
          </div>
        )}

        {noDestHits && !searchingDest && (
          <div style={{ fontSize: 12, color: "#64748b", marginTop: 6 }}>
            Sin resultados...
          </div>
        )}

        {destSuggestions.length > 0 && (
          <div className="suggestList">
            {destSuggestions.map((s, idx) => {
              const distLbl = formatSuggestionDistance(s.distanceMeters);
              return (
                <button
                  key={s.placeId}
                  type="button"
                  className="suggestItem"
                  style={idx === 0 ? { background: "#f0fdf4" } : undefined}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => void handlePickDestSuggestion(s)}
                >
                  <div style={{ width: "100%" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                      <b>{s.mainText}</b>
                      {idx === 0 ? (
                        <span className="coloniaBadge" style={{ marginTop: 0, flexShrink: 0 }}>
                          {distLbl ? `Más cercana · ${distLbl}` : "Más cercana"}
                        </span>
                      ) : distLbl ? (
                        <span style={{ fontSize: 11, fontWeight: 700, color: "#64748b", flexShrink: 0 }}>
                          {distLbl}
                        </span>
                      ) : null}
                    </div>
                    <small>{s.secondaryText}</small>
                  </div>
                </button>
              );
            })}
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

      {quoting && (
        <div style={{ fontSize: 12.5, fontWeight: 700, color: "#059669" }}>
          Calculando viaje…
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
                Opciones de ruta ({quotes.length})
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
                  Opción {idx + 1} · {formatDurationLabel(q.duration)}
                </span>
                <b>${Math.round(q.priceMxn)} MXN</b>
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
            <div style={{ fontSize: 13, color: "#334155" }}>
              <div>
                <b>{formatDurationLabel(selectedQuote.duration)}</b> · {(selectedQuote.distanceMeters / 1000).toFixed(1)} km
              </div>
              <div style={{ fontSize: 11.5, color: "#64748b" }}>Total a pagar</div>
            </div>
            <strong style={{ fontSize: 21, color: "#0f172a" }}>
              ${Math.round(selectedQuote.priceMxn)} MXN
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
              : `Solicitar viaje · ${Math.round(selectedQuote.priceMxn)} MXN`}
          </button>
        </div>
      )}

      

      <div style={{ display: "grid", gap: 8 }}>
        <button
          type="button"
          className="ghostBtn"
          onClick={() => {
            const next = !showHistory;
            setShowHistory(next);
            if (next) void refreshHistory();
          }}
        >
          {showHistory ? "Ocultar historial de viajes" : "Ver historial de viajes y calificar conductor"}
        </button>
        {showHistory && (
          <div style={{ display: "grid", gap: 8 }}>
            {loadingHistory ? (
              <div style={{ fontSize: 12, color: "#64748b" }}>Cargando historial…</div>
            ) : historyRides.length === 0 ? (
              <div style={{ fontSize: 12, color: "#64748b" }}>Aún no tienes viajes finalizados.</div>
            ) : (
              historyRides.map((h) => (
                <div
                  key={h.id}
                  style={{
                    border: "1px solid #e2e8f0",
                    borderRadius: 10,
                    padding: 10,
                    background: "#ffffff",
                    display: "grid",
                    gap: 4,
                    fontSize: 12
                  }}
                >
                  <div style={{ fontWeight: 800, color: "#0f172a" }}>
                    {h.origin_label} → {h.destination_label}
                  </div>
                  <div style={{ color: "#475569" }}>
                    Conductor: <b>{h.counterpart_name || "Sin asignar"}</b> ·{" "}
                    {Number(h.counterpart_rating_count || 0) > 0
                      ? `${Number(h.counterpart_rating_average).toFixed(1)} ★ (${h.counterpart_rating_count})`
                      : "⭐ Nuevo"}{" "}
                    · {(h.route_meters / 1000).toFixed(2)} km
                  </div>
                  <div style={{ color: "#334155" }}>
                    Tu calificación al conductor:{" "}
                    {h.my_rating ? `${h.my_rating.stars} ★` : "Pendiente de calificar"} · Del conductor a ti:{" "}
                    {h.received_rating ? `${h.received_rating.stars} ★` : "Sin calificar"}
                  </div>
                  {h.can_rate && (
                 <button
                      type="button"
                      className="btnPrimary"
                      style={{ marginTop: 4, padding: "8px 12px", fontSize: 13 }}
                      onClick={() => setSurveyTargetRide(h)}
                    >
                      Calificar conductor (opcional)
                    </button>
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
