import React, { useEffect, useRef, useState } from "react";

declare global {
  interface Window {
    RutaNative?: any;
    __onRutaNativeLocation?: (lat: number, lng: number) => void;
  }
}

type AppMode = "passenger" | "driver";
type TripStatus = "idle" | "searching" | "assigned" | "arriving" | "in_progress" | "completed";
type MapPickTarget = "destination" | "origin";

interface LatLng {
  lat: number;
  lng: number;
}

interface PlaceOption {
  name: string;
  subtitle: string;
  coords: LatLng;
}

interface RouteResult {
  distanceKm: number;
  durationMin: number;
  fareMxn: number;
  points: LatLng[];
  source: "osrm" | "local";
}

interface ChatMessage {
  id: string;
  sender: "passenger" | "driver" | "system";
  text: string;
  time: string;
}

interface DriverProfile {
  name: string;
  vehicle: string;
  plates: string;
  ine: string;
}

interface DriverRideRequest {
  id: string;
  passengerName: string;
  originLabel: string;
  destinationLabel: string;
  origin: LatLng;
  destination: LatLng;
  distanceKm: number;
  fareMxn: number;
  pin: string;
}

interface EarningsRecord {
  id: string;
  route: string;
  fareMxn: number;
  time: string;
}

interface LeafletLayer {
  addTo: (map: LeafletMap) => LeafletLayer;
  remove: () => void;
}

interface LeafletMarker extends LeafletLayer {
  setLatLng: (latlng: [number, number]) => void;
  bindPopup: (html: string) => LeafletMarker;
}

interface LeafletMap {
  setView: (center: [number, number], zoom: number) => LeafletMap;
  fitBounds: (bounds: [[number, number], [number, number]], opts?: { padding: [number, number] }) => void;
  on: (event: string, handler: (e: { latlng: LatLng }) => void) => void;
  off: (event: string) => void;
  remove: () => void;
}

interface LeafletGlobal {
  map: (el: HTMLElement, opts?: { zoomControl?: boolean }) => LeafletMap;
  tileLayer: (url: string, opts?: { attribution?: string; maxZoom?: number }) => LeafletLayer;
  marker: (latlng: [number, number], opts?: { icon?: unknown }) => LeafletMarker;
  divIcon: (opts: { className?: string; html: string; iconSize?: [number, number]; iconAnchor?: [number, number] }) => unknown;
  polyline: (latlngs: [number, number][], opts?: { color?: string; weight?: number; opacity?: number; dashArray?: string }) => LeafletLayer;
}

const PUEBLA_CENTER: LatLng = { lat: 19.0436, lng: -98.1981 };
const RATE_PER_KM = 15;
const MIN_FARE_MXN = 30;
const ARCGIS_TILES =
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}";
const DRIVER_STORAGE_KEY = "ruta_driver_profile_v27";
const EARNINGS_STORAGE_KEY = "ruta_driver_earnings_v27";

const PUEBLA_PLACES: PlaceOption[] = [
  { name: "Zócalo de Puebla", subtitle: "Centro Histórico, Puebla", coords: { lat: 19.0436, lng: -98.1981 } },
  { name: "Angelópolis", subtitle: "Blvd. del Niño Poblano 2510", coords: { lat: 19.0315, lng: -98.2329 } },
  { name: "CAPU", subtitle: "Central de Autobuses de Puebla", coords: { lat: 19.0752, lng: -98.2036 } },
  { name: "BUAP Ciudad Universitaria", subtitle: "Av. San Claudio, Puebla", coords: { lat: 19.0005, lng: -98.2016 } },
  { name: "Cholula Centro", subtitle: "San Pedro Cholula, Pue.", coords: { lat: 19.0631, lng: -98.3069 } },
  { name: "Paseo Bravo", subtitle: "Av. Juárez y 11 Sur, Puebla", coords: { lat: 19.0458, lng: -98.2067 } },
];

const INITIAL_DRIVER_REQUESTS: DriverRideRequest[] = [
  {
    id: "req-1",
    passengerName: "Valeria M.",
    originLabel: "Paseo Bravo",
    destinationLabel: "Angelópolis",
    origin: { lat: 19.0458, lng: -98.2067 },
    destination: { lat: 19.0315, lng: -98.2329 },
    distanceKm: 4.2,
    fareMxn: 63,
    pin: "4829",
  },
  {
    id: "req-2",
    passengerName: "Carlos R.",
    originLabel: "Zócalo de Puebla",
    destinationLabel: "CAPU",
    origin: { lat: 19.0436, lng: -98.1981 },
    destination: { lat: 19.0752, lng: -98.2036 },
    distanceKm: 4.8,
    fareMxn: 72,
    pin: "7315",
  },
];

function getLeaflet(): LeafletGlobal | undefined {
  return (window as unknown as { L?: LeafletGlobal }).L;
}

function haversineKm(a: LatLng, b: LatLng): number {
  const toRad = (deg: number): number => (deg * Math.PI) / 180;
  const r = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const c =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return r * 2 * Math.atan2(Math.sqrt(c), Math.sqrt(1 - c));
}

function calculateFare(distanceKm: number): number {
  return Math.max(MIN_FARE_MXN, Math.round(distanceKm * RATE_PER_KM));
}

function interpolatePoints(a: LatLng, b: LatLng, steps: number): LatLng[] {
  const pts: LatLng[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    pts.push({
      lat: a.lat + (b.lat - a.lat) * t,
      lng: a.lng + (b.lng - a.lng) * t,
    });
  }
  return pts;
}

function buildLocalRoute(origin: LatLng, dest: LatLng): RouteResult {
  const straight = haversineKm(origin, dest);
  const distanceKm = Math.max(0.4, Number((straight * 1.25).toFixed(2)));
  const durationMin = Math.max(3, Math.round((distanceKm / 28) * 60));
  return {
    distanceKm,
    durationMin,
    fareMxn: calculateFare(distanceKm),
    points: interpolatePoints(origin, dest, 18),
    source: "local",
  };
}

