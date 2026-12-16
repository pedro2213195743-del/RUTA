import { useEffect, useRef, useState } from "react";
import { AdminPanel } from "./AdminPanel";
import { AuthView } from "./AuthView";
import { Avatar, PhotoLightbox } from "./CameraBox";
import { FacialLivenessCard } from "./FacialLivenessCard";
import { PassengerView } from "./PassengerView";
import type { GpsStatus, MapPoint } from "./PassengerView";
import { ProDriverView } from "./ProDriverView";
import { api, clearAccessToken, getAccessToken } from "./api";
import type { AuthenticatedUser } from "./api";
import { classifyGpsAccuracy, decodePolyline } from "./utils";

// Centro inicial del mapa: San Bernabé Temoxtitla, Ocoyucan, Puebla
const INITIAL_MAP_CENTER: MapPoint = {
  lat: 18.9692,
  lng: -98.2481,
  label: "San Bernabé Temoxtitla, Ocoyucan, Puebla",
  accuracyMeters: null,
  source: "default"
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
  const [adminUnlocked, setAdminUnlocked] = useState<boolean>(false);
  const tapCountRef = useRef(0);
  const lastTapAtRef = useRef(0);

  const [origin, setOrigin] = useState<MapPoint>(INITIAL_MAP_CENTER);
  const [originConfirmed, setOriginConfirmed] = useState<boolean>(false);
  const [gpsStatus, setGpsStatus] = useState<GpsStatus>("locating");
  const [mapPickTarget, setMapPickTarget] = useState<"origin" | "destination">("destination");
  const mapPickTargetRef = useRef<"origin" | "destination">("destination");
  const originConfirmedRef = useRef<boolean>(false);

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

  useEffect(() => {
    mapPickTargetRef.current = mapPickTarget;
  }, [mapPickTarget]);

  useEffect(() => {
    originConfirmedRef.current = originConfirmed;
  }, [originConfirmed]);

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

  useEffect(() => {
    const onDocClick = (ev: MouseEvent) => {
      const target = ev.target as HTMLElement | null;
      if (
        target?.closest(
          "button, a, input, select, textarea, label, video, img, .leaflet-container, .roleTabs, .suggestList"
        )
      ) {
        return;
      }
      const now = Date.now();
      if (now - lastTapAtRef.current > 3000) {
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
            next ? "Panel de Administrador visible" : "Panel de Administrador oculto",
            next
              ? "Acceso administrativo habilitado tras 12 golpes."
              : "El panel administrativo quedó oculto."
          );
          return next;
        });
      }
    };
    document.addEventListener("click", onDocClick);
    return () => document.removeEventListener("click", onDocClick);
  }, []);

  useEffect(() => {
    const applyReplacements = () => {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let node: Node | null;
      while ((node = walker.nextNode())) {
        const val = node.nodeValue;
        if (!val) continue;
        let next = val;
        if (next.includes("$15.00 MXN/km sin redondear km")) {
          next = next.replaceAll(
            "$15.00 MXN/km sin redondear km",
            "Km 1–2 $50 · Km 3 $60 · Km 4 $70 · Km 5+ $15/km · +Casetas · Redondeo ↑"
          );
        }
        if (next.includes("Google Routes ($15.00 MXN/km)")) {
          next = next.replaceAll(
            "Google Routes ($15.00 MXN/km)",
            "tarifa nacional escalonada + casetas (redondeo ↑)"
          );
        }
        if (next !== val) {
          node.nodeValue = next;
        }
      }
    };
    applyReplacements();
    const observer = new MutationObserver(() => applyReplacements());
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, []);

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
      setOriginConfirmed(false);
      setSessionBanner(detail?.message || "Tu sesión expiró. Inicia sesión nuevamente.");
    };

    window.__onRutaPushEvent = (event: string, rideId: string | null) => {
      if (event === "fcm_token_refreshed") {
        const tok = getAccessToken();
        if (tok) {
          try {
            window.RutaNative?.registerPushToken?.(tok);
          } catch {
            // Ignore outside Android WebView
          }
        }
        return;
      }
      window.dispatchEvent(new CustomEvent("ruta:push", { detail: { event, rideId } }));
    };

    window.addEventListener("ruta:unauthorized", onUnauthorized);
    return () => {
      window.removeEventListener("ruta:unauthorized", onUnauthorized);
      delete window.__onRutaPushEvent;
    };
  }, []);

  useEffect(() => {
    if (!user) return;
    const tok = getAccessToken();
    if (tok) {
      try {
        window.RutaNative?.registerPushToken?.(tok);
      } catch {
        // Ignore outside Android WebView
      }
    }
  }, [user?.id]);

  const applyGpsReading = async (lat: number, lng: number, accuracyMeters: number | null) => {
    setGpsStatus("locked");
    setOriginConfirmed(true);
    setOrigin({
      lat,
      lng,
      label: `Ubicación GPS (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
      accuracyMeters,
      source: "gps"
    });
    mapRef.current?.setView([lat, lng], 16);

    const rev = await api.reverseGeocode(lat, lng).catch(() => null);
    if (rev?.label) {
      setOrigin((prev) =>
        prev.source === "gps" && Math.abs(prev.lat - lat) < 1e-4 && Math.abs(prev.lng - lng) < 1e-4
          ? { ...prev, label: rev.label }
          : prev
      );
    }
  };

  const locateGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus("error");
      if (!originConfirmedRef.current) {
        setMapPickTarget("origin");
      }
      showToast(
        "📍",
        "GPS no disponible",
        "Selecciona manualmente tu punto de partida en el mapa o buscador."
      );
      return;
    }
    setGpsStatus("locating");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const acc = Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : null;
        void applyGpsReading(lat, lng, acc);
      },
      () => {
        setGpsStatus("error");
        if (!originConfirmedRef.current) {
          setMapPickTarget("origin");
        }
        showToast(
          "📍",
          "No se obtuvo señal GPS",
          "Toca el mapa o usa el autocompletado para elegir tu origen manualmente."
        );
      },
      { enableHighAccuracy: true, timeout: 8500, maximumAge: 10000 }
    );
  };

  const showAdminPanel = Boolean(user && user.role === "admin" && adminUnlocked);
  const effectiveRole = user?.role === "admin" && !adminUnlocked ? "passenger" : user?.role;
  const showMap = Boolean(
    user && !showAdminPanel && (effectiveRole === "passenger" || effectiveRole === "driver")
  );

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

    map.on("click", async (e: any) => {
      if (effectiveRole !== "passenger") return;
      const lat = Number(e.latlng.lat);
      const lng = Number(e.latlng.lng);
      const target = !originConfirmedRef.current ? "origin" : mapPickTargetRef.current;
      const fallback = `Punto en mapa (${lat.toFixed(5)}, ${lng.toFixed(5)})`;

      if (target === "origin") {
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
            prev.source === "manual" && Math.abs(prev.lat - lat) < 1e-5
              ? { ...prev, label: rev.label }
              : prev
          );
        }
      } else {
        setDestination({ lat, lng, label: fallback, source: "manual" });
        const rev = await api.reverseGeocode(lat, lng).catch(() => null);
        if (rev?.label) {
          setDestination((prev) =>
            prev && Math.abs(prev.lat - lat) < 1e-5 ? { ...prev, label: rev.label } : prev
          );
        }
      }
    });

    mapRef.current = map;
    locateGps();

    window.__onRutaNativeLocation = (lat: number, lng: number, accuracyMeters?: number) => {
      const acc =
        typeof accuracyMeters === "number" && accuracyMeters > 0 ? accuracyMeters : null;
      if (!originConfirmedRef.current) {
        void applyGpsReading(lat, lng, acc);
      } else {
        setGpsStatus("locked");
        setOrigin((prev) =>
          prev.source === "gps"
            ? { ...prev, lat, lng, accuracyMeters: acc ?? prev.accuracyMeters }
            : prev
        );
      }
    };

    return () => {
      map.remove();
      mapRef.current = null;
      layersRef.current = {};
    };
  }, [showMap, effectiveRole]);

  useEffect(() => {
    const L = (window as any).L;
    const map = mapRef.current;
    if (!L || !map || !showMap) return;

    const lyr = layersRef.current;
    if (lyr.origin) map.removeLayer(lyr.origin);
    if (originConfirmed || effectiveRole === "driver") {
      lyr.origin = L.marker([origin.lat, origin.lng], {
        icon: L.divIcon({
          className: "",
          html: '<div class="pinOrig"></div>',
          iconSize: [20, 20],
          iconAnchor: [10, 10]
        })
      }).addTo(map);
    }

    if (lyr.accCircle) {
      map.removeLayer(lyr.accCircle);
      lyr.accCircle = null;
    }
    if (
      originConfirmed &&
      origin.source === "gps" &&
      typeof origin.accuracyMeters === "number" &&
      origin.accuracyMeters > 0
    ) {
      lyr.accCircle = L.circle([origin.lat, origin.lng], {
        radius: origin.accuracyMeters,
        color: "#10b981",
        weight: 1,
        fillColor: "#10b981",
        fillOpacity: 0.12
      }).addTo(map);
    }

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
    effectiveRole,
    originConfirmed,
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
      setDestination(null);
      setOriginConfirmed(false);
      setActivePolyline("");
      setPeerLocation(null);
    };
    if (getAccessToken()) {
      void api
        .revokeAllPushDevices()
        .catch(() => undefined)
        .finally(finalizeLogout);
    } else {
      finalizeLogout();
    }
  };

  const gpsChipInfo = classifyGpsAccuracy(origin.accuracyMeters);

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
            <div className="userName">{user ? user.fullName : "Chofí"}</div>
            {user && (
              <div className="userSub">
                {showAdminPanel
                  ? "Administración · Sesión verificada"
                  : effectiveRole === "driver"
                    ? `Conductor · ${user.phone}`
                    : `Pasajero · ${user.phone}`}
              </div>
            )}
          </div>
        </div>

        {user && (
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            {showAdminPanel && (
              <button
                type="button"
                className="ghostBtn"
                onClick={() => {
                  setAdminUnlocked(false);
                  showToast("🔒", "Panel de Administrador oculto", "Volviste a la vista estándar.");
                }}
              >
                Ocultar panel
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
      ) : !user ? (
        <AuthView
          onAuthenticated={refreshAuthenticatedUser}
          sessionBanner={sessionBanner}
          adminUnlocked={adminUnlocked}
        />
      ) : showAdminPanel ? (
        <div style={{ display: "grid", gap: 12 }}>
          <FacialLivenessCard mode="preview" onToast={showToast} />
          <AdminPanel
            onOpenSecurePreview={(src, title, expiresNote) =>
              setZoomItem({ src, title, expiresNote })
            }
            onToast={showToast}
          />
        </div>
      ) : (
        <>
          <div className="mapCard">
            <div ref={mapEl} className="mapCanvas" />
            {effectiveRole === "passenger" && (
              <div className="mapHintChip">
                {!originConfirmed || mapPickTarget === "origin"
                  ? "Toca el mapa para fijar tu punto de partida"
                  : "Toca el mapa para fijar tu destino"}
              </div>
            )}
            <button type="button" className="mapGpsChip" onClick={locateGps}>
              {gpsChipInfo.metersRounded ? `Mi GPS (±${gpsChipInfo.metersRounded} m)` : "Mi GPS"}
            </button>
          </div>

          {effectiveRole === "passenger" ? (
            <PassengerView
              user={user}
              origin={origin}
              originConfirmed={originConfirmed}
              gpsStatus={gpsStatus}
              mapPickTarget={mapPickTarget}
              onChangeMapPickTarget={setMapPickTarget}
              onSetOrigin={(pt) => {
                setOrigin(pt);
                setOriginConfirmed(true);
                setMapPickTarget("destination");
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
            <div style={{ display: "grid", gap: 12 }}>
              <FacialLivenessCard mode="driver" onToast={showToast} />
              <ProDriverView
                user={user}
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
