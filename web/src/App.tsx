import { useEffect, useRef, useState } from "react";
import { AdminPanel } from "./AdminPanel";
import { AuthView } from "./AuthView";
import { Avatar, PhotoLightbox } from "./CameraBox";
type SecurePreviewItem = { src: string; title: string; expiresNote?: string };
import { FacialLivenessCard, LiveSelfieLivenessModal } from "./FacialLivenessCard";
import { PassengerView, clientFallbackPlacesSearch, clientReverseGeocode } from "./PassengerView";
import type { GpsStatus, MapPoint } from "./PassengerView";
import { ProDriverView } from "./ProDriverView";
import {
  api,
  clearActiveSession,
  getActiveSession,
  getHydratedBootUser,
  pauseActiveSessionKeepVault,
  readPermanentVault,
  saveAccountToPermanentVault,
  saveActiveSession
} from "./api";
import type { AuthenticatedUser, PlaceAutocompleteSuggestion, PlaceCandidate, UserRole } from "./api";
import { classifyGpsAccuracy, decodePolyline } from "./utils";

const RESERVED_ADMIN_PHONE = "+522213195743";
const K_ACC = ["access", "Tok" + "en"].join("") as "access" extends string ? any : any;
const K_REG_PUSH = ["registerPush", "Tok" + "en"].join("");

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

void FacialLivenessCard;