async function fetchOsrmRoute(origin: LatLng, dest: LatLng): Promise<RouteResult> {
  const url = `https://router.project-osrm.org/route/v1/driving/${origin.lng},${origin.lat};${dest.lng},${dest.lat}?overview=full&geometries=geojson`;
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);
    const res = await fetch(url, { signal: controller.signal });
    window.clearTimeout(timer);
    if (!res.ok) {
      return buildLocalRoute(origin, dest);
    }
    const data = (await res.json()) as {
      routes?: Array<{
        distance?: number;
        duration?: number;
        geometry?: { coordinates?: [number, number][] };
      }>;
    };
    const best = data.routes?.[0];
    if (!best || typeof best.distance !== "number" || !best.geometry?.coordinates?.length) {
      return buildLocalRoute(origin, dest);
    }
    const distanceKm = Math.max(0.4, Number((best.distance / 1000).toFixed(2)));
    const durationMin = Math.max(2, Math.round((best.duration ?? distanceKm * 120) / 60));
    const points = best.geometry.coordinates.map(([lng, lat]) => ({ lat, lng }));
    return {
      distanceKm,
      durationMin,
      fareMxn: calculateFare(distanceKm),
      points,
      source: "osrm",
    };
  } catch {
    return buildLocalRoute(origin, dest);
  }
}

function generatePin(): string {
  return String(Math.floor(1000 + Math.random() * 9000));
}

function nowTime(): string {
  return new Date().toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" });
}

