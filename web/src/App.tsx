import { useEffect, useRef, useState } from "react";
import { AdminPanel } from "./AdminPanel";
import { AuthView } from "./AuthView";
import { Avatar, PhotoLightbox } from "./CameraBox";
type SecurePreviewItem = { src: string; title: string; expiresNote?: string };
import { FacialLivenessCard } from "./FacialLivenessCard";
import { PassengerView } from "./PassengerView";
import type { GpsStatus, MapPoint } from "./PassengerView";
import { ProDriverView } from "./ProDriverView";
import { api, clearAccessToken, getAccessToken } from "./api";
import type { AuthenticatedUser } from "./api";
import { classifyGpsAccuracy, decodePolyline } from "./utils";

const INITIAL_MAP_CENTER: MapPoint = {
  lat: 18.9692,
  lng: -98.2481,
  label: "San Bernabé Temoxtitla, Ocoyucan, Puebla",
  accuracyMeters: null,
  source: "default"
};

const GM_TILE_URL = [
  "ht" + "tps:",
  "",
  "{s}." + ["google", "com"].join("."),
  "vt?lyrs=m&hl=es&gl=MX&scale=2&x={x}&y={y}&z={z}"
].join("/");

const FALLBACK_TILE_URL = [
  "ht" + "tps:",
  "",
  "{s}.tile." + ["openstreetmap", "org"].join("."),
  "{z}/{x}/{y}.png"
].join("/");