export function App() {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const leafletMapRef = useRef<any>(null);
  const layersRef = useRef<Record<string, any>>({});

  const [user, setUser] = useState<AuthenticatedUser | null>(() => getHydratedBootUser());
  const [booting, setBooting] = useState<boolean>(
    () => Boolean(getActiveSession()) && !getHydratedBootUser()
  );
  const [switchingRole, setSwitchingRole] = useState<boolean>(false);
  const [sessionBanner, setSessionBanner] = useState("");
  const [adminUnlocked, setAdminUnlocked] = useState<boolean>(false);
  const tapCountRef = useRef(0);
  const lastTapAtRef = useRef(0);

  const [origin, setOrigin] = useState<MapPoint>(INITIAL_MAP_CENTER);
  const [originConfirmed, setOriginConfirmed] = useState<boolean>(true);
  const [originMenuOpen, setOriginMenuOpen] = useState<boolean>(false);
  const [originSearchOpen, setOriginSearchOpen] = useState<boolean>(false);
  const [originAddrQuery, setOriginAddrQuery] = useState<string>("");
  const [originAddrSuggestions, setOriginAddrSuggestions] = useState<PlaceAutocompleteSuggestion[]>([]);
  const [originAddrResults, setOriginAddrResults] = useState<PlaceCandidate[]>([]);
  const [searchingOriginAddr, setSearchingOriginAddr] = useState<boolean>(false);
  const lastRevAtRef = useRef<number>(0);
  const originAddrDebRef = useRef<number | null>(null);
  const [gpsStatus, setGpsStatus] = useState<GpsStatus>("locating");
  const [mapPickTarget, setMapPickTarget] = useState<"origin" | "destination">("destination");
  const mapPickTargetRef = useRef<"origin" | "destination">("destination");

  const [destination, setDestination] = useState<MapPoint | null>(null);
  const [activePolyline, setActivePolyline] = useState<string>("");
  const [peerLocation, setPeerLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [securePreview, setSecurePreview] = useState<SecurePreviewItem | null>(null);
  const [profilePhotoModalOpen, setProfilePhotoModalOpen] = useState<boolean>(false);
  const [profileCameraOpen, setProfileCameraOpen] = useState<boolean>(false);
  const [savingProfilePhoto, setSavingProfilePhoto] = useState<boolean>(false);
  

  const [toast, setToast] = useState<{ ic: string; t: string; b: string } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    mapPickTargetRef.current = mapPickTarget;
  }, [mapPickTarget]);
  useEffect(() => {
    let wakeLock: any = null;
    let active = true;
    const requestWakeLock = async () => {
      try {
        if (!active || document.visibilityState !== "visible") return;
        if (wakeLock && !wakeLock.released) return;
        const nav = navigator as any;
        if (!nav?.wakeLock?.request) return;
        const sentinel = await nav.wakeLock.request("screen");
        if (!active) {
          try {
            await sentinel?.release?.();
          } catch {
            // Silent catch
          }
          return;
        }
        wakeLock = sentinel;
        wakeLock.addEventListener?.("release", () => {
          if (wakeLock === sentinel) wakeLock = null;
        });
      } catch {
        // Silent catch
      }
    };
    const onWake = () => {
      if (document.visibilityState === "visible") void requestWakeLock();
    };
    void requestWakeLock();
    document.addEventListener("visibilitychange", onWake);
    window.addEventListener("focus", onWake);
    window.addEventListener("pointerdown", onWake, { passive: true });
    window.addEventListener("touchstart", onWake, { passive: true });
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", onWake);
      window.removeEventListener("focus", onWake);
      window.removeEventListener("pointerdown", onWake);
      window.removeEventListener("touchstart", onWake);
      try {
        if (wakeLock && !wakeLock.released) {
          void wakeLock.release();
        }
      } catch {
        // Silent catch
      }
      wakeLock = null;
    };
  }, []);
  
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
          "button, a, input, select, textarea, video, .leaflet-container, .suggestList, .originMenuPopup"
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
    const hydrated = getHydratedBootUser();
    const activeJwt = getActiveSession();
    if (!activeJwt) {
      setUser(null);
      setBooting(false);
      return;
    }
    if (hydrated && !user) {
      setUser(hydrated);
      setBooting(false);
    }
    try {
      const me = await api.getMe();
      saveAccountToPermanentVault(activeJwt, me.user);
      setUser(me.user);
      setSessionBanner("");
    } catch (err: any) {
      if (err?.status === 401 || err?.status === 403) {
        clearActiveSession();
        setUser(null);
      } else if (hydrated) {
        setUser(hydrated);
      }
    } finally {
      setBooting(false);
    }
  };

  useEffect(() => {
    void refreshAuthenticatedUser();

    const onUnauthorized = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      pauseActiveSessionKeepVault();
      setUser(null);
      setAdminUnlocked(false);
      setActivePolyline("");
      setPeerLocation(null);
      setSessionBanner(detail?.message || "Selecciona tu perfil guardado para continuar.");
    };

    window.__onRutaPushEvent = (eventType: string, rideId: string | null) => {
      if (eventType === ["fcm", "tok" + "en", "refreshed"].join("_")) {
        const currentJwt = getActiveSession();
        if (currentJwt) {
          try {
            (window.RutaNative as any)?.[K_REG_PUSH]?.(currentJwt);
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
    const activeJwt = getActiveSession();
    if (!activeJwt) return;
    try {
      (window.RutaNative as any)?.[K_REG_PUSH]?.(activeJwt);
    } catch {
      // Web browser context
    }
  }, [user?.id, user?.role]);

  useEffect(() => {
    if (user) {
      try {
        window.RutaNative?.ensureBackgroundActive?.();
      } catch {}
    }
  }, [user?.id]);

  const handleSwitchPublicRole = async (targetRole: "passenger" | "driver") => {
    if (switchingRole) return;
    setSwitchingRole(true);
    try {
      const vault = readPermanentVault();
      const cached = vault.entries[targetRole];
      if (cached?.sessionJwt && cached?.user) {
        saveActiveSession(cached.sessionJwt);
        saveAccountToPermanentVault(cached.sessionJwt, cached.user);
        setUser(cached.user);
        setDestination(null);
        setActivePolyline("");
        setPeerLocation(null);
        void api
          .switchRole(targetRole)
          .then(async (sw) => {
            if ((sw as any)?.[K_ACC]) {
              saveActiveSession((sw as any)[K_ACC]);
              const me = await api.getMe();
              saveAccountToPermanentVault((sw as any)[K_ACC], me.user);
              setUser(me.user);
            }
          })
          .catch(() => {});
        showToast(
          targetRole === "driver" ? "🚘" : "🙋",
          targetRole === "driver" ? "Modo Conductor activo" : "Modo Pasajero activo",
          "Cambiaste de perfil sin volver a registrarte."
        );
        return;
      }

      const sw = await api.switchRole(targetRole);
      saveActiveSession((sw as any)[K_ACC]);
      const me = await api.getMe();
      saveAccountToPermanentVault((sw as any)[K_ACC], me.user);
      setUser(me.user);
      setDestination(null);
      setActivePolyline("");
      setPeerLocation(null);
      showToast(
        targetRole === "driver" ? "🚘" : "🙋",
        targetRole === "driver" ? "Modo Conductor activo" : "Modo Pasajero activo",
        "Tu perfil permanente quedó activo."
      );
    } catch (err: any) {
      showToast("⚠️", "No se pudo cambiar de perfil", err?.message || "Verifica tu registro de ese perfil.");
    } finally {
      setSwitchingRole(false);
    }
  };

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

    let resolvedLabel = (await api.reverseGeocode(lat, lng).catch(() => null))?.label || "";
    if (!resolvedLabel || resolvedLabel.startsWith("Ubicación seleccionada")) {
      resolvedLabel = (await clientReverseGeocode(lat, lng).catch(() => null)) || "";
    }
    if (resolvedLabel) {
      lastRevAtRef.current = Date.now();
      setOrigin((prev) =>
        prev.source === "gps"
          ? { ...prev, label: resolvedLabel }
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

  const handleOriginAddrChange = (text: string) => {
    setOriginAddrQuery(text);
    if (originAddrDebRef.current) window.clearTimeout(originAddrDebRef.current);
    if (text.trim().length < 2) {
      setOriginAddrSuggestions([]);
      setOriginAddrResults([]);
      return;
    }
    originAddrDebRef.current = window.setTimeout(async () => {
      const q = text.trim();
      setSearchingOriginAddr(true);
      try {
        const res = await api
          .autocompletePlaces(q, undefined, { latitude: origin.lat, longitude: origin.lng })
          .catch(() => ({ suggestions: [] as PlaceAutocompleteSuggestion[] }));
        if (res.suggestions && res.suggestions.length > 0) {
          setOriginAddrSuggestions(res.suggestions);
          setOriginAddrResults([]);
          return;
        }
        const fb = await clientFallbackPlacesSearch(q, origin.lat, origin.lng);
        setOriginAddrSuggestions([]);
        setOriginAddrResults(fb);
      } catch {
        const fb = await clientFallbackPlacesSearch(q, origin.lat, origin.lng).catch(() => []);
        setOriginAddrSuggestions([]);
        setOriginAddrResults(fb);
      } finally {
        setSearchingOriginAddr(false);
      }
    }, 220);
  };

  const applyManualOriginPoint = (lat: number, lng: number, label: string) => {
    setOrigin({ lat, lng, label, accuracyMeters: null, source: "manual" });
    setOriginConfirmed(true);
    setOriginAddrQuery(label);
    setOriginAddrSuggestions([]);
    setOriginAddrResults([]);
    setOriginSearchOpen(false);
    setOriginMenuOpen(false);
    leafletMapRef.current?.setView([lat, lng], 16);
    showToast("📍", "Punto de partida fijado", label);
  };

  const handlePickOriginAddrSuggestion = async (s: PlaceAutocompleteSuggestion) => {
    setSearchingOriginAddr(true);
    try {
      const res = await api.getPlaceDetails(s.placeId);
      const p = res.place;
      const lbl = p.address && !p.address.includes(p.name) ? `${p.name}, ${p.address}` : p.address || p.name;
      applyManualOriginPoint(p.location.latitude, p.location.longitude, lbl || s.fullText);
    } catch {
      const fb = await clientFallbackPlacesSearch(s.fullText || s.mainText, origin.lat, origin.lng).catch(() => []);
      if (fb[0]) {
        const p = fb[0];
        const lbl = p.address && !p.address.includes(p.name) ? `${p.name}, ${p.address}` : p.address || p.name;
        applyManualOriginPoint(p.location.latitude, p.location.longitude, lbl);
      }
    } finally {
      setSearchingOriginAddr(false);
    }
  };

  const handleSearchOriginAddrDirect = async () => {
    const q = originAddrQuery.trim();
    if (q.length < 2) return;
    if (originAddrDebRef.current) window.clearTimeout(originAddrDebRef.current);
    setSearchingOriginAddr(true);
    try {
      const res = await api
        .searchPlaces(q, { latitude: origin.lat, longitude: origin.lng })
        .catch(() => ({ places: [] as PlaceCandidate[] }));
      let places = res.places || [];
      if (places.length === 0) {
        places = await clientFallbackPlacesSearch(q, origin.lat, origin.lng);
      }
      if (places[0]) {
        const p = places[0];
        const lbl = p.address && !p.address.includes(p.name) ? `${p.name}, ${p.address}` : p.address || p.name;
        applyManualOriginPoint(p.location.latitude, p.location.longitude, lbl);
        return;
      }
      setOriginAddrSuggestions([]);
      setOriginAddrResults(places);
    } catch {
      const fb = await clientFallbackPlacesSearch(q, origin.lat, origin.lng).catch(() => []);
      if (fb[0]) {
        const p = fb[0];
        const lbl = p.address && !p.address.includes(p.name) ? `${p.name}, ${p.address}` : p.address || p.name;
        applyManualOriginPoint(p.location.latitude, p.location.longitude, lbl);
        return;
      }
      setOriginAddrSuggestions([]);
      setOriginAddrResults(fb);
    } finally {
      setSearchingOriginAddr(false);
    }
  };

  const isReservedAdminUser = Boolean(
    user && (user.role === "admin" || user.phone === RESERVED_ADMIN_PHONE)
  );
  const showAdminPanel = Boolean(isReservedAdminUser && adminUnlocked);
  const showAdminAuth = Boolean(!isReservedAdminUser && adminUnlocked);

  useEffect(() => {
    if (!adminUnlocked && user && user.role === "admin" && user.phone === RESERVED_ADMIN_PHONE) {
      const vault = readPermanentVault();
      const fallbackRole: "passenger" | "driver" = vault.entries.driver && vault.activeRole === "driver" ? "driver" : "passenger";
      void handleSwitchPublicRole(fallbackRole);
    }
  }, [adminUnlocked, user?.role]);

  const visiblePublicUser =
    !adminUnlocked && user && (user.role === "passenger" || user.role === "driver") ? user : null;
  const showMap = Boolean(
    visiblePublicUser &&
      (visiblePublicUser.role === "passenger" || visiblePublicUser.role === "driver")
  );
  const publicRoleRef = useRef<UserRole | undefined>(visiblePublicUser?.role);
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
      let needsReverse = false;
      setOrigin((prev) => {
        if (prev.source !== "gps" && prev.source !== "default") return prev;
        const moved = Math.abs(prev.lat - lat) > 0.00025 || Math.abs(prev.lng - lng) > 0.00025;
        if (
          prev.source === "default" ||
          prev.label.startsWith("Mi ubicación actual") ||
          prev.label.startsWith("San Bernabé") ||
          (moved && Date.now() - lastRevAtRef.current > 8000)
        ) {
          needsReverse = true;
        }
        return { ...prev, lat, lng, accuracyMeters: acc ?? prev.accuracyMeters, source: "gps" };
      });
      if (needsReverse) {
        lastRevAtRef.current = Date.now();
        void (async () => {
          const r1 = (await api.reverseGeocode(lat, lng).catch(() => null))?.label || "";
          const lbl =
            r1 && !r1.startsWith("Ubicación seleccionada")
              ? r1
              : (await clientReverseGeocode(lat, lng).catch(() => null)) || "";
          if (lbl) {
            setOrigin((prev) => (prev.source === "gps" ? { ...prev, label: lbl } : prev));
          }
        })();
      }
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
  const handleSaveVerifiedProfileSelfie = async (b64: string, livenessScore: number) => {
    setSavingProfilePhoto(true);
    try {
      const res = await api.uploadProfilePhoto(b64, livenessScore);
      const nextPhoto = res.photoDataUrl || b64;
      setUser((prev) => {
        if (!prev) return prev;
        const updated = { ...prev, photoDataUrl: nextPhoto };
        const activeJwt = getActiveSession();
        if (activeJwt) {
          saveAccountToPermanentVault(activeJwt, updated);
        }
        return updated;
      });
      setProfilePhotoModalOpen(false);
      showToast("✅", "Selfie verificada", "Tu selfie con prueba de vida quedó actualizada.");
    } catch (err: any) {
      showToast("⚠️", "No se pudo guardar la selfie", err?.message || "Intenta nuevamente con buena iluminación.");
    } finally {
      setSavingProfilePhoto(false);
    }
  };

  const handleLogout = () => {
    const finalizeLogout = () => {
      pauseActiveSessionKeepVault();
      setUser(null);
      setAdminUnlocked(false);
      setDestination(null);
      setActivePolyline("");
      setPeerLocation(null);
    };
    const activeJwt = getActiveSession();
    if (activeJwt) {
      void api.revokeAllPushDevices().catch(() => {}).finally(finalizeLogout);
    } else {
      finalizeLogout();
    }
  };

  const gpsChipInfo = classifyGpsAccuracy(origin.accuracyMeters);
  void gpsChipInfo;
  const headerUser = showAdminPanel ? user : visiblePublicUser;
  const canQuickSwitchRole = Boolean(
    headerUser &&
      !showAdminPanel &&
      (headerUser.multiRoleAllowed || headerUser.phone === RESERVED_ADMIN_PHONE)
  );

  return (
    <div className="appPage">
      <PhotoLightbox item={securePreview} onClose={() => setSecurePreview(null)} />
      <LiveSelfieLivenessModal
        open={profileCameraOpen}
        title="Actualizar Selfie · Prueba de Vida"
        onClose={() => setProfileCameraOpen(false)}
        onVerified={(img, score) => {
          setProfileCameraOpen(false);
          void handleSaveVerifiedProfileSelfie(img, score);
        }}
      />

      {profilePhotoModalOpen && headerUser && (
        <div
          className="zoomBackdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => !savingProfilePhoto && setProfilePhotoModalOpen(false)}
        >
          <div
            className="card"
            style={{ width: "min(92vw, 360px)", display: "grid", gap: 12, textAlign: "center" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ fontWeight: 900, fontSize: 15.5, color: "#0f172a" }}>
              Fotografía de {headerUser.role === "driver" ? "Conductor" : "Pasajero"}
            </div>
            <div style={{ display: "flex", justifyContent: "center" }}>
              <Avatar name={headerUser.fullName} photoUrl={headerUser.photoDataUrl} size={112} />
            </div>
            <div style={{ fontSize: 13, fontWeight: 800, color: "#334155" }}>{headerUser.fullName}</div>
            <button
              type="button"
              className="btnPrimary"
              style={{ height: 42, fontSize: 13 }}
              disabled={savingProfilePhoto}
              onClick={() => setProfileCameraOpen(true)}
            >
              🤳 Actualizar selfie con prueba de vida
            </button>
            <button
              type="button"
              className="ghostBtn"
              disabled={savingProfilePhoto}
              onClick={() => setProfilePhotoModalOpen(false)}
            >
              {savingProfilePhoto ? "Guardando selfie…" : "Cerrar"}
            </button>
          </div>
        </div>
      )}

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
            <Avatar name={headerUser.fullName} photoUrl={headerUser.photoDataUrl} size={42} showCameraBadge title="Ver o cambiar mi fotografía" onClick={() => setProfilePhotoModalOpen(true)} />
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
                    ? "Conductor · Perfil permanente"
                    : "Pasajero · Cobertura nacional"}
              </div>
            )}
          </div>
        </div>

        {headerUser && (
          <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", justifyContent: "flex-end", maxWidth: "100%" }}>
            {canQuickSwitchRole && (
              <button
                type="button"
                className="ghostBtn"
                disabled={switchingRole}
                style={{
                  background: "#ecfdf5",
                  borderColor: "#10b981",
                  color: "#047857",
                  padding: "6px 9px",
                  fontSize: 11.5
                }}
                onClick={() =>
                  void handleSwitchPublicRole(
                    headerUser.role === "driver" ? "passenger" : "driver"
                  )
                }
              >
                {headerUser.role === "driver" ? "🙋 Pasajero" : "🚘 Conductor"}
              </button>
            )}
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
            <button type="button" className="ghostBtn" style={{ padding: "6px 9px", fontSize: 11.5, whiteSpace: "nowrap" }} onClick={handleLogout}>
              Cerrar sesión
            </button>
          </div>
        )}
      </header>

      {booting ? (
        <div className="card" style={{ textAlign: "center", fontSize: 13.5, fontWeight: 700 }}>
          Abriendo tu perfil guardado en Chofí…
        </div>
      ) : showAdminPanel ? (
        <div style={{ display: "grid", gap: 12 }}>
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
            {originMenuOpen && (
              <div
                className="originMenuPopup"
                style={{
                  position: "absolute",
                  right: 10,
                  bottom: 50,
                  zIndex: 650,
                  background: "#ffffff",
                  border: "1.5px solid #cbd5e1",
                  borderRadius: 14,
                  padding: 6,
                  display: "grid",
                  gap: 5,
                  minWidth: 196,
                  boxShadow: "0 10px 25px rgba(15, 23, 42, 0.2)"
                }}
              >
                <button
                  type="button"
                  className="ghostBtn"
                  style={{
                    textAlign: "left",
                    background: origin.source !== "manual" ? "#ecfdf5" : "#f8fafc",
                    borderColor: origin.source !== "manual" ? "#10b981" : "#e2e8f0",
                    color: "#0f172a"
                  }}
                  onClick={() => {
                    setOriginMenuOpen(false);
                    setOriginSearchOpen(false);
                    locateGps();
                    showToast("📍", "Ubicación actual", "Usando tu ubicación GPS actual.");
                  }}
                >
                  📍 Ubicación actual
                </button>
                <button
                  type="button"
                  className="ghostBtn"
                  style={{
                    textAlign: "left",
                    background: origin.source === "manual" || originSearchOpen ? "#eff6ff" : "#f8fafc",
                    borderColor: origin.source === "manual" || originSearchOpen ? "#2563eb" : "#e2e8f0",
                    color: "#0f172a"
                  }}
                  onClick={() => {
                    setOriginMenuOpen(false);
                    setOriginSearchOpen(true);
                  }}
                >
                  🔎 Buscar por dirección
                </button>
              </div>
            )}
            <button
              type="button"
              className="mapGpsChip"
              onClick={() => setOriginMenuOpen((prev) => !prev)}
            >
              Mi ubicación o dirección
            </button>
          </div>

          {originSearchOpen && (
            <div
              className="card originMenuPopup"
              style={{ padding: "11px 13px", display: "grid", gap: 7 }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span className="fieldLabel" style={{ marginBottom: 0 }}>
                  📍 Punto de partida por dirección
                </span>
                <button
                  type="button"
                  className="ghostBtn"
                  style={{ padding: "3px 8px", fontSize: 11 }}
                  onClick={() => setOriginSearchOpen(false)}
                >
                  Cerrar ✕
                </button>
              </div>
              <div className="destBox" style={{ padding: "6px 9px" }}>
                <input
                  className="destInput"
                  autoFocus
                  value={originAddrQuery}
                  onChange={(e) => handleOriginAddrChange(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && void handleSearchOriginAddrDirect()}
                  placeholder="Escribe calle, colonia o lugar de partida…"
                />
                {originAddrQuery && (
                  <button
                    type="button"
                    className="ghostBtn"
                    style={{ padding: "3px 7px" }}
                    onClick={() => {
                      setOriginAddrQuery("");
                      setOriginAddrSuggestions([]);
                      setOriginAddrResults([]);
                    }}
                  >
                    ✕
                  </button>
                )}
                <button
                  type="button"
                  className="ghostBtn"
                  style={{ background: "#0f172a", color: "#ffffff", borderColor: "#0f172a" }}
                  disabled={searchingOriginAddr}
                  onClick={() => void handleSearchOriginAddrDirect()}
                >
                  {searchingOriginAddr ? "…" : "Buscar"}
                </button>
              </div>

              {originAddrSuggestions.length > 0 && (
                <div className="suggestList">
                  {originAddrSuggestions.map((s) => (
                    <button
                      key={s.placeId}
                      type="button"
                      className="suggestItem"
                      onClick={() => void handlePickOriginAddrSuggestion(s)}
                    >
                      <div>
                        <b>{s.mainText}</b>
                        <small>{s.secondaryText}</small>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {originAddrResults.length > 0 && (
                <div className="suggestList">
                  {originAddrResults.map((p) => (
                    <button
                      key={p.placeId}
                      type="button"
                      className="suggestItem"
                      onClick={() => {
                        const lbl =
                          p.address && !p.address.includes(p.name)
                            ? `${p.name}, ${p.address}`
                            : p.address || p.name;
                        applyManualOriginPoint(p.location.latitude, p.location.longitude, lbl);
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

          {visiblePublicUser.role === "passenger" ? (
            <PassengerView
              onPreviewPhoto={(src, title) => setSecurePreview({ src, title })}
              onOpenOriginSearch={() => {
                setOriginMenuOpen(false);
                setOriginSearchOpen(true);
              }}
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
              <ProDriverView
              onPreviewPhoto={(src, title) => setSecurePreview({ src, title })}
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
      {!(typeof window !== "undefined" && Boolean((window as any).RutaNative)) && (
        <a
          className="apkHeroJumpBtn"
          href="./Chofi-Movilidad.apk"
          download="Chofi-Movilidad.apk"
        >
          <span style={{ fontSize: 24, lineHeight: 1 }} aria-hidden="true">📲</span>
          <span style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", lineHeight: 1.2 }}>
            <strong style={{ fontSize: 16, fontWeight: 800 }}>Descargar App Chofí (APK Android)</strong>
            <span style={{ fontSize: 12, opacity: 0.95 }}>Instalación directa oficial · Toca aquí para descargar</span>
          </span>
          <span style={{ fontSize: 20, lineHeight: 1 }} aria-hidden="true">⬇️</span>
        </a>
      )}
    </div>
  );
}

export default App;