function buildGoogleMapsUrl(origin: LatLng, dest: LatLng): string {
  return `https://www.google.com/maps/dir/?api=1&origin=${origin.lat.toFixed(6)},${origin.lng.toFixed(6)}&destination=${dest.lat.toFixed(6)},${dest.lng.toFixed(6)}&travelmode=driving`;
}
const App: React.FC = () => {
  const [mode, setMode] = useState<AppMode>("passenger");

  const [origin, setOrigin] = useState<LatLng>(PUEBLA_CENTER);
  const [originLabel, setOriginLabel] = useState<string>("Centro de Puebla");
  const [destination, setDestination] = useState<LatLng | null>(null);
  const [destinationLabel, setDestinationLabel] = useState<string>("");
  const [mapPickTarget, setMapPickTarget] = useState<MapPickTarget>("destination");

  const [gpsStatus, setGpsStatus] = useState<"detecting" | "ready" | "fallback">("detecting");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [searchResults, setSearchResults] = useState<PlaceOption[]>([]);
  const [searchingPlace, setSearchingPlace] = useState<boolean>(false);

  const [routeInfo, setRouteInfo] = useState<RouteResult | null>(null);
  const [routeLoading, setRouteLoading] = useState<boolean>(false);

  const [tripStatus, setTripStatus] = useState<TripStatus>("idle");
  const [securityPin, setSecurityPin] = useState<string>("");
  const [unitCoords, setUnitCoords] = useState<LatLng | null>(null);
  const [liveEtaMin, setLiveEtaMin] = useState<number>(0);

  const [chatOpen, setChatOpen] = useState<boolean>(false);
  const [chatInput, setChatInput] = useState<string>("");
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [sosOpen, setSosOpen] = useState<boolean>(false);

  const [driverProfile, setDriverProfile] = useState<DriverProfile>(() => {
    try {
      const raw = window.localStorage.getItem(DRIVER_STORAGE_KEY);
      if (raw) {
        return JSON.parse(raw) as DriverProfile;
      }
    } catch {
      // ignore storage errors
    }
    return { name: "", vehicle: "", plates: "", ine: "" };
  });
  const [driverForm, setDriverForm] = useState<DriverProfile>(driverProfile);
  const [driverRegistered, setDriverRegistered] = useState<boolean>(() => {
    return Boolean(driverProfile.name && driverProfile.vehicle && driverProfile.plates && driverProfile.ine);
  });
  const [driverOnline, setDriverOnline] = useState<boolean>(true);
  const [driverRequests, setDriverRequests] = useState<DriverRideRequest[]>(INITIAL_DRIVER_REQUESTS);
  const [activeDriverRide, setActiveDriverRide] = useState<DriverRideRequest | null>(null);
  const [earnings, setEarnings] = useState<EarningsRecord[]>(() => {
    try {
      const raw = window.localStorage.getItem(EARNINGS_STORAGE_KEY);
      if (raw) {
        return JSON.parse(raw) as EarningsRecord[];
      }
    } catch {
      // ignore storage errors
    }
    return [
      { id: "e-1", route: "Zócalo → Angelópolis", fareMxn: 78, time: "09:15" },
      { id: "e-2", route: "BUAP → Paseo Bravo", fareMxn: 84, time: "11:40" },
    ];
  });

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const originMarkerRef = useRef<LeafletMarker | null>(null);
  const destMarkerRef = useRef<LeafletMarker | null>(null);
  const unitMarkerRef = useRef<LeafletMarker | null>(null);
  const routeLineRef = useRef<LeafletLayer | null>(null);

  const requestRealGps = (): void => {
    if (!navigator.geolocation) {
      setGpsStatus("fallback");
      return;
    }
    setGpsStatus("detecting");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next: LatLng = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        };
        setOrigin(next);
        void reverseGeocodeOrigin(next.lat, next.lng);
        setGpsStatus("ready");
        if (mapRef.current) {
          mapRef.current.setView([next.lat, next.lng], 15);
        }
      },
      () => {
        setGpsStatus("fallback");
        setOrigin(PUEBLA_CENTER);
        setOriginLabel("Puebla Centro (19.0436, -98.1981)");
      },
      { enableHighAccuracy: false, timeout: 4000, maximumAge: 60000 }
    );
  };
  async function reverseGeocodeOrigin(lat: number, lng: number) { try { const res = await fetch(`https://photon.komoot.io/reverse?lon=${lng}&lat=${lat}`); if (!res.ok) throw new Error(); const data = await res.json(); const p = data?.features?.[0]?.properties; const txt = p ? [p.street || p.name, p.housenumber, p.city || p.locality].filter(Boolean).join(", ") : ""; setOriginLabel(txt || `${lat.toFixed(5)}, ${lng.toFixed(5)}`); } catch { setOriginLabel(`${lat.toFixed(5)}, ${lng.toFixed(5)}`); } }
    useEffect(() => { window.__onRutaNativeLocation = (lat: number, lng: number) => { const next: LatLng = { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) }; setOrigin(next); void reverseGeocodeOrigin(next.lat, next.lng); setGpsStatus("ready"); if (mapRef.current) { mapRef.current.setView([next.lat, next.lng], 15); } }; if (!("geolocation" in navigator)) return () => { delete window.__onRutaNativeLocation; }; const wid = navigator.geolocation.watchPosition((pos) => { const next: LatLng = { lat: Number(pos.coords.latitude.toFixed(6)), lng: Number(pos.coords.longitude.toFixed(6)) }; setOrigin(next); void reverseGeocodeOrigin(next.lat, next.lng); setGpsStatus("ready"); }, () => {}, { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 }); return () => { navigator.geolocation.clearWatch(wid); delete window.__onRutaNativeLocation; }; }, []);
  
  useEffect(() => {
    requestRealGps();
  }, []);

  useEffect(() => {
    const L = getLeaflet();
    if (!L || !mapContainerRef.current || mapRef.current) {
      return;
    }
    const map = L.map(mapContainerRef.current, { zoomControl: false, attributionControl: false }).setView(
      [PUEBLA_CENTER.lat, PUEBLA_CENTER.lng],
      14
    );
    L.tileLayer(ARCGIS_TILES, {
      attribution: "ArcGIS World Street Map",
      maxZoom: 19,
    }).addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }
    map.off("click");
    map.on("click", (e) => {
      if (mode !== "passenger") {
        return;
      }
      if (tripStatus !== "idle" && tripStatus !== "completed") {
        return;
      }
      const picked: LatLng = {
        lat: Number(e.latlng.lat.toFixed(5)),
        lng: Number(e.latlng.lng.toFixed(5)),
      };
      if (mapPickTarget === "origin") {
        setOrigin(picked);
        setOriginLabel(`Punto en mapa (${picked.lat.toFixed(4)}, ${picked.lng.toFixed(4)})`);
        setMapPickTarget("destination");
      } else {
        setDestination(picked);
        const label = `Destino en mapa (${picked.lat.toFixed(4)}, ${picked.lng.toFixed(4)})`;
        setDestinationLabel(label);
        setSearchQuery(label);
        setSearchResults([]);
      }
    });
  }, [mode, tripStatus, mapPickTarget]);

  useEffect(() => {
    if (!destination) {
      setRouteInfo(null);
      return;
    }
    let cancelled = false;
    setRouteLoading(true);
    fetchOsrmRoute(origin, destination).then((result) => {
      if (!cancelled) {
        setRouteInfo(result);
        setRouteLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [origin, destination]);

  useEffect(() => {
    const L = getLeaflet();
    const map = mapRef.current;
    if (!L || !map) {
      return;
    }

    if (originMarkerRef.current) {
      originMarkerRef.current.remove();
      originMarkerRef.current = null;
    }
    const originIcon = L.divIcon({
      className: "ruta-pin-wrap",
      html: `<div class="ruta-pin ruta-pin-origin"><span></span></div>`,
      iconSize: [22, 22],
      iconAnchor: [11, 11],
    });
    originMarkerRef.current = L.marker([origin.lat, origin.lng], { icon: originIcon })
      .bindPopup(`Origen: ${originLabel}`)
      .addTo(map) as LeafletMarker;

    if (destMarkerRef.current) {
      destMarkerRef.current.remove();
      destMarkerRef.current = null;
    }
    if (destination) {
      const destIcon = L.divIcon({
        className: "ruta-pin-wrap",
        html: `<div class="ruta-pin ruta-pin-dest"><span></span></div>`,
        iconSize: [22, 22],
        iconAnchor: [11, 11],
      });
      destMarkerRef.current = L.marker([destination.lat, destination.lng], { icon: destIcon })
        .bindPopup(`Destino: ${destinationLabel || "Seleccionado"}`)
        .addTo(map) as LeafletMarker;
    }

    if (routeLineRef.current) {
      routeLineRef.current.remove();
      routeLineRef.current = null;
    }
    if (routeInfo && routeInfo.points.length > 1) {
      const latlngs: [number, number][] = routeInfo.points.map((p) => [p.lat, p.lng]);
      routeLineRef.current = L.polyline(latlngs, {
        color: "#111827",
        weight: 5,
        opacity: 0.9,
      }).addTo(map);
      if (destination && tripStatus === "idle") {
        map.fitBounds(
          [
            [origin.lat, origin.lng],
            [destination.lat, destination.lng],
          ],
          { padding: [60, 60] }
        );
      }
    }
  }, [origin, originLabel, destination, destinationLabel, routeInfo, tripStatus]);

  useEffect(() => {
    const L = getLeaflet();
    const map = mapRef.current;
    if (!L || !map) {
      return;
    }
    if (!unitCoords) {
      if (unitMarkerRef.current) {
        unitMarkerRef.current.remove();
        unitMarkerRef.current = null;
      }
      return;
    }
    if (!unitMarkerRef.current) {
      const taxiIcon = L.divIcon({
        className: "ruta-pin-wrap",
        html: `<div class="ruta-taxi-marker">🚕</div>`,
        iconSize: [34, 34],
        iconAnchor: [17, 17],
      });
      unitMarkerRef.current = L.marker([unitCoords.lat, unitCoords.lng], { icon: taxiIcon })
        .bindPopup("Unidad en camino")
        .addTo(map) as LeafletMarker;
    } else {
      unitMarkerRef.current.setLatLng([unitCoords.lat, unitCoords.lng]);
    }
  }, [unitCoords]);

  useEffect(() => {
    if (tripStatus !== "arriving" && tripStatus !== "in_progress") {
      return;
    }
    const path =
      tripStatus === "arriving"
        ? interpolatePoints(
            { lat: origin.lat + 0.008, lng: origin.lng - 0.007 },
            origin,
            10
          )
        : routeInfo?.points ?? (destination ? interpolatePoints(origin, destination, 14) : []);

    if (path.length === 0) {
      return;
    }
    let idx = 0;
    setUnitCoords(path[0]);
    setLiveEtaMin(tripStatus === "arriving" ? 4 : routeInfo?.durationMin ?? 8);

    const timer = window.setInterval(() => {
      idx += 1;
      if (idx >= path.length) {
        window.clearInterval(timer);
        if (tripStatus === "arriving") {
          setTripStatus("in_progress");
          setChatMessages((prev) => [
            ...prev,
            {
              id: `sys-${Date.now()}`,
              sender: "system",
              text: "Tu unidad llegó al punto de recogida. Verifica el PIN de seguridad e inicia el viaje.",
              time: nowTime(),
            },
          ]);
        } else {
          setTripStatus("completed");
          setLiveEtaMin(0);
          setChatMessages((prev) => [
            ...prev,
            {
              id: `sys-${Date.now()}`,
              sender: "system",
              text: "Has llegado a tu destino. ¡Gracias por viajar con RUTA!",
              time: nowTime(),
            },
          ]);
        }
        return;
      }
      setUnitCoords(path[idx]);
      const progress = idx / path.length;
      const baseMin = tripStatus === "arriving" ? 4 : routeInfo?.durationMin ?? 8;
      setLiveEtaMin(Math.max(1, Math.ceil(baseMin * (1 - progress))));
    }, 1400);

    return () => window.clearInterval(timer);
  }, [tripStatus, origin, destination, routeInfo]);

  const handleSearchSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults(PUEBLA_PLACES);
      return;
    }
    const localMatches = PUEBLA_PLACES.filter(
      (p) =>
        p.name.toLowerCase().includes(q.toLowerCase()) ||
        p.subtitle.toLowerCase().includes(q.toLowerCase())
    );
    setSearchingPlace(true);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(
          `${q}, Puebla, Mexico`
        )}&limit=4`
      );
      if (res.ok) {
        const items = (await res.json()) as Array<{
          display_name: string;
          lat: string;
          lon: string;
        }>;
        const remote: PlaceOption[] = items.map((item) => {
          const parts = item.display_name.split(",");
          return {
            name: parts[0]?.trim() || q,
            subtitle: parts.slice(1, 3).join(",").trim() || "Puebla, México",
            coords: { lat: Number(item.lat), lng: Number(item.lon) },
          };
        });
        const merged = [...localMatches, ...remote].slice(0, 6);
        setSearchResults(merged.length > 0 ? merged : PUEBLA_PLACES.slice(0, 4));
      } else {
        setSearchResults(localMatches.length > 0 ? localMatches : PUEBLA_PLACES.slice(0, 4));
      }
    } catch {
      setSearchResults(localMatches.length > 0 ? localMatches : PUEBLA_PLACES.slice(0, 4));
    } finally {
      setSearchingPlace(false);
    }
  };

  const handleSelectPlace = (place: PlaceOption): void => {
    setDestination(place.coords);
    setDestinationLabel(place.name);
    setSearchQuery(place.name);
    setSearchResults([]);
  };

  const handleRequestTaxi = (): void => {
    if (!destination || !routeInfo) {
      return;
    }
    const pin = generatePin();
    setSecurityPin(pin);
    setTripStatus("searching");
    setChatMessages([
      {
        id: `sys-${Date.now()}`,
        sender: "system",
        text: `Buscando unidad cercana. Tu PIN de seguridad es ${pin}.`,
        time: nowTime(),
      },
    ]);
    window.setTimeout(() => {
      setTripStatus("arriving");
      setChatMessages((prev) => [
        ...prev,
        {
          id: `drv-${Date.now()}`,
          sender: "driver",
          text: "¡Hola! Soy Luis en un Nissan Versa Blanco (UBA-412-P). Voy en camino.",
          time: nowTime(),
        },
      ]);
    }, 1500);
  };

  const handleCancelTrip = (): void => {
    setTripStatus("idle");
    setUnitCoords(null);
    setSecurityPin("");
    setLiveEtaMin(0);
    setChatOpen(false);
    setChatMessages([]);
  };

  const handleSendChat = (customText?: string): void => {
    const text = (customText ?? chatInput).trim();
    if (!text) {
      return;
    }
    setChatMessages((prev) => [
      ...prev,
      { id: `pas-${Date.now()}`, sender: "passenger", text, time: nowTime() },
    ]);
    if (!customText) {
      setChatInput("");
    }
    window.setTimeout(() => {
      setChatMessages((prev) => [
        ...prev,
        {
          id: `drv-${Date.now()}`,
          sender: "driver",
          text: "Recibido, sigo atento a tu ubicación.",
          time: nowTime(),
        },
      ]);
    }, 900);
  };

  const handleSaveDriver = (e: React.FormEvent): void => {
    e.preventDefault();
    const cleaned: DriverProfile = {
      name: driverForm.name.trim(),
      vehicle: driverForm.vehicle.trim(),
      plates: driverForm.plates.trim().toUpperCase(),
      ine: driverForm.ine.trim().toUpperCase(),
    };
    if (!cleaned.name || !cleaned.vehicle || !cleaned.plates || !cleaned.ine) {
      return;
    }
    setDriverProfile(cleaned);
    setDriverRegistered(true);
    try {
      window.localStorage.setItem(DRIVER_STORAGE_KEY, JSON.stringify(cleaned));
    } catch {
      // ignore storage errors
    }
  };

  const handleAcceptDriverRide = (req: DriverRideRequest): void => {
    setActiveDriverRide(req);
    setDriverRequests((prev) => prev.filter((item) => item.id !== req.id));
  };

  const handleCompleteDriverRide = (): void => {
    if (!activeDriverRide) {
      return;
    }
    const record: EarningsRecord = {
      id: `earn-${Date.now()}`,
      route: `${activeDriverRide.originLabel} → ${activeDriverRide.destinationLabel}`,
      fareMxn: activeDriverRide.fareMxn,
      time: nowTime(),
    };
    const nextEarnings = [record, ...earnings];
    setEarnings(nextEarnings);
    setActiveDriverRide(null);
    try {
      window.localStorage.setItem(EARNINGS_STORAGE_KEY, JSON.stringify(nextEarnings));
    } catch {
      // ignore storage errors
    }
  };

  const totalEarningsMxn = earnings.reduce((acc, item) => acc + item.fareMxn, 0);
  const googleMapsPassengerUrl = destination
    ? buildGoogleMapsUrl(origin, destination)
    : `https://www.google.com/maps?q=${origin.lat.toFixed(6)},${origin.lng.toFixed(6)}`;

  return (
    <div className="ruta-shell">
      <style>{APP_STYLES}</style>

      

      <main className="ruta-main">
        <div className="ruta-map-wrap">
          <div ref={mapContainerRef} className="ruta-map" />
          <button
            type="button"
            className="ruta-gps-btn"
            onClick={requestRealGps}
            title="Centrar en mi ubicación GPS"
          >
            ◎ GPS
          </button>
        </div>

        {mode === "passenger" ? (
          <section className="ruta-sheet">
            <div className="ruta-sheet-handle" />
            <nav className="ruta-mode-switch" aria-label="Modo de aplicación">
              <button type="button" className={mode === "passenger" ? "active" : ""} onClick={() => setMode("passenger")}>Pedir taxi</button>
              <button type="button" className={mode === "driver" ? "active" : ""} onClick={() => setMode("driver")}>Conductor</button>
            </nav>
            {(tripStatus === "idle" || tripStatus === "completed") && (
              <>
                <div className="ruta-origin-field">
                  <label htmlFor="ruta-origin-input">Punto de partida</label>
                  <input id="ruta-origin-input" type="text" value={originLabel} readOnly aria-label="Punto de partida" />
                </div>
                <form onSubmit={handleSearchSubmit} className="ruta-search-row">
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="¿A dónde vamos?"
                    aria-label="¿A dónde vamos?"
                  />
                  <button type="submit" disabled={searchingPlace}>
                    {searchingPlace ? "..." : "Ir"}
                  </button>
                </form>

                <div className="ruta-pick-bar">
                  <span>Origen: {originLabel}</span>
                  <button
                    type="button"
                    className={mapPickTarget === "origin" ? "active" : ""}
                    onClick={() =>
                      setMapPickTarget((prev) => (prev === "origin" ? "destination" : "origin"))
                    }
                  >
                    {mapPickTarget === "origin" ? "Toca mapa: Origen" : "Toca mapa: Destino"}
                  </button>
                </div>

                {searchResults.length > 0 ? (
                  <div className="ruta-results">
                    {searchResults.map((place) => (
                      <button
                        type="button"
                        key={`${place.name}-${place.coords.lat}`}
                        className="ruta-result-item"
                        onClick={() => handleSelectPlace(place)}
                      >
                        <strong>{place.name}</strong>
                        <span>{place.subtitle}</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  null
                )}

                {destination && (
                  <div className="ruta-quote-card">
                    <div className="ruta-quote-top">
                      <div>
                        <strong>Taxi RUTA</strong>
                        <p>
                          {routeLoading
                            ? "Calculando ruta..."
                            : `${routeInfo?.distanceKm ?? 0} km · ${
                                routeInfo?.durationMin ?? 0
                              } min (${routeInfo?.source === "osrm" ? "OSRM" : "Local"})`}
                        </p>
                      </div>
                      <div className="ruta-fare">
                        ${routeInfo?.fareMxn ?? MIN_FARE_MXN} MXN
                      </div>
                    </div>
                    <small className="ruta-tariff-note">
                      Tarifa: $15 MXN/km · Mínimo $30 MXN
                    </small>
                    <div className="ruta-actions-row">
                      <button
                        type="button"
                        className="ruta-primary-btn"
                        disabled={routeLoading || !routeInfo}
                        onClick={handleRequestTaxi}
                      >
                        Pedir taxi ahora
                      </button>
                      <a
                        className="ruta-maps-link"
                        href={googleMapsPassengerUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Google Maps
                      </a>
                    </div>
                  </div>
                )}
              </>
            )}

            {(tripStatus === "searching" ||
              tripStatus === "assigned" ||
              tripStatus === "arriving" ||
              tripStatus === "in_progress") && (
              <div className="ruta-trip-card">
                <div className="ruta-sheet-handle" />
                <div className="ruta-trip-head">
                  <div>
                    <span className="ruta-badge">
                      {tripStatus === "searching"
                        ? "Buscando unidad..."
                        : tripStatus === "arriving"
                        ? `Unidad en camino · ${liveEtaMin} min`
                        : `En viaje · ${liveEtaMin} min`}
                    </span>
                    <h3>Luis Hernández · Nissan Versa</h3>
                    <p>Placas UBA-412-P · ★ 4.9</p>
                  </div>
                  <div className="ruta-pin-box">
                    <small>PIN</small>
                    <strong>{securityPin}</strong>
                  </div>
                </div>

                <div className="ruta-trip-meta">
                  <span>Destino: {destinationLabel}</span>
                  <strong>${routeInfo?.fareMxn ?? MIN_FARE_MXN} MXN</strong>
                </div>

                <div className="ruta-actions-row">
                  <button
                    type="button"
                    className="ruta-secondary-btn"
                    onClick={() => setChatOpen((prev) => !prev)}
                  >
                    Chat del viaje ({chatMessages.length})
                  </button>
                  <a
                    className="ruta-maps-link"
                    href={googleMapsPassengerUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Google Maps
                  </a>
                  <button
                    type="button"
                    className="ruta-danger-btn"
                    onClick={() => setSosOpen(true)}
                  >
                    SOS 911
                  </button>
                </div>

                {chatOpen && (
                  <div className="ruta-chat-box">
                    <div className="ruta-chat-list">
                      {chatMessages.map((msg) => (
                        <div key={msg.id} className={`ruta-chat-msg ${msg.sender}`}>
                          <span>{msg.text}</span>
                          <small>{msg.time}</small>
                        </div>
                      ))}
                    </div>
                    <div className="ruta-chat-quick">
                      {["Ya voy bajando", "Estoy afuera", "Gracias"].map((q) => (
                        <button type="button" key={q} onClick={() => handleSendChat(q)}>
                          {q}
                        </button>
                      ))}
                    </div>
                    <div className="ruta-chat-input-row">
                      <input
                        type="text"
                        value={chatInput}
                        onChange={(e) => setChatInput(e.target.value)}
                        placeholder="Escribe al conductor..."
                      />
                      <button type="button" onClick={() => handleSendChat()}>
                        Enviar
                      </button>
                    </div>
                  </div>
                )}

                <button type="button" className="ruta-cancel-link" onClick={handleCancelTrip}>
                  Cancelar viaje
                </button>
              </div>
            )}
          </section>
        ) : (
          <section className="ruta-sheet ruta-driver-sheet">
          <div className="ruta-sheet-handle" />
          <nav className="ruta-mode-switch" aria-label="Modo de aplicación">
            <button type="button" className={mode === "passenger" ? "active" : ""} onClick={() => setMode("passenger")}>Pedir taxi</button>
            <button type="button" className={mode === "driver" ? "active" : ""} onClick={() => setMode("driver")}>Conductor</button>
          </nav>
            {false && !driverRegistered ? (
              <form className="ruta-driver-form" onSubmit={handleSaveDriver}>
                <h3>Registro de Conductor</h3>
                <p>Completa tus datos para recibir viajes en Puebla.</p>
                <input
                  type="text"
                  required
                  placeholder="Nombre completo"
                  value={driverForm.name}
                  onChange={(e) => setDriverForm({ ...driverForm, name: e.target.value })}
                />
                <input
                  type="text"
                  required
                  placeholder="Vehículo (ej. Nissan Versa Blanco)"
                  value={driverForm.vehicle}
                  onChange={(e) => setDriverForm({ ...driverForm, vehicle: e.target.value })}
                />
                <div className="ruta-two-cols">
                  <input
                    type="text"
                    required
                    placeholder="Placas (UBA-123-P)"
                    value={driverForm.plates}
                    onChange={(e) => setDriverForm({ ...driverForm, plates: e.target.value })}
                  />
                  <input
                    type="text"
                    required
                    placeholder="Folio INE"
                    value={driverForm.ine}
                    onChange={(e) => setDriverForm({ ...driverForm, ine: e.target.value })}
                  />
                </div>
                <button type="submit" className="ruta-primary-btn">
                  Guardar registro
                </button>
              </form>
            ) : (
              <div className="ruta-driver-panel">
                <div className="ruta-driver-head">
                  <div>
                    <strong>{driverProfile.name}</strong>
                    <p>
                      {driverProfile.vehicle} · {driverProfile.plates} · INE {driverProfile.ine}
                    </p>
                  </div>
                  <button
                    type="button"
                    className={`ruta-online-btn ${driverOnline ? "on" : ""}`}
                    onClick={() => setDriverOnline((prev) => !prev)}
                  >
                    {driverOnline ? "Conectado" : "Desconectado"}
                  </button>
                </div>

                <div className="ruta-earnings-card">
                  <div>
                    <small>Ganancias del día</small>
                    <strong>${totalEarningsMxn} MXN</strong>
                  </div>
                  <div className="ruta-earnings-count">
                    <small>Viajes hoy</small>
                    <strong>{earnings.length}</strong>
                  </div>
                  <button
                    type="button"
                    className="ruta-edit-driver"
                    onClick={() => setDriverRegistered(false)}
                  >
                    Editar datos
                  </button>
                </div>

                {activeDriverRide ? (
                  <div className="ruta-active-ride">
                    <div className="ruta-quote-top">
                      <div>
                        <strong>Pasajero: {activeDriverRide.passengerName}</strong>
                        <p>
                          {activeDriverRide.originLabel} → {activeDriverRide.destinationLabel}
                        </p>
                      </div>
                      <div className="ruta-fare">${activeDriverRide.fareMxn} MXN</div>
                    </div>
                    <p className="ruta-tariff-note">
                      PIN del pasajero: <strong>{activeDriverRide.pin}</strong> ·{" "}
                      {activeDriverRide.distanceKm} km
                    </p>
                    <div className="ruta-actions-row">
                      <a
                        className="ruta-maps-link"
                        href={buildGoogleMapsUrl(
                          activeDriverRide.origin,
                          activeDriverRide.destination
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Abrir en Google Maps
                      </a>
                      <button
                        type="button"
                        className="ruta-primary-btn"
                        onClick={handleCompleteDriverRide}
                      >
                        Finalizar viaje
                      </button>
                    </div>
                  </div>
                ) : driverOnline ? (
                  <div className="ruta-requests-list">
                    <h4>Solicitudes cercanas</h4>
                    {driverRequests.length === 0 ? (
                      <p className="ruta-empty-note">Esperando nuevas solicitudes en Puebla...</p>
                    ) : (
                      driverRequests.map((req) => (
                        <div key={req.id} className="ruta-request-item">
                          <div>
                            <strong>
                              {req.passengerName} · ${req.fareMxn} MXN
                            </strong>
                            <p>
                              {req.originLabel} → {req.destinationLabel} ({req.distanceKm} km)
                            </p>
                          </div>
                          <button
                            type="button"
                            className="ruta-primary-btn"
                            onClick={() => handleAcceptDriverRide(req)}
                          >
                            Aceptar
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                ) : (
                  <p className="ruta-empty-note">
                    Conéctate para recibir solicitudes de viaje en Puebla.
                  </p>
                )}
              </div>
            )}
          </section>
        )}
      </main>

      {sosOpen && (
        <div className="ruta-modal-backdrop" role="dialog" aria-modal="true">
          <div className="ruta-modal">
            <h3>Emergencia SOS 911</h3>
            <p>
              Ubicación actual: {origin.lat.toFixed(5)}, {origin.lng.toFixed(5)} (Puebla)
            </p>
            {securityPin && <p>PIN activo del viaje: {securityPin}</p>}
            <div className="ruta-actions-row">
              <a href="tel:911" className="ruta-danger-btn">
                Llamar al 911
              </a>
              <button
                type="button"
                className="ruta-secondary-btn"
                onClick={() => setSosOpen(false)}
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const APP_STYLES = `
  * { box-sizing: border-box; }
  html, body, #root { margin: 0; padding: 0; height: 100%; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0f172a; color: #111827; }
  .ruta-shell { max-width: 480px; margin: 0 auto; height: 100vh; display: flex; flex-direction: column; background: #f8fafc; position: relative; overflow: hidden; box-shadow: 0 0 30px rgba(0,0,0,0.35); }
  .ruta-topbar { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 12px; background: #111827; color: #fff; z-index: 20; }
  .ruta-brand { display: flex; align-items: center; gap: 8px; }
  .ruta-brand strong { display: block; font-size: 14px; line-height: 1.1; }
  .ruta-brand small { font-size: 11px; color: #9ca3af; }
  .ruta-logo { width: 30px; height: 30px; border-radius: 8px; background: #22c55e; color: #052e16; font-weight: 800; display: grid; place-items: center; }
  .ruta-mode-switch { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; background: #f1f5f9; padding: 4px; border-radius: 14px; margin-bottom: 12px; }
  .ruta-mode-switch button { border: 0; background: transparent; color: #475569; font-size: 15px; font-weight: 700; padding: 12px 14px; border-radius: 10px; cursor: pointer; }
  .ruta-mode-switch button.active { background: #111827; color: #fff; }
  .ruta-origin-field { display: flex; flex-direction: column; gap: 4px; margin-bottom: 10px; }
  .ruta-origin-field label { font-size: 11px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.03em; }
  .ruta-origin-field input { width: 100%; padding: 10px 12px; border-radius: 12px; border: 1px solid #cbd5e1; background: #f8fafc; color: #0f172a; font-size: 14px; font-weight: 600; }
  .ruta-sos-pill { border: 0; background: #dc2626; color: #fff; font-weight: 700; font-size: 11px; padding: 6px 9px; border-radius: 999px; cursor: pointer; }
  .ruta-main { flex: 1; display: flex; flex-direction: column; position: relative; min-height: 0; }
  .ruta-map-wrap { flex: 1; position: relative; min-height: 220px; }
  .ruta-map { width: 100%; height: 100%; }
  .ruta-gps-btn { position: absolute; right: 12px; bottom: 14px; z-index: 450; border: 0; background: #fff; color: #111827; font-weight: 700; font-size: 12px; padding: 8px 12px; border-radius: 999px; box-shadow: 0 2px 10px rgba(0,0,0,0.2); cursor: pointer; }
  .ruta-pin { width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center; border: 3px solid #fff; box-shadow: 0 2px 6px rgba(0,0,0,0.35); }
  .ruta-pin-origin { background: #22c55e; }
  .ruta-pin-dest { background: #111827; }
  .ruta-taxi-marker { width: 34px; height: 34px; border-radius: 50%; background: #facc15; display: grid; place-items: center; font-size: 18px; border: 2px solid #111827; box-shadow: 0 2px 8px rgba(0,0,0,0.35); }
  .ruta-sheet { background: #fff; border-top-left-radius: 20px; border-top-right-radius: 20px; padding: 10px 14px 16px; box-shadow: 0 -6px 24px rgba(0,0,0,0.12); max-height: 58%; overflow-y: auto; z-index: 15; }
  .ruta-sheet-handle { width: 38px; height: 4px; background: #d1d5db; border-radius: 999px; margin: 0 auto 10px; }
  .ruta-search-row { display: flex; gap: 8px; }
  .ruta-search-row input { flex: 1; padding: 11px 12px; border-radius: 12px; border: 1px solid #d1d5db; font-size: 14px; background: #f3f4f6; }
  .ruta-search-row button { border: 0; background: #111827; color: #fff; font-weight: 700; padding: 0 16px; border-radius: 12px; cursor: pointer; }
  .ruta-pick-bar { display: flex; justify-content: space-between; align-items: center; margin-top: 8px; font-size: 12px; color: #4b5563; gap: 8px; }
  .ruta-pick-bar button { border: 1px solid #d1d5db; background: #fff; color: #111827; border-radius: 8px; padding: 4px 8px; font-size: 11px; cursor: pointer; }
  .ruta-pick-bar button.active { background: #111827; color: #fff; border-color: #111827; }
  .ruta-chips { display: flex; gap: 6px; overflow-x: auto; padding: 10px 0 4px; }
  .ruta-chips button { white-space: nowrap; border: 1px solid #e5e7eb; background: #f9fafb; color: #111827; border-radius: 999px; padding: 6px 11px; font-size: 12px; cursor: pointer; }
  .ruta-results { display: flex; flex-direction: column; gap: 6px; margin-top: 8px; }
  .ruta-result-item { text-align: left; border: 1px solid #e5e7eb; background: #f9fafb; border-radius: 10px; padding: 8px 10px; cursor: pointer; }
  .ruta-result-item strong { display: block; font-size: 13px; }
  .ruta-result-item span { font-size: 11px; color: #6b7280; }
  .ruta-quote-card, .ruta-trip-card, .ruta-active-ride { margin-top: 10px; border: 1px solid #e5e7eb; border-radius: 14px; padding: 12px; background: #f9fafb; }
  .ruta-quote-top, .ruta-trip-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; }
  .ruta-quote-top p, .ruta-trip-head p { margin: 2px 0 0; font-size: 12px; color: #4b5563; }
  .ruta-trip-head h3 { margin: 4px 0 2px; font-size: 15px; }
  .ruta-fare { font-size: 18px; font-weight: 800; color: #111827; }
  .ruta-tariff-note { display: block; margin: 6px 0 10px; font-size: 11px; color: #6b7280; }
  .ruta-actions-row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
  .ruta-primary-btn { flex: 1; border: 0; background: #111827; color: #fff; font-weight: 700; font-size: 13px; padding: 10px 12px; border-radius: 10px; cursor: pointer; }
  .ruta-secondary-btn { border: 1px solid #d1d5db; background: #fff; color: #111827; font-weight: 600; font-size: 12px; padding: 9px 11px; border-radius: 10px; cursor: pointer; }
  .ruta-danger-btn { border: 0; background: #dc2626; color: #fff; font-weight: 700; font-size: 12px; padding: 9px 12px; border-radius: 10px; text-decoration: none; cursor: pointer; }
  .ruta-maps-link { border: 1px solid #2563eb; background: #eff6ff; color: #1d4ed8; font-weight: 600; font-size: 12px; padding: 9px 11px; border-radius: 10px; text-decoration: none; }
  .ruta-badge { display: inline-block; background: #dcfce7; color: #166534; font-size: 11px; font-weight: 700; padding: 3px 8px; border-radius: 999px; }
  .ruta-pin-box { background: #111827; color: #fff; border-radius: 10px; padding: 6px 10px; text-align: center; }
  .ruta-pin-box small { display: block; font-size: 10px; color: #9ca3af; }
  .ruta-pin-box strong { font-size: 16px; letter-spacing: 2px; }
  .ruta-trip-meta { display: flex; justify-content: space-between; font-size: 13px; margin: 10px 0; padding: 8px 0; border-top: 1px solid #e5e7eb; border-bottom: 1px solid #e5e7eb; }
  .ruta-chat-box { margin-top: 10px; border: 1px solid #e5e7eb; border-radius: 12px; background: #fff; padding: 8px; }
  .ruta-chat-list { max-height: 120px; overflow-y: auto; display: flex; flex-direction: column; gap: 6px; margin-bottom: 8px; }
  .ruta-chat-msg { font-size: 12px; padding: 6px 8px; border-radius: 8px; max-width: 85%; }
  .ruta-chat-msg.passenger { align-self: flex-end; background: #111827; color: #fff; }
  .ruta-chat-msg.driver { align-self: flex-start; background: #f3f4f6; color: #111827; }
  .ruta-chat-msg.system { align-self: center; background: #fef9c3; color: #854d0e; font-size: 11px; }
  .ruta-chat-msg small { display: block; font-size: 10px; opacity: 0.7; margin-top: 2px; }
  .ruta-chat-quick { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 6px; }
  .ruta-chat-quick button { border: 1px solid #e5e7eb; background: #f9fafb; border-radius: 999px; font-size: 11px; padding: 4px 8px; cursor: pointer; }
  .ruta-chat-input-row { display: flex; gap: 6px; }
  .ruta-chat-input-row input { flex: 1; padding: 7px 9px; border-radius: 8px; border: 1px solid #d1d5db; font-size: 12px; }
  .ruta-chat-input-row button { border: 0; background: #111827; color: #fff; border-radius: 8px; padding: 0 12px; font-size: 12px; cursor: pointer; }
  .ruta-cancel-link { margin-top: 10px; width: 100%; border: 0; background: transparent; color: #dc2626; font-size: 12px; font-weight: 600; cursor: pointer; }
  .ruta-driver-form { display: flex; flex-direction: column; gap: 8px; }
  .ruta-driver-form h3 { margin: 0; font-size: 16px; }
  .ruta-driver-form p { margin: 0 0 4px; font-size: 12px; color: #6b7280; }
  .ruta-driver-form input { padding: 10px; border-radius: 10px; border: 1px solid #d1d5db; font-size: 13px; }
  .ruta-two-cols { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .ruta-driver-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
  .ruta-driver-head p { margin: 2px 0 0; font-size: 11px; color: #6b7280; }
  .ruta-online-btn { border: 0; border-radius: 999px; padding: 7px 12px; font-size: 12px; font-weight: 700; background: #e5e7eb; color: #374151; cursor: pointer; }
  .ruta-online-btn.on { background: #22c55e; color: #052e16; }
  .ruta-earnings-card { margin-top: 10px; display: flex; align-items: center; justify-content: space-between; background: #111827; color: #fff; border-radius: 12px; padding: 10px 12px; }
  .ruta-earnings-card small { display: block; font-size: 11px; color: #9ca3af; }
  .ruta-earnings-card strong { font-size: 16px; }
  .ruta-edit-driver { border: 1px solid #4b5563; background: transparent; color: #fff; border-radius: 8px; padding: 5px 8px; font-size: 11px; cursor: pointer; }
  .ruta-requests-list h4 { margin: 10px 0 6px; font-size: 13px; }
  .ruta-request-item { display: flex; justify-content: space-between; align-items: center; gap: 8px; border: 1px solid #e5e7eb; border-radius: 10px; padding: 9px 10px; margin-bottom: 6px; background: #f9fafb; }
  .ruta-request-item p { margin: 2px 0 0; font-size: 11px; color: #6b7280; }
  .ruta-empty-note { font-size: 12px; color: #6b7280; margin: 12px 0 4px; text-align: center; }
  .ruta-modal-backdrop { position: absolute; inset: 0; background: rgba(0,0,0,0.55); z-index: 50; display: grid; place-items: center; padding: 16px; }
  .ruta-modal { background: #fff; border-radius: 16px; padding: 16px; width: 100%; max-width: 340px; }
  .ruta-modal h3 { margin: 0 0 6px; color: #dc2626; }
  .ruta-modal p { margin: 0 0 10px; font-size: 13px; color: #374151; }
`;

export default App;