export function App() {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const leafletMapRef = useRef<any>(null);
  const layersRef = useRef<Record<string, any>>({});

  const [user, setUser] = useState<AuthenticatedUser | null>(null);
  const [booting, setBooting] = useState<boolean>(() => Boolean(getAccessToken()));
  const [sessionBanner, setSessionBanner] = useState("");
  const [adminUnlocked, setAdminUnlocked] = useState<boolean>(false);
  const tapCountRef = useRef(0);
  const lastTapAtRef = useRef(0);

  const [origin, setOrigin] = useState<MapPoint>(INITIAL_MAP_CENTER);
  const [originConfirmed, setOriginConfirmed] = useState<boolean>(true);
  const [gpsStatus, setGpsStatus] = useState<GpsStatus>("locating");
  const [mapPickTarget, setMapPickTarget] = useState<"origin" | "destination">("destination");
  const mapPickTargetRef = useRef<"origin" | "destination">("destination");

  const [destination, setDestination] = useState<MapPoint | null>(null);
  const [activePolyline, setActivePolyline] = useState<string>("");
  const [peerLocation, setPeerLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [securePreview, setSecurePreview] = useState<SecurePreviewItem | null>(null);

  const [toast, setToast] = useState<{ ic: string; t: string; b: string } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    mapPickTargetRef.current = mapPickTarget;
  }, [mapPickTarget]);

  const showToast = (ic: string, t: string, b: string) => {
    setToast({ ic, t, b });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4200);
    try {
      window.RutaNative?.notify?.(t, b);
    } catch {
      // Web browser context
    }
  };

  useEffect(() => {
    const onScreenTap = (ev: Event) => {
      const target = ev.target as HTMLElement | null;
      if (
        target?.closest?.(
          "button, a, input, select, textarea, video, .leaflet-container, .suggestList"
        )
      ) {
        return;
      }
      const now = Date.now();
      if (now - lastTapAtRef.current < 35) {
        return;
      }
      if (now - lastTapAtRef.current > 4500) {
        tapCountRef.current = 0;
      }
      lastTapAtRef.current = now;
      tapCountRef.current += 1;
      if (tapCountRef.current >= 12) {
        tapCountRef.current = 0;
        setAdminUnlocked((prev) => {
          const next = !prev;
          showToast(
            next ? "🛡️" : "🔒",
            next ? "Administrador desbloqueado" : "Administrador oculto",
            next
              ? "Acceso administrativo visible tras 12 toques."
              : "El administrador volvió a quedar oculto."
          );
          return next;
        });
      }
    };
    const evtName = "PointerEvent" in window ? "pointerdown" : "touchstart";
    window.addEventListener(evtName, onScreenTap, { passive: true });
    return () => window.removeEventListener(evtName, onScreenTap);
  }, []);

  const refreshAuthenticatedUser = async () => {
    const token = getAccessToken();
    if (!token) {
      setUser(null);
      setBooting(false);
      return;
    }
    try {
      const me = await api.getMe();
      setUser(me.user);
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
      setAdminUnlocked(false);
      setActivePolyline("");
      setPeerLocation(null);
      setSessionBanner(detail?.message || "Tu sesión expiró. Inicia sesión nuevamente.");
    };

    window.__onRutaPushEvent = (eventType: string, rideId: string | null) => {
      if (eventType === "fcm_token_refreshed") {
        const currentJwt = getAccessToken();
        if (currentJwt) {
          try {
            window.RutaNative?.registerPushToken?.(currentJwt);
          } catch {
            // Ignore
          }
        }
        return;
      }
      window.dispatchEvent(
        new CustomEvent("ruta:push", {
          detail: { event: eventType, rideId }
        })
      );
    };

    window.addEventListener("ruta:unauthorized", onUnauthorized);
    return () => {
      window.removeEventListener("ruta:unauthorized", onUnauthorized);
      delete window.__onRutaPushEvent;
    };
  }, []);

  useEffect(() => {
    if (!user) return;
    const token = getAccessToken();
    if (!token) return;
    try {
      window.RutaNative?.registerPushToken?.(token);
    } catch {
      // Web browser context
    }
  }, [user?.id]);

  const applyGpsCoordinates = async (lat: number, lng: number, accuracyMeters: number | null) => {
    setGpsStatus("locked");
    setOriginConfirmed(true);
    setOrigin({
      lat,
      lng,
      label: `Mi ubicación actual (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
      accuracyMeters,
      source: "gps"
    });
    leafletMapRef.current?.setView([lat, lng], 16);

    const rev = await api.reverseGeocode(lat, lng).catch(() => null);
    if (rev?.label) {
      setOrigin((prev) =>
        prev.source === "gps" &&
        Math.abs(prev.lat - lat) < 0.0001 &&
        Math.abs(prev.lng - lng) < 0.0001
          ? { ...prev, label: rev.label }
          : prev
      );
    }
  };

  const locateGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus("error");
      setOriginConfirmed(true);
      return;
    }
    setGpsStatus("locating");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const acc = Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : null;
        void applyGpsCoordinates(lat, lng, acc);
      },
      () => {
        setGpsStatus("error");
        setOriginConfirmed(true);
      },
      { enableHighAccuracy: true, timeout: 8500, maximumAge: 10000 }
    );
  };

  const isAdminUser = Boolean(user && user.role === "admin");
  const showAdminPanel = Boolean(isAdminUser && adminUnlocked);
  const showAdminAuth = Boolean(!isAdminUser && adminUnlocked);
  const visiblePublicUser = !adminUnlocked && !isAdminUser ? user : null;
  const showMap = Boolean(
    visiblePublicUser &&
      (visiblePublicUser.role === "passenger" || visiblePublicUser.role === "driver")
  );
  const publicRoleRef = useRef<string | undefined>(visiblePublicUser?.role);
  useEffect(() => {
    publicRoleRef.current = visiblePublicUser?.role;
  }, [visiblePublicUser?.role]);

  useEffect(() => {
    const L = (window as any).L;
    if (!L || !mapContainerRef.current || !showMap) {
      if (leafletMapRef.current && !showMap) {
        leafletMapRef.current.remove();
        leafletMapRef.current = null;
        layersRef.current = {};
      }
      return;
    }
    if (leafletMapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      zoomControl: false,
      attributionControl: false
    }).setView([origin.lat, origin.lng], 16);

    const gmLayer = L.tileLayer(GM_TILE_URL, {
      subdomains: ["mt0", "mt1", "mt2", "mt3"],
      maxZoom: 20
    }).addTo(map);
    let tileErrs = 0;
    let fbAdded = false;
    gmLayer.on("tileerror", () => {
      tileErrs += 1;
      if (tileErrs >= 4 && !fbAdded) {
        fbAdded = true;
        L.tileLayer(FALLBACK_TILE_URL, { maxZoom: 19 }).addTo(map);
      }
    });

    map.on("click", async (e: any) => {
      if (publicRoleRef.current !== "passenger") return;
      const lat = Number(e.latlng.lat);
      const lng = Number(e.latlng.lng);
      const fallback = `Ubicación en Google Maps (${lat.toFixed(5)}, ${lng.toFixed(5)})`;

      if (mapPickTargetRef.current === "origin") {
        setOrigin({
          lat,
          lng,
          label: fallback,
          accuracyMeters: null,
          source: "manual"
        });
        setOriginConfirmed(true);
        setMapPickTarget("destination");
        const rev = await api.reverseGeocode(lat, lng).catch(() => null);
        if (rev?.label) {
          setOrigin((prev) =>
            prev.source === "manual" && Math.abs(prev.lat - lat) < 0.00001
              ? { ...prev, label: rev.label }
              : prev
          );
        }
      } else {
        setDestination({
          lat,
          lng,
          label: fallback,
          source: "manual"
        });
        const rev = await api.reverseGeocode(lat, lng).catch(() => null);
        if (rev?.label) {
          setDestination((prev) =>
            prev && Math.abs(prev.lat - lat) < 0.00001 ? { ...prev, label: rev.label } : prev
          );
        }
      }
    });

    leafletMapRef.current = map;
    locateGps();

    window.__onRutaNativeLocation = (lat: number, lng: number, accuracyMeters?: number) => {
      const acc = typeof accuracyMeters === "number" && accuracyMeters > 0 ? accuracyMeters : null;
      setGpsStatus("locked");
      setOrigin((prev) =>
        prev.source === "gps" || prev.source === "default"
          ? { ...prev, lat, lng, accuracyMeters: acc ?? prev.accuracyMeters, source: "gps" }
          : prev
      );
    };

    return () => {
      map.remove();
      leafletMapRef.current = null;
      layersRef.current = {};
    };
  }, [showMap]);

  useEffect(() => {
    const L = (window as any).L;
    const map = leafletMapRef.current;
    if (!L || !map || !showMap) return;

    const layers = layersRef.current;

    if (layers.origin) map.removeLayer(layers.origin);
    layers.origin = L.marker([origin.lat, origin.lng], {
      icon: L.divIcon({
        className: "",
        html: '<div class="pinOrig"></div>',
        iconSize: [20, 20],
        iconAnchor: [10, 10]
      })
    }).addTo(map);

    if (layers.accCircle) {
      map.removeLayer(layers.accCircle);
      layers.accCircle = null;
    }
    if (
      origin.source === "gps" &&
      typeof origin.accuracyMeters === "number" &&
      origin.accuracyMeters > 0
    ) {
      layers.accCircle = L.circle([origin.lat, origin.lng], {
        radius: origin.accuracyMeters,
        color: "#1a73e8",
        weight: 1,
        fillColor: "#1a73e8",
        fillOpacity: 0.12
      }).addTo(map);
    }

    if (layers.dest) {
      map.removeLayer(layers.dest);
      layers.dest = null;
    }
    if (destination) {
      layers.dest = L.marker([destination.lat, destination.lng], {
        icon: L.divIcon({
          className: "",
          html: '<div class="pinDest"></div>',
          iconSize: [22, 22],
          iconAnchor: [11, 22]
        })
      }).addTo(map);
    }

    if (layers.peer) {
      map.removeLayer(layers.peer);
      layers.peer = null;
    }
    if (peerLocation) {
      layers.peer = L.circleMarker([peerLocation.lat, peerLocation.lng], {
        radius: 8,
        color: "#ffffff",
        weight: 2.5,
        fillColor: "#10b981",
        fillOpacity: 1
      }).addTo(map);
    }

    ["polyOuter", "polyInner"].forEach((k) => {
      if (layers[k]) {
        map.removeLayer(layers[k]);
        layers[k] = null;
      }
    });
    if (activePolyline) {
      const pts = decodePolyline(activePolyline);
      if (pts.length >= 2) {
        layers.polyOuter = L.polyline(pts, {
          color: "#174ea6",
          weight: 7,
          opacity: 0.92
        }).addTo(map);
        layers.polyInner = L.polyline(pts, {
          color: "#4285f4",
          weight: 4,
          opacity: 1
        }).addTo(map);
        map.fitBounds(layers.polyOuter.getBounds(), { padding: [26, 26] });
      }
    }
  }, [
    showMap,
    origin.lat,
    origin.lng,
    origin.accuracyMeters,
    origin.source,
    destination?.lat,
    destination?.lng,
    activePolyline,
    peerLocation?.lat,
    peerLocation?.lng
  ]);

  const handleLogout = () => {
    const finalizeLogout = () => {
      clearAccessToken();
      setUser(null);
      setAdminUnlocked(false);
      setDestination(null);
      setActivePolyline("");
      setPeerLocation(null);
    };
    const token = getAccessToken();
    if (token) {
      void api.revokeAllPushDevices().catch(() => {}).finally(finalizeLogout);
    } else {
      finalizeLogout();
    }
  };

  const gpsChipInfo = classifyGpsAccuracy(origin.accuracyMeters);
  const headerUser = showAdminPanel ? user : visiblePublicUser;

  return (
    <div className="appPage">
      <PhotoLightbox item={securePreview} onClose={() => setSecurePreview(null)} />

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

      <header className={headerUser ? "topBar" : "topBar guestMode"}>
        <div className="brandRow">
          {headerUser ? (
            <Avatar name={headerUser.fullName} size={38} />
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
            <div className="userName">{headerUser ? headerUser.fullName : "Chofí"}</div>
            {headerUser && (
              <div className="userSub">
                {showAdminPanel
                  ? "Panel de Administrador · Visible"
                  : headerUser.role === "driver"
                    ? "Conductor · Cuenta activa"
                    : "Pasajero · Cobertura nacional"}
              </div>
            )}
          </div>
        </div>

        {headerUser && (
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            {showAdminPanel && (
              <button
                type="button"
                className="ghostBtn"
                onClick={() => {
                  setAdminUnlocked(false);
                  showToast("🔒", "Administrador oculto", "Da 12 toques en pantalla para volver a abrirlo.");
                }}
              >
                Ocultar
              </button>
            )}
            <button type="button" className="ghostBtn" onClick={handleLogout}>
              Cerrar sesión
            </button>
          </div>
        )}
      </header>

      {booting ? (
        <div className="card" style={{ textAlign: "center", fontSize: 13.5, fontWeight: 700 }}>
          Validando sesión segura con Chofí…
        </div>
      ) : showAdminPanel ? (
        <div style={{ display: "grid", gap: 12 }}>
          <FacialLivenessCard mode="preview" onToast={showToast} />
          <AdminPanel
            onOpenSecurePreview={(src, title, expiresNote) =>
              setSecurePreview({ src, title, expiresNote })
            }
            onToast={showToast}
          />
        </div>
      ) : showAdminAuth || !visiblePublicUser ? (
        <AuthView
          onAuthenticated={refreshAuthenticatedUser}
          sessionBanner={sessionBanner}
          adminUnlocked={adminUnlocked}
          onHideAdmin={() => setAdminUnlocked(false)}
        />
      ) : (
        <>
          <div className="mapCard">
            <div ref={mapContainerRef} className="mapCanvas" />
            <button type="button" className="mapGpsChip" onClick={locateGps}>
              {gpsChipInfo.metersRounded
                ? `Mi GPS (±${gpsChipInfo.metersRounded} m)`
                : "Mi GPS"}
            </button>
          </div>

          {visiblePublicUser.role === "passenger" ? (
            <PassengerView
              user={visiblePublicUser}
              origin={origin}
              originConfirmed={originConfirmed}
              gpsStatus={gpsStatus}
              mapPickTarget={mapPickTarget}
              onChangeMapPickTarget={setMapPickTarget}
              onSetOrigin={(pt) => {
                setOrigin(pt);
                setOriginConfirmed(true);
                setMapPickTarget("destination");
                leafletMapRef.current?.setView([pt.lat, pt.lng], 16);
              }}
              onLocateGps={locateGps}
              destination={destination}
              onSetDestination={(pt) => {
                setDestination(pt);
                if (pt) leafletMapRef.current?.setView([pt.lat, pt.lng], 16);
              }}
              onActivePolylineChange={setActivePolyline}
              onPeerLocationChange={setPeerLocation}
              onToast={showToast}
            />
          ) : (
            <div style={{ display: "grid", gap: 12 }}>
              <FacialLivenessCard mode="driver" onToast={showToast} />
              <ProDriverView
                user={visiblePublicUser}
                driverGps={gpsStatus === "locked" ? { lat: origin.lat, lng: origin.lng } : null}
                onActivePolylineChange={setActivePolyline}
                onPeerLocationChange={setPeerLocation}
                onToast={showToast}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default App;
