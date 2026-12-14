import { useEffect, useRef, useState } from "react";
import { AdminPanel } from "./AdminPanel";
import { AuthView } from "./AuthView";
import { Avatar, PhotoLightbox } from "./CameraBox";
import { PassengerView } from "./PassengerView";
import type { MapPoint } from "./PassengerView";
import { ProDriverView } from "./ProDriverView";
import { api, clearAccessToken, getAccessToken } from "./api";
import type { AuthenticatedUser } from "./api";
import { decodePolyline } from "./utils";

// Punto de operación inicial: San Bernabé Temoxtitla, Ocoyucan, Puebla
const INITIAL_ORIGIN: MapPoint = {
  lat: 18.9692,
  lng: -98.2481,
  label: "San Bernabé Temoxtitla, Ocoyucan, Puebla",
  accuracyMeters: null
};

const TILE_URL =
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}";

export function App() {
  const mapEl = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const layersRef = useRef<Record<string, any>>({});

  const [user, setUser] = useState<AuthenticatedUser | null>(null);
  const [booting, setBooting] = useState<boolean>(() => Boolean(getAccessToken()));
  const [sessionBanner, setSessionBanner] = useState("");

  const [origin, setOrigin] = useState<MapPoint>(INITIAL_ORIGIN);
  const [originReady, setOriginReady] = useState<boolean>(true);
  const [destination, setDestination] = useState<MapPoint | null>(null);
  const [activePolyline, setActivePolyline] = useState<string>("");
  const [peerLocation, setPeerLocation] = useState<{ lat: number; lng: number } | null>(null);

  const [zoomItem, setZoomItem] = useState<{
    src: string;
    title: string;
    expiresNote?: string;
  } | null>(null);
  const [toast, setToast] = useState<{ ic: string; t: string; b: string } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = (ic: string, t: string, b: string) => {
    setToast({ ic, t, b });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4200);
    try {
      window.RutaNative?.notify?.(t, b);
    } catch {
      // Ignore outside Android WebView
    }
  };

  const refreshAuthenticatedUser = async () => {
    const token = getAccessToken();
    if (!token) {
      setUser(null);
      setBooting(false);
      return;
    }
    try {
      const res = await api.getMe();
      setUser(res.user);
      setSessionBanner("");
    } catch {
      clearAccessToken();
      setUser(null);
    } finally {
      setBooting(false);
    }
  };

  useEffect(() => {
    void refreshAuthenticatedUser();

    const onUnauthorized = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      clearAccessToken();
      setUser(null);
      setActivePolyline("");
      setPeerLocation(null);
      setSessionBanner(detail?.message || "Tu sesión expiró. Inicia sesión nuevamente.");
    };

    window.addEventListener("ruta:unauthorized", onUnauthorized);
    return () => window.removeEventListener("ruta:unauthorized", onUnauthorized);
  }, []);

  const locateGps = () => {
    navigator.geolocation?.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const acc = pos.coords.accuracy;
        setOrigin({
          lat,
          lng,
          label: `Ubicación GPS (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
          accuracyMeters: Number.isFinite(acc) ? acc : null
        });
        setOriginReady(true);
        mapRef.current?.setView([lat, lng], 15);
      },
      () => {
        showToast(
          "📍",
          "GPS no disponible",
          "Selecciona manualmente tu punto de partida en el buscador o tocando el mapa."
        );
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 15000 }
    );
  };

  const showMap = Boolean(user && (user.role === "passenger" || user.role === "driver"));

  useEffect(() => {
    const L = (window as any).L;
    if (!L || !mapEl.current || !showMap) {
      if (mapRef.current && !showMap) {
        mapRef.current.remove();
        mapRef.current = null;
        layersRef.current = {};
      }
      return;
    }
    if (mapRef.current) return;

    const map = L.map(mapEl.current, {
      zoomControl: false,
      attributionControl: false
    }).setView([origin.lat, origin.lng], 15);

    L.tileLayer(TILE_URL, { maxZoom: 19 }).addTo(map);

    map.on("click", (e: any) => {
      if (user?.role === "passenger") {
        const lat = Number(e.latlng.lat);
        const lng = Number(e.latlng.lng);
        setDestination({
          lat,
          lng,
          label: `Punto seleccionado (${lat.toFixed(5)}, ${lng.toFixed(5)})`
        });
      }
    });

    mapRef.current = map;
    locateGps();

    window.__onRutaNativeLocation = (lat: number, lng: number, accuracyMeters?: number) => {
      setOrigin((prev) => ({
        lat,
        lng,
        label:
          prev.label === INITIAL_ORIGIN.label
            ? `Ubicación GPS (${lat.toFixed(5)}, ${lng.toFixed(5)})`
            : prev.label,
        accuracyMeters:
          typeof accuracyMeters === "number" && accuracyMeters > 0
            ? accuracyMeters
            : prev.accuracyMeters
      }));
      setOriginReady(true);
    };

    return () => {
      map.remove();
      mapRef.current = null;
      layersRef.current = {};
    };
  }, [showMap, user?.role]);

  useEffect(() => {
    const L = (window as any).L;
    const map = mapRef.current;
    if (!L || !map || !showMap) return;

    const lyr = layersRef.current;
    if (lyr.origin) map.removeLayer(lyr.origin);
    lyr.origin = L.marker([origin.lat, origin.lng], {
      icon: L.divIcon({
        className: "",
        html: '<div class="pinOrig"></div>',
        iconSize: [20, 20],
        iconAnchor: [10, 10]
      })
    }).addTo(map);

    if (lyr.dest) {
      map.removeLayer(lyr.dest);
      lyr.dest = null;
    }
    if (destination) {
      lyr.dest = L.marker([destination.lat, destination.lng], {
        icon: L.divIcon({
          className: "",
          html: '<div class="pinDest"></div>',
          iconSize: [20, 20],
          iconAnchor: [10, 10]
        })
      }).addTo(map);
    }

    if (lyr.peer) {
      map.removeLayer(lyr.peer);
      lyr.peer = null;
    }
    if (peerLocation) {
      lyr.peer = L.circleMarker([peerLocation.lat, peerLocation.lng], {
        radius: 8,
        color: "#ffffff",
        weight: 2.5,
        fillColor: "#2563eb",
        fillOpacity: 1
      }).addTo(map);
    }

    ["polyOuter", "polyInner"].forEach((k) => {
      if (lyr[k]) {
        map.removeLayer(lyr[k]);
        lyr[k] = null;
      }
    });

    if (activePolyline) {
      const coords = decodePolyline(activePolyline);
      if (coords.length >= 2) {
        lyr.polyOuter = L.polyline(coords, {
          color: "#0f172a",
          weight: 6,
          opacity: 0.9
        }).addTo(map);
        lyr.polyInner = L.polyline(coords, {
          color: "#10b981",
          weight: 3,
          opacity: 1
        }).addTo(map);
        map.fitBounds(lyr.polyOuter.getBounds(), { padding: [24, 24] });
      }
    }
  }, [
    showMap,
    origin.lat,
    origin.lng,
    destination?.lat,
    destination?.lng,
    activePolyline,
    peerLocation?.lat,
    peerLocation?.lng
  ]);

  const handleLogout = () => {
    clearAccessToken();
    setUser(null);
    setDestination(null);
    setActivePolyline("");
    setPeerLocation(null);
  };

  return (
    <div className="appPage">
      <PhotoLightbox item={zoomItem} onClose={() => setZoomItem(null)} />

      {toast && (
        <div className="toastCard" role="status" aria-live="polite">
          <div className="toastIcon">{toast.ic}</div>
          <div className="toastText">
            <b>{toast.t}</b>
            <span>{toast.b}</span>
          </div>
          <button type="button" className="toastClose" onClick={() => setToast(null)}>
            ✕
          </button>
        </div>
      )}

      <header className={user ? "topBar" : "topBar guestMode"}>
        <div className="brandRow">
          {user ? (
            <Avatar name={user.fullName} size={38} />
          ) : (
            <div className="brandLogo">
              <svg
                viewBox="10 18 88 84"
                width="42"
                height="42"
                style={{ display: "block" }}
                aria-hidden="true"
              >
                <rect x="14" y="24" width="80" height="72" rx="20" fill="#0F172A" />
                <path
                  fill="#10B981"
                  d="M28,66 L36,44 C37.2,40.4 40.6,38 44.4,38 L63.6,38 C67.4,38 70.8,40.4 72,44 L80,66 L80,78 C80,80.2 78.2,82 76,82 L71,82 C68.8,82 67,80.2 67,78 L67,73 L41,73 L41,78 C41,80.2 39.2,82 37,82 L32,82 C29.8,82 28,80.2 28,78 Z"
                />
                <circle cx="40" cy="57" r="4.2" fill="#0F172A" />
                <circle cx="68" cy="57" r="4.2" fill="#0F172A" />
              </svg>
            </div>
          )}
          <div className="userMeta">
            <div className="userName">{user ? user.fullName : "RUTA Movilidad"}</div>
            {user && (
              <div className="userSub">
                {user.role === "admin"
                  ? "Administración · Sesión verificada"
                  : user.role === "driver"
                    ? `Conductor · ${user.phone}`
                    : `Pasajero · ${user.phone}`}
              </div>
            )}
          </div>
        </div>

        {user && (
          <button type="button" className="ghostBtn" onClick={handleLogout}>
            Cerrar sesión
          </button>
        )}
      </header>

      {booting ? (
        <div className="card" style={{ textAlign: "center", fontSize: 13.5, fontWeight: 700 }}>
          Validando sesión segura con RUTA…
        </div>
      ) : !user ? (
        <AuthView onAuthenticated={refreshAuthenticatedUser} sessionBanner={sessionBanner} />
      ) : user.role === "admin" ? (
        <AdminPanel
          onOpenSecurePreview={(src, title, expiresNote) =>
            setZoomItem({ src, title, expiresNote })
          }
          onToast={showToast}
        />
      ) : (
        <>
          <div className="mapCard">
            <div ref={mapEl} className="mapCanvas" />
            {user.role === "passenger" && (
              <div className="mapHintChip">Toca el mapa o busca tu destino</div>
            )}
            <button type="button" className="mapGpsChip" onClick={locateGps}>
              Mi GPS
            </button>
          </div>

          {user.role === "passenger" ? (
            <PassengerView
              user={user}
              origin={origin}
              originReady={originReady}
              onSetOrigin={(pt) => {
                setOrigin(pt);
                setOriginReady(true);
                mapRef.current?.setView([pt.lat, pt.lng], 16);
              }}
              onLocateGps={locateGps}
              destination={destination}
              onSetDestination={setDestination}
              onActivePolylineChange={setActivePolyline}
              onPeerLocationChange={setPeerLocation}
              onToast={showToast}
            />
          ) : (
            <ProDriverView
              user={user}
              onActivePolylineChange={setActivePolyline}
              onToast={showToast}
            />
          )}
        </>
      )}
    </div>
  );
}

export default App;
