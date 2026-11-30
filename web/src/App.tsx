import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CarFront,
  CheckCircle2,
  CircleDollarSign,
  Clock3,
  Crosshair,
  ExternalLink,
  FileImage,
  LocateFixed,
  LogIn,
  LogOut,
  MapPin,
  Navigation,
  PhoneCall,
  RefreshCw,
  Route,
  Search,
  Settings,
  Share2,
  ShieldCheck,
  X,
  XCircle
} from "lucide-react";
import {
  api,
  ApiError,
  getActiveApiBase,
  isDemoMode,
  isLiveServerConfigured,
  saveCustomApiBase,
  setDemoMode,
  type Application,
  type ApplicationDetail,
  type DriverStatus
} from "./api";
import {
  decodePolyline,
  formatDurationLabel,
  normalizeMexicanPhone,
  projectPolylineToSvg,
  sanitizeCsvCell
} from "./utils";

declare global {
  interface Window {
    RutaNative?: {
      startTracking: (rideId: string, accessToken: string) => boolean;
      stopTracking: () => boolean;
      registerPushToken: (accessToken: string) => boolean;
      getApiBase?: () => string;
      setApiBase?: (url: string) => boolean;
    };
  }
}

type AppMode = "admin" | "driver" | "signup" | "passenger" | "passengerSignup";

type ModalState =
  | { kind: "serverConfig" }
  | { kind: "sos"; rideId: string }
  | { kind: "incident"; rideId: string }
  | { kind: "adminIncident"; incidentId: string; currentStatus: string; currentNotes: string }
  | {
      kind: "sanction";
      driverAppId: string;
      driverName: string;
      sanctionType: "warning" | "suspension";
    }
  | {
      kind: "liftSanction";
      driverAppId: string;
      driverName: string;
      sanctionId: string;
    }
  | null;

const labels: Record<DriverStatus, string> = {
  incomplete: "Incompleto",
  pending: "Pendiente",
  documentation_incomplete: "Documentación incompleta",
  under_review: "En revisión",
  correction_required: "Requiere corrección",
  authorized: "Autorizado",
  rejected: "Rechazado",
  suspended: "Suspendido"
};

const roleLabels: Record<string, string> = {
  passenger: "Pasajero",
  driver: "Conductor",
  admin: "Administrador"
};

const incidentCategoryLabels: Record<string, string> = {
  safety: "Seguridad",
  conduct: "Conducta",
  vehicle: "Vehículo",
  payment: "Pago",
  route: "Ruta",
  other: "Otro",
  SOS: "Alerta SOS"
};

const incidentStatusLabels: Record<string, string> = {
  alert: "Alerta activa",
  open: "Abierto",
  reviewing: "En revisión",
  resolved: "Resuelto",
  dismissed: "Descartado"
};

const statusClass = (s: DriverStatus) =>
  s === "authorized"
    ? "green"
    : s === "rejected" || s === "suspended"
      ? "red"
      : s === "correction_required" || s === "documentation_incomplete"
        ? "amber"
        : "blue";

const localDateISO = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate()
  ).padStart(2, "0")}`;

function readSessionValue(key: string): string {
  try {
    return sessionStorage.getItem(key) || "";
  } catch {
    return "";
  }
}

function writeSessionValue(key: string, value: string) {
  try {
    sessionStorage.setItem(key, value);
  } catch {
    // Ignore storage quota errors in restricted WebViews
  }
}

function removeSessionValue(key: string) {
  try {
    sessionStorage.removeItem(key);
  } catch {
    // Ignore storage errors
  }
}

function App() {
  const [role, setRole] = useState<string>(() => readSessionValue("ruta_role"));
  const [mode, setMode] = useState<AppMode>(() => {
    const savedRole = readSessionValue("ruta_role");
    return savedRole === "admin" ? "admin" : savedRole === "driver" ? "driver" : "passenger";
  });
  const [token, setToken] = useState(() => readSessionValue("ruta_access_token"));
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [signupName, setSignupName] = useState("");
  const [signupOtpSent, setSignupOtpSent] = useState(false);
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [applications, setApplications] = useState<Application[]>([]);
  const [selected, setSelected] = useState("");
  const [detail, setDetail] = useState<ApplicationDetail | null>(null);
  const [statusFilter, setStatusFilter] = useState("");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [reason, setReason] = useState("");
  const [applicationId, setApplicationId] = useState("");
  const [driverApplicationStatus, setDriverApplicationStatus] = useState<DriverStatus | null>(null);
  const [driverRejectionReason, setDriverRejectionReason] = useState<string | null>(null);
  const [driverDocuments, setDriverDocuments] = useState<
    { type: string; verificationStatus: string }[]
  >([]);
  const [front, setFront] = useState<File | null>(null);
  const [back, setBack] = useState<File | null>(null);
  const [passengerName, setPassengerName] = useState("");
  const [passengerSignupSent, setPassengerSignupSent] = useState(false);
  const [origin, setOrigin] = useState<{ latitude: number; longitude: number } | null>(null);
  const [originLabel, setOriginLabel] = useState("");
  const [locationBusy, setLocationBusy] = useState(false);
  const [destinationQuery, setDestinationQuery] = useState("");
  const [places, setPlaces] = useState<
    { placeId: string; name: string; address: string; location: { latitude: number; longitude: number } }[]
  >([]);
  const [destination, setDestination] = useState<{ latitude: number; longitude: number } | null>(
    null
  );
  const [destinationLabel, setDestinationLabel] = useState("");
  const [routes, setRoutes] = useState<
    {
      quoteId: string;
      distanceMeters: number;
      distanceKm: number;
      duration: string;
      encodedPolyline: string;
      priceMxn: number;
      expiresAt: string;
    }[]
  >([]);
  const [selectedQuote, setSelectedQuote] = useState("");
  const [passengerCount, setPassengerCount] = useState(1);
  const [rideId, setRideId] = useState("");
  const [ride, setRide] = useState<any>(null);
  const [driverLocation, setDriverLocation] = useState<any>(null);
  const [rideBusy, setRideBusy] = useState(false);
  const [driverRides, setDriverRides] = useState<any[]>([]);
  const [driverActiveRide, setDriverActiveRide] = useState<any>(null);
  const [chatMessages, setChatMessages] = useState<
    { id: string; sender_id: string; is_mine: boolean; body: string; created_at: string }[]
  >([]);
  const [chatDraft, setChatDraft] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const [ratingStars, setRatingStars] = useState(5);
  const [ratingComment, setRatingComment] = useState("");
  const [ratingStatus, setRatingStatus] = useState<any>(null);
  const [ratingBusy, setRatingBusy] = useState(false);
  const [adminIncidents, setAdminIncidents] = useState<any[]>([]);
  const [adminSummary, setAdminSummary] = useState<any>(null);
  const [adminRoster, setAdminRoster] = useState<any[]>([]);
  const [adminMonitoredRides, setAdminMonitoredRides] = useState<any[]>([]);
  const [monitorUpdatedAt, setMonitorUpdatedAt] = useState<string>("");
  const [reportFrom, setReportFrom] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 29);
    return localDateISO(d);
  });
  const [reportTo, setReportTo] = useState(() => localDateISO(new Date()));
  const [reportGroup, setReportGroup] = useState<"day" | "week" | "month">("day");
  const [adminReport, setAdminReport] = useState<any>(null);
  const [reportBusy, setReportBusy] = useState(false);
  const [activeShare, setActiveShare] = useState<{ rideId: string; shareId: string } | null>(null);

  // Estados de modales accesibles en página (sin window.prompt / window.confirm)
  const [modal, setModal] = useState<ModalState>(null);
  const [modalCategory, setModalCategory] = useState("safety");
  const [modalStatus, setModalStatus] = useState("reviewing");
  const [modalText, setModalText] = useState("");
  const [modalBusy, setModalBusy] = useState(false);
  const [demoActive, setDemoActive] = useState(() => isDemoMode());
  const [liveConfigured, setLiveConfigured] = useState(() => isLiveServerConfigured());
  const [serverUrlDraft, setServerUrlDraft] = useState(() => {
    const cur = getActiveApiBase();
    return cur.includes("localhost") || cur.includes(".invalid") ? "" : cur;
  });

  const normalizedPhone = useMemo(() => normalizeMexicanPhone(phone), [phone]);

  const chatRideId =
    mode === "passenger" && ride && ["accepted", "in_progress"].includes(ride.status)
      ? rideId
      : mode === "driver" &&
          driverActiveRide &&
          ["accepted", "in_progress"].includes(driverActiveRide.status)
        ? driverActiveRide.id
        : "";

  const activePolylineSvg = useMemo(() => {
    const chosenRoute = routes.find((r) => r.quoteId === selectedQuote);
    const encoded = chosenRoute?.encodedPolyline || ride?.route_polyline || "";
    if (!encoded) return null;
    return projectPolylineToSvg(decodePolyline(encoded));
  }, [routes, selectedQuote, ride?.route_polyline]);

  const filtered = useMemo(
    () =>
      applications.filter((a) =>
        `${a.id} ${a.user_id} ${a.full_name || ""}`.toLowerCase().includes(query.toLowerCase())
      ),
    [applications, query]
  );

  const handleLogout = useCallback((customNotice = "Sesión cerrada correctamente.") => {
    window.RutaNative?.stopTracking();
    setDemoMode(false);
    setDemoActive(false);
    removeSessionValue("ruta_access_token");
    removeSessionValue("ruta_role");
    removeSessionValue("ruta_active_ride_id");
    setToken("");
    setRole("");
    setOtp("");
    setOtpSent(false);
    setSignupOtpSent(false);
    setPassengerSignupSent(false);
    setApplications([]);
    setSelected("");
    setDetail(null);
    setApplicationId("");
    setDriverApplicationStatus(null);
    setDriverRejectionReason(null);
    setDriverDocuments([]);
    setRideId("");
    setRide(null);
    setDriverLocation(null);
    setRoutes([]);
    setSelectedQuote("");
    setDriverRides([]);
    setDriverActiveRide(null);
    setChatMessages([]);
    setRatingStatus(null);
    setAdminIncidents([]);
    setAdminSummary(null);
    setAdminRoster([]);
    setAdminMonitoredRides([]);
    setAdminReport(null);
    setActiveShare(null);
    setModal(null);
    setMode("passenger");
    setNotice(customNotice);
  }, []);

  useEffect(() => {
    const onUnauthorized = (event: Event) => {
      const detailMsg = (event as CustomEvent<{ message?: string }>).detail?.message;
      handleLogout(detailMsg || "Tu sesión ya no está activa. Inicia sesión nuevamente.");
    };
    window.addEventListener("ruta:unauthorized", onUnauthorized);
    return () => window.removeEventListener("ruta:unauthorized", onUnauthorized);
  }, [handleLogout]);

  useEffect(() => {
    if (!modal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !modalBusy) setModal(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [modal, modalBusy]);

  function enterDemoProfile(targetRole: "passenger" | "driver" | "admin") {
    setDemoMode(true);
    setDemoActive(true);
    const demoTok = `demo-token-${targetRole}`;
    writeSessionValue("ruta_access_token", demoTok);
    writeSessionValue("ruta_role", targetRole);
    setRole(targetRole);
    setToken(demoTok);
    if (targetRole === "passenger" && !origin) {
      setOrigin({ latitude: 19.0428, longitude: -98.1985 });
      setOriginLabel("Centro Histórico de Puebla (19.04280, -98.19850)");
    }
    setMode(targetRole);
    setModal(null);
    setNotice(
      `Modo Demo Local activo (${roleLabels[targetRole]}). Datos simulados en el dispositivo; vincula tu servidor HTTPS para operar en vivo.`
    );
  }

  function openServerConfigModal() {
    const cur = getActiveApiBase();
    setServerUrlDraft(cur.includes("localhost") || cur.includes(".invalid") ? "" : cur);
    setModal({ kind: "serverConfig" });
  }

  function applyServerConfig() {
    if (!saveCustomApiBase(serverUrlDraft)) {
      setNotice("Ingresa una dirección HTTPS válida (ej. https://api.tudominio.mx/api).");
      return;
    }
    const configured = isLiveServerConfigured();
    setLiveConfigured(configured);
    if (serverUrlDraft.trim()) {
      handleLogout(`Servidor API conectado: ${getActiveApiBase()}. Inicia sesión con SMS.`);
    } else {
      handleLogout("Configuración de servidor restablecida.");
    }
  }

  async function loadList() {
    setBusy(true);
    try {
      const result = await api.listApplications(statusFilter || undefined);
      setApplications(result.applications);
      if (selected && !result.applications.some((a) => a.id === selected)) setSelected("");
      setNotice("");
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function loadDetail(id: string) {
    setSelected(id);
    try {
      setDetail(await api.getApplication(id));
      setNotice("");
    } catch (e) {
      setDetail(null);
      setNotice((e as Error).message);
    }
  }

  async function loadAdminReport() {
    setReportBusy(true);
    try {
      setAdminReport(await api.adminReports(reportFrom, reportTo, reportGroup));
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setReportBusy(false);
    }
  }

  function exportAdminReport() {
    if (!adminReport) return;
    const rows = [
      ["Indicador", "Valor"],
      ["Solicitudes", adminReport.totals.requested],
      ["Aceptados", adminReport.totals.accepted],
      ["En curso", adminReport.totals.in_progress],
      ["Completados", adminReport.totals.completed],
      ["Cancelados", adminReport.totals.cancelled],
      ["Tasa de cancelación (%)", adminReport.totals.cancellation_rate_percent],
      ["Importe bruto completado (MXN)", adminReport.totals.gross_driver_fare_mxn],
      [],
      ["Periodo", "Solicitudes", "Completados", "Cancelados", "Importe bruto (MXN)"],
      ...adminReport.timeline.map((x: any) => [
        x.period,
        x.requested,
        x.completed,
        x.cancelled,
        x.gross_driver_fare_mxn
      ]),
      [],
      ["Conductor", "Viajes completados", "Importe bruto (MXN)"],
      ...adminReport.topDrivers.map((x: any) => [
        x.driver_name,
        x.completed_rides,
        x.gross_fare_mxn
      ])
    ];
    const csv = rows.map((row: any[]) => row.map(sanitizeCsvCell).join(",")).join("\r\n");
    const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `RUTA_reporte_${reportFrom}_${reportTo}.csv`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  useEffect(() => {
    if (token && window.RutaNative) window.RutaNative.registerPushToken(token);
  }, [token]);

  useEffect(() => {
    if (token && mode === "admin") {
      void loadList();
      api
        .adminSecurityIncidents()
        .then((r) => setAdminIncidents(r.incidents))
        .catch(() => setAdminIncidents([]));
      api.adminDashboardSummary().then(setAdminSummary).catch(() => setAdminSummary(null));
      api
        .adminDriverRoster()
        .then((r) => setAdminRoster(r.drivers))
        .catch(() => setAdminRoster([]));
      const refreshMonitor = () =>
        api
          .adminRideMonitor()
          .then((r) => {
            setAdminMonitoredRides(r.rides);
            setMonitorUpdatedAt(r.generatedAt);
          })
          .catch(() => setAdminMonitoredRides([]));
      refreshMonitor();
      const timer = window.setInterval(refreshMonitor, 10000);
      return () => window.clearInterval(timer);
    }
  }, [token, statusFilter, mode]);

  useEffect(() => {
    if (!token || mode !== "admin" || !reportFrom || !reportTo) return;
    let alive = true;
    api
      .adminReports(reportFrom, reportTo, reportGroup)
      .then((r) => {
        if (alive) setAdminReport(r);
      })
      .catch((e) => {
        if (alive) setNotice((e as Error).message);
      });
    return () => {
      alive = false;
    };
  }, [token, mode, reportFrom, reportTo, reportGroup]);

  useEffect(() => {
    if (selected && token && mode === "admin") void loadDetail(selected);
  }, [selected, token, mode]);

  useEffect(() => {
    if (token && mode === "driver") {
      void loadMyApplication();
      if (driverApplicationStatus === "authorized") void loadDriverRides();
    }
  }, [token, mode, driverApplicationStatus]);

  // Recupera el viaje activo del pasajero desde el servidor (o fallback de sessionStorage).
  useEffect(() => {
    if (!token || mode !== "passenger") return;
    let alive = true;
    const savedRideId = readSessionValue("ruta_active_ride_id");
    api
      .myActivePassengerRide()
      .then(async (res) => {
        if (!alive) return;
        if (res.ride) {
          setRideId(res.ride.id);
          setRide(res.ride);
          return;
        }
        if (savedRideId) {
          try {
            const saved = await api.getRide(savedRideId);
            if (!alive) return;
            setRideId(savedRideId);
            setRide(saved);
          } catch {
            if (alive) removeSessionValue("ruta_active_ride_id");
          }
        }
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [token, mode]);

  useEffect(() => {
    if (rideId) writeSessionValue("ruta_active_ride_id", rideId);
  }, [rideId]);

  useEffect(() => {
    if (!token || mode !== "driver" || driverApplicationStatus !== "authorized") return;
    let alive = true;
    let inFlight = false;
    const refresh = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const [available, active] = await Promise.all([
          api.availableRides(),
          api.myActiveDriverRide()
        ]);
        if (alive) {
          setDriverRides(available.rides);
          setDriverActiveRide(active.ride);
        }
      } catch (e) {
        if (alive) setNotice((e as Error).message);
      } finally {
        inFlight = false;
      }
    };
    void refresh();
    const timer = window.setInterval(() => {
      void refresh();
    }, 5000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [token, mode, driverApplicationStatus]);

  useEffect(() => {
    if (
      !token ||
      mode !== "driver" ||
      !driverActiveRide ||
      !["accepted", "in_progress"].includes(driverActiveRide.status)
    ) {
      window.RutaNative?.stopTracking();
      return;
    }
    if (window.RutaNative && !window.RutaNative.startTracking(driverActiveRide.id, token)) {
      setNotice("No se pudo iniciar el seguimiento GPS. Verifica los permisos de ubicación.");
    }
    return () => {
      window.RutaNative?.stopTracking();
    };
  }, [token, mode, driverActiveRide?.id, driverActiveRide?.status]);

  useEffect(() => {
    if (
      !token ||
      mode !== "driver" ||
      !driverActiveRide ||
      !["accepted", "in_progress"].includes(driverActiveRide.status)
    ) {
      return;
    }
    if (!navigator.geolocation) {
      setNotice("Activa GPS para compartir tu ubicación durante el servicio.");
      return;
    }
    let lastSent = 0;
    const watch = navigator.geolocation.watchPosition(
      (pos) => {
        if (Date.now() - lastSent < 5000) return;
        lastSent = Date.now();
        api
          .updateRideLocation(driverActiveRide.id, pos.coords.latitude, pos.coords.longitude)
          .catch((e) => setNotice((e as Error).message));
      },
      () => setNotice("No se pudo obtener GPS. Actívalo para compartir tu ubicación con el pasajero."),
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 15000 }
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, [token, mode, driverActiveRide?.id, driverActiveRide?.status]);

  useEffect(() => {
    if (token && mode === "passenger") locatePassenger();
  }, [token, mode]);

  useEffect(() => {
    if (
      !token ||
      mode !== "passenger" ||
      !rideId ||
      !ride ||
      !["available", "accepted", "in_progress"].includes(ride.status)
    ) {
      return;
    }
    let inFlight = false;
    const timer = window.setInterval(async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const r = await api.getRide(rideId);
        setRide(r);
        if (["accepted", "in_progress"].includes(r.status)) {
          const l = await api.getRideLocation(rideId);
          setDriverLocation(l.location);
        } else {
          setDriverLocation(null);
        }
      } catch (e) {
        setNotice((e as Error).message);
      } finally {
        inFlight = false;
      }
    }, 5000);
    return () => window.clearInterval(timer);
  }, [token, mode, rideId, ride?.status]);

  useEffect(() => {
    if (!token || !chatRideId) {
      setChatMessages([]);
      return;
    }
    let alive = true;
    let inFlight = false;
    const load = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const result = await api.getRideMessages(chatRideId);
        if (alive) setChatMessages(result.messages);
      } catch (e) {
        if (alive) setNotice((e as Error).message);
      } finally {
        inFlight = false;
      }
    };
    void load();
    const timer = window.setInterval(() => {
      void load();
    }, 3000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [token, chatRideId]);

  async function sendChatMessage() {
    const body = chatDraft.trim();
    if (!chatRideId || !body || chatBusy) return;
    setChatBusy(true);
    try {
      await api.sendRideMessage(chatRideId, body);
      setChatDraft("");
      const result = await api.getRideMessages(chatRideId);
      setChatMessages(result.messages);
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setChatBusy(false);
    }
  }

  function locatePassenger() {
    if (!navigator.geolocation) {
      setNotice("Este dispositivo no permite obtener ubicación. Activa un servicio de ubicación compatible.");
      return;
    }
    setLocationBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const point = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
        setOrigin(point);
        setOriginLabel(`Mi ubicación (${point.latitude.toFixed(5)}, ${point.longitude.toFixed(5)})`);
        setNotice("Ubicación obtenida. Puedes continuar con tu destino.");
        setLocationBusy(false);
      },
      (err) => {
        setNotice(
          err.code === 1
            ? "La ubicación es obligatoria para pedir un taxi. Autoriza el GPS en tu dispositivo."
            : "No pudimos obtener tu ubicación. Activa el GPS e inténtalo de nuevo."
        );
        setLocationBusy(false);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  }

  async function startPassengerSignup() {
    if (!normalizedPhone) return;
    try {
      await api.startPassengerSignup(normalizedPhone, passengerName.trim());
      setPassengerSignupSent(true);
      setNotice("Te enviamos un código SMS para verificar tu teléfono.");
    } catch (e) {
      setNotice((e as Error).message);
    }
  }

  async function finishPassengerSignup() {
    if (!normalizedPhone) return;
    try {
      const result = await api.verifyPassengerSignup(normalizedPhone, passengerName.trim(), otp.trim());
      writeSessionValue("ruta_access_token", result.accessToken);
      writeSessionValue("ruta_role", result.role);
      setRole(result.role);
      setToken(result.accessToken);
      setMode("passenger");
      setNotice("Cuenta de pasajero creada. Comparte tu ubicación para comenzar.");
    } catch (e) {
      setNotice((e as Error).message);
    }
  }

  async function searchDestination() {
    if (destinationQuery.trim().length < 2) {
      setNotice("Escribe un establecimiento o dirección para buscar.");
      return;
    }
    setRideBusy(true);
    try {
      const result = await api.searchPlaces(destinationQuery.trim());
      setPlaces(result.places);
      setDestination(null);
      setDestinationLabel("");
      setRoutes([]);
      setSelectedQuote("");
      if (!result.places.length) {
        setNotice("No encontramos ese destino. Prueba con el nombre completo o una dirección.");
      }
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setRideBusy(false);
    }
  }

  async function calculateRoutes() {
    if (!origin) {
      setNotice("Primero debes compartir tu ubicación GPS.");
      return;
    }
    if (!destination) {
      setNotice("Selecciona un destino de los resultados.");
      return;
    }
    setRideBusy(true);
    try {
      const result = await api.quoteRoute({ origin, destination, originLabel, destinationLabel });
      setRoutes(result.routes);
      setSelectedQuote(result.routes[0]?.quoteId || "");
      setNotice(`Google Maps encontró ${result.routes.length} ruta(s). Elige una antes de solicitar.`);
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setRideBusy(false);
    }
  }

  async function requestPassengerRide() {
    if (!origin || !destination || !selectedQuote) {
      setNotice("Debes tener ubicación, destino y una ruta seleccionada.");
      return;
    }
    setRideBusy(true);
    try {
      const result = await api.requestRide(selectedQuote, passengerCount);
      setRideId(result.id);
      setRide(await api.getRide(result.id));
      setRoutes([]);
      setNotice("Solicitud enviada. Tu viaje está disponible para conductores autorizados.");
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && e.data?.activeRideId) {
        const activeId = String(e.data.activeRideId);
        setRideId(activeId);
        try {
          setRide(await api.getRide(activeId));
        } catch {
          // Ignore secondary fetch error
        }
      }
      setNotice((e as Error).message);
    } finally {
      setRideBusy(false);
    }
  }

  async function cancelPassengerRide() {
    if (!rideId) return;
    setRideBusy(true);
    try {
      await api.cancelRide(rideId);
      setRide(await api.getRide(rideId));
      setNotice("Viaje cancelado.");
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setRideBusy(false);
    }
  }

  async function refreshPassengerRide() {
    if (!rideId) return;
    try {
      const r = await api.getRide(rideId);
      setRide(r);
      if (["accepted", "in_progress"].includes(r.status)) {
        const l = await api.getRideLocation(rideId);
        setDriverLocation(l.location);
      } else {
        setDriverLocation(null);
      }
    } catch (e) {
      setNotice((e as Error).message);
    }
  }

  async function sendOtp() {
    if (!normalizedPhone) return;
    try {
      await api.startOtp(normalizedPhone);
      setOtpSent(true);
      setNotice("Si el número está asociado a una cuenta activa, recibirás un código SMS.");
    } catch (e) {
      setNotice((e as Error).message);
    }
  }

  async function startDriverSignup() {
    if (!normalizedPhone) return;
    try {
      await api.startDriverSignup(normalizedPhone, signupName.trim());
      setSignupOtpSent(true);
      setNotice("Te enviamos un código SMS. Verifica tu número para crear tu solicitud.");
    } catch (e) {
      setNotice((e as Error).message);
    }
  }

  async function finishDriverSignup() {
    if (!normalizedPhone) return;
    try {
      const result = await api.verifyDriverSignup(normalizedPhone, signupName.trim(), otp.trim());
      writeSessionValue("ruta_access_token", result.accessToken);
      writeSessionValue("ruta_role", result.role);
      setRole(result.role);
      setToken(result.accessToken);
      setApplicationId(result.applicationId);
      setDriverApplicationStatus(result.status);
      setDriverDocuments([]);
      setMode("driver");
      setNotice(result.message);
    } catch (e) {
      setNotice((e as Error).message);
    }
  }

  async function verifyOtp() {
    if (!normalizedPhone) return;
    try {
      const result = await api.verifyOtp(normalizedPhone, otp.trim());
      writeSessionValue("ruta_access_token", result.accessToken);
      writeSessionValue("ruta_role", result.role);
      setRole(result.role);
      setToken(result.accessToken);
      setNotice(`Sesión iniciada con perfil: ${roleLabels[result.role] || result.role}.`);
      if (result.role === "driver") setMode("driver");
      else if (result.role === "admin") setMode("admin");
      else setMode("passenger");
    } catch (e) {
      setNotice((e as Error).message);
    }
  }

  async function act(fn: () => Promise<unknown>, success: string) {
    if (!detail) return;
    setBusy(true);
    try {
      await fn();
      setNotice(success);
      setReason("");
      await loadList();
      await loadDetail(detail.id);
      api.adminDashboardSummary().then(setAdminSummary).catch(() => undefined);
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function showDocument(documentId: string) {
    try {
      const { url } = await api.documentUrl(documentId);
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (e) {
      setNotice((e as Error).message);
    }
  }

  async function loadMyApplication() {
    try {
      const mine = await api.myDriverApplication();
      setApplicationId(mine.id);
      setDriverApplicationStatus(mine.status);
      setDriverRejectionReason(mine.rejection_reason || null);
      setDriverDocuments(mine.documents);
    } catch (e) {
      if ((e as Error).message.includes("Aún no tienes")) {
        try {
          const created = await api.createDriverApplication();
          setApplicationId(created.applicationId);
          setDriverApplicationStatus(created.status);
          setDriverRejectionReason(null);
          setDriverDocuments([]);
          setNotice("Solicitud de conductor creada. Ya puedes cargar ambos lados de tu INE.");
        } catch (createError) {
          setNotice((createError as Error).message);
        }
      } else {
        setNotice((e as Error).message);
      }
    }
  }

  async function loadDriverRides() {
    try {
      const [available, active] = await Promise.all([
        api.availableRides(),
        api.myActiveDriverRide()
      ]);
      setDriverRides(available.rides);
      setDriverActiveRide(active.ride);
    } catch (e) {
      setNotice((e as Error).message);
    }
  }

  async function acceptDriverRide(id: string) {
    setRideBusy(true);
    try {
      const result = await api.acceptRide(id);
      setDriverActiveRide((result as any).ride);
      setNotice("Viaje aceptado. Comparte tu ubicación GPS durante el servicio.");
      await loadDriverRides();
    } catch (e) {
      setNotice((e as Error).message);
      await loadDriverRides();
    } finally {
      setRideBusy(false);
    }
  }

  async function changeDriverRide(action: "arrived" | "start" | "complete") {
    if (!driverActiveRide) return;
    setRideBusy(true);
    try {
      if (action === "arrived") await api.markDriverArrived(driverActiveRide.id);
      else if (action === "start") await api.startRide(driverActiveRide.id);
      else await api.completeRide(driverActiveRide.id);
      setNotice(
        action === "arrived"
          ? "Llegada registrada."
          : action === "start"
            ? "Viaje iniciado."
            : "Viaje finalizado."
      );
      await loadDriverRides();
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setRideBusy(false);
    }
  }

  function openSosModal(targetRideId: string) {
    if (!targetRideId) return;
    setModal({ kind: "sos", rideId: targetRideId });
  }

  async function confirmRideSOS() {
    if (!modal || modal.kind !== "sos") return;
    const targetRideId = modal.rideId;
    setModalBusy(true);
    const send = async (location?: { latitude: number; longitude: number }) => {
      try {
        const result = await api.sendRideSOS(targetRideId, location);
        setNotice(result.message);
        setModal(null);
      } catch (e) {
        setNotice((e as Error).message);
      } finally {
        setModalBusy(false);
      }
    };
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (p) => void send({ latitude: p.coords.latitude, longitude: p.coords.longitude }),
        () => void send(),
        { enableHighAccuracy: true, timeout: 5000, maximumAge: 10000 }
      );
    } else {
      await send();
    }
  }

  async function shareRide(id: string) {
    try {
      if (activeShare) await api.revokeRideShare(activeShare.rideId, activeShare.shareId);
      const result = await api.createRideShare(id);
      setActiveShare({ rideId: id, shareId: result.id });
      if (navigator.share) {
        await navigator.share({
          title: "Seguimiento de viaje RUTA",
          text: "Consulta el estado y ubicación de mi viaje.",
          url: result.url
        });
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(result.url);
        setNotice("Enlace de seguimiento copiado al portapapeles. Vence en 12 horas.");
      } else {
        setNotice(`Enlace temporal creado (12 h): ${result.url}`);
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") setNotice((e as Error).message);
    }
  }

  async function revokeShare() {
    if (!activeShare) return;
    try {
      await api.revokeRideShare(activeShare.rideId, activeShare.shareId);
      setActiveShare(null);
      setNotice("Enlace de seguimiento revocado.");
    } catch (e) {
      setNotice((e as Error).message);
    }
  }

  function openIncidentModal(targetRideId: string) {
    setModalCategory("safety");
    setModalText("");
    setModal({ kind: "incident", rideId: targetRideId });
  }

  async function submitIncidentModal() {
    if (!modal || modal.kind !== "incident") return;
    const desc = modalText.trim();
    if (desc.length < 10) {
      setNotice("La descripción del incidente debe tener al menos 10 caracteres.");
      return;
    }
    setModalBusy(true);
    try {
      const result = await api.reportRideIncident(modal.rideId, modalCategory, desc);
      setNotice(result.message);
      setModal(null);
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setModalBusy(false);
    }
  }

  function openAdminIncidentModal(incident: any) {
    setModalStatus(
      ["open", "reviewing", "resolved", "dismissed"].includes(incident.status)
        ? incident.status
        : "reviewing"
    );
    setModalText(incident.admin_notes || "");
    setModal({
      kind: "adminIncident",
      incidentId: incident.id,
      currentStatus: incident.status,
      currentNotes: incident.admin_notes || ""
    });
  }

  async function submitAdminIncidentModal() {
    if (!modal || modal.kind !== "adminIncident") return;
    setModalBusy(true);
    try {
      await api.updateSecurityIncident(modal.incidentId, modalStatus, modalText.trim());
      const [inc, sum] = await Promise.all([
        api.adminSecurityIncidents(),
        api.adminDashboardSummary()
      ]);
      setAdminIncidents(inc.incidents);
      setAdminSummary(sum);
      setNotice("Seguimiento del reporte actualizado.");
      setModal(null);
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setModalBusy(false);
    }
  }

  function openSanctionModal(
    driverAppId: string,
    driverName: string,
    sanctionType: "warning" | "suspension"
  ) {
    setModalText("");
    setModal({ kind: "sanction", driverAppId, driverName, sanctionType });
  }

  async function submitSanctionModal() {
    if (!modal || modal.kind !== "sanction") return;
    const note = modalText.trim();
    if (note.length < 5) {
      setNotice("Indica un motivo de al menos 5 caracteres.");
      return;
    }
    setModalBusy(true);
    try {
      await api.addDriverSanction(modal.driverAppId, modal.sanctionType, note);
      setNotice(
        modal.sanctionType === "suspension" ? "Conductor suspendido." : "Advertencia registrada."
      );
      const [rr, sum] = await Promise.all([
        api.adminDriverRoster(),
        api.adminDashboardSummary()
      ]);
      setAdminRoster(rr.drivers);
      setAdminSummary(sum);
      await loadList();
      setModal(null);
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setModalBusy(false);
    }
  }

  async function prepareLiftSanctionModal(driverAppId: string, driverName: string) {
    try {
      const history = await api.listDriverSanctions(driverAppId);
      const active = history.sanctions.find(
        (x: any) => !x.lifted_at && x.sanction_type === "suspension"
      );
      if (!active) {
        setNotice("No se encontró una suspensión activa para este expediente.");
        return;
      }
      setModalText("");
      setModal({
        kind: "liftSanction",
        driverAppId,
        driverName,
        sanctionId: active.id
      });
    } catch (e) {
      setNotice((e as Error).message);
    }
  }

  async function submitLiftSanctionModal() {
    if (!modal || modal.kind !== "liftSanction") return;
    const note = modalText.trim();
    if (note.length < 5) {
      setNotice("Indica un motivo de al menos 5 caracteres para levantar la suspensión.");
      return;
    }
    setModalBusy(true);
    try {
      const result = (await api.liftDriverSanction(
        modal.driverAppId,
        modal.sanctionId,
        note
      )) as { note: string };
      setNotice(result.note);
      const [rr, sum] = await Promise.all([
        api.adminDriverRoster(),
        api.adminDashboardSummary()
      ]);
      setAdminRoster(rr.drivers);
      setAdminSummary(sum);
      await loadList();
      setModal(null);
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setModalBusy(false);
    }
  }

  async function submitRideRating(id: string) {
    if (!id || ratingStars < 1 || ratingStars > 5) return;
    setRatingBusy(true);
    try {
      const result = await api.submitRideRating(id, ratingStars, ratingComment);
      setRatingStatus({
        completed: true,
        ratedByMe: true,
        myRating: result.rating,
        rateeAverage: result.ratedUser.average,
        rateeRatingCount: result.ratedUser.count
      });
      setRatingComment("");
      setNotice(
        `Gracias por calificar. Promedio recibido: ${result.ratedUser.average.toFixed(2)} de 5 (${result.ratedUser.count} evaluación(es)).`
      );
      if (mode === "driver") await loadDriverRides();
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setRatingBusy(false);
    }
  }

  async function upload(side: "front" | "back", file: File | null) {
    if (!file) {
      setNotice("Selecciona una fotografía antes de subirla.");
      return;
    }
    setBusy(true);
    try {
      const id = applicationId || (await api.createDriverApplication()).applicationId;
      setApplicationId(id);
      await api.uploadDocument(id, side, file);
      setNotice(
        `Fotografía del ${side === "front" ? "frente" : "reverso"} enviada. Queda pendiente de revisión.`
      );
      if (side === "front") setFront(null);
      else setBack(null);
      await loadMyApplication();
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (mode === "passenger" && rideId && ride?.status === "completed") {
      api.getRideRatingStatus(rideId).then(setRatingStatus).catch(() => setRatingStatus(null));
    } else if (mode === "driver" && driverActiveRide?.status === "completed") {
      api
        .getRideRatingStatus(driverActiveRide.id)
        .then(setRatingStatus)
        .catch(() => setRatingStatus(null));
    } else {
      setRatingStatus(null);
    }
  }, [mode, rideId, ride?.status, driverActiveRide?.id, driverActiveRide?.status]);

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <div className="brandIcon">
            <CarFront size={24} />
          </div>
          <div>
            <b>RUTA</b>
            <small>Movilidad local</small>
          </div>
        </div>
        <nav aria-label="Navegación principal">
          {(!token || role === "passenger") && (
            <button
              className={mode === "passenger" || mode === "passengerSignup" ? "nav active" : "nav"}
              onClick={() => setMode(token ? "passenger" : "passengerSignup")}
            >
              Pedir taxi
            </button>
          )}
          {(!token || role === "driver") && (
            <button
              className={mode === "driver" || mode === "signup" ? "nav active" : "nav"}
              onClick={() => setMode(token ? "driver" : "signup")}
            >
              Soy conductor
            </button>
          )}
          {(!token || role === "admin") && (
            <button
              className={mode === "admin" ? "nav active" : "nav"}
              onClick={() => setMode("admin")}
            >
              Administración
            </button>
          )}
          <button
            type="button"
            className={demoActive ? "secondary small demoPillBtn" : "secondary small"}
            onClick={openServerConfigModal}
            title="Configurar URL del servidor API o usar Modo Demo"
          >
            <Settings size={14} /> {demoActive ? "Modo Demo" : liveConfigured ? "API en vivo" : "Servidor"}
          </button>
          {token && (
            <div className="sessionBar">
              <span className="pill blue">{roleLabels[role] || "Sesión activa"}</span>
              <button
                type="button"
                className="secondary small logoutBtn"
                onClick={() => handleLogout()}
                title="Cerrar sesión en este dispositivo"
              >
                <LogOut size={14} /> Salir
              </button>
            </div>
          )}
        </nav>
      </header>

      <main>
        <section className="intro">
          <div>
            <span className="eyebrow">PLATAFORMA RUTA · V26.1</span>
            <h1>
              {mode === "admin"
                ? "Centro de administración"
                : mode === "signup"
                  ? "Regístrate como conductor"
                  : mode === "passengerSignup"
                    ? "Crea tu cuenta de pasajero"
                    : mode === "passenger"
                      ? "Pide tu taxi"
                      : "Panel del conductor"}
            </h1>
            <p>
              {mode === "admin"
                ? "Revisa expedientes INE, supervisa viajes activos, indicadores y seguridad operativa."
                : mode === "signup"
                  ? "Crea tu cuenta con tu celular. La autorización para conducir requiere revisión humana de INE."
                  : mode === "passengerSignup"
                    ? "Verifica tu celular mexicano por SMS y solicita viajes con tarifa transparente."
                    : mode === "passenger"
                      ? "Comparte tu ubicación, elige destino y confirma el precio congelado antes de solicitar."
                      : "Gestiona la documentación de tu INE y atiende viajes cuando tu cuenta esté autorizada."}
            </p>
          </div>
          <div className="secure">
            <ShieldCheck size={18} /> Tarifa fija $15 MXN/km · Sesión verificada
          </div>
        </section>

        {mode === "passengerSignup" && !token ? (
          <section className="card driverCard">
            <div className="sectionHead">
              <div>
                <h2>Registro de pasajero</h2>
                <p>Tu teléfono se verifica con un código SMS de un solo uso.</p>
              </div>
              <MapPin color="#2878c8" />
            </div>
            <div className="uploadGrid">
              <label className="uploadBox">
                <b>Nombre completo</b>
                <input
                  value={passengerName}
                  onChange={(e) => setPassengerName(e.target.value)}
                  placeholder="Tu nombre"
                  maxLength={120}
                />
              </label>
              <label className="uploadBox">
                <b>Celular (10 dígitos o +52)</b>
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Ej. 221 319 5743"
                  inputMode="tel"
                />
                {normalizedPhone && <small className="phoneHint">Formato: {normalizedPhone}</small>}
              </label>
            </div>
            <label className="privacy consent">
              <input
                type="checkbox"
                checked={privacyAccepted}
                onChange={(e) => setPrivacyAccepted(e.target.checked)}
              />
              <span>
                Acepto el aviso de privacidad de RUTA y autorizo el tratamiento de mis datos para
                gestionar mis viajes.
              </span>
            </label>
            {!passengerSignupSent ? (
              <button
                className="primary full"
                disabled={passengerName.trim().length < 3 || !normalizedPhone || !privacyAccepted}
                onClick={startPassengerSignup}
              >
                Enviar código SMS
              </button>
            ) : (
              <div className="tokenRow">
                <input
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                  placeholder="Código SMS"
                  inputMode="numeric"
                  maxLength={10}
                />
                <button
                  className="primary"
                  disabled={!/^\d{4,10}$/.test(otp.trim())}
                  onClick={finishPassengerSignup}
                >
                  Verificar y crear cuenta
                </button>
              </div>
            )}
            <div className="authSwitchRow">
              <span className="muted">¿Ya tienes una cuenta registrada en RUTA?</span>
              <button type="button" className="linkBtn" onClick={() => setMode("passenger")}>
                Iniciar sesión con SMS
              </button>
            </div>
          </section>
        ) : null}

        {mode === "signup" && !token ? (
          <section className="card driverCard">
            <div className="sectionHead">
              <div>
                <h2>Solicitud de registro de conductor</h2>
                <p>El registro es gratuito. No podrás recibir viajes hasta ser autorizado.</p>
              </div>
              <CarFront color="#2878c8" />
            </div>
            <div className="uploadGrid">
              <label className="uploadBox">
                <b>Nombre completo</b>
                <input
                  value={signupName}
                  onChange={(e) => setSignupName(e.target.value)}
                  placeholder="Como aparece en tu identificación INE"
                  maxLength={120}
                />
              </label>
              <label className="uploadBox">
                <b>Celular (10 dígitos o +52)</b>
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Ej. 221 319 5743"
                  inputMode="tel"
                />
                {normalizedPhone && <small className="phoneHint">Formato: {normalizedPhone}</small>}
              </label>
            </div>
            <label className="privacy consent">
              <input
                type="checkbox"
                checked={privacyAccepted}
                onChange={(e) => setPrivacyAccepted(e.target.checked)}
              />
              <span>
                Acepto el aviso de privacidad de RUTA y autorizo el tratamiento de mis datos para
                gestionar mi solicitud de registro.
              </span>
            </label>
            {!signupOtpSent ? (
              <button
                className="primary full"
                disabled={
                  signupName.trim().length < 3 || !normalizedPhone || !privacyAccepted || busy
                }
                onClick={startDriverSignup}
              >
                Enviar código SMS y continuar
              </button>
            ) : (
              <div className="tokenRow">
                <input
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                  placeholder="Código SMS"
                  inputMode="numeric"
                  maxLength={10}
                />
                <button
                  className="primary"
                  disabled={!/^\d{4,10}$/.test(otp.trim())}
                  onClick={finishDriverSignup}
                >
                  Verificar y crear cuenta
                </button>
              </div>
            )}
            <small className="muted">
              Después de verificar tu teléfono deberás cargar el frente y reverso de tu INE. La
              administración revisará tu expediente; el cupo operativo inicial es de 30 conductores
              autorizados.
            </small>
            <div className="authSwitchRow">
              <span className="muted">¿Ya registraste tu teléfono como conductor?</span>
              <button type="button" className="linkBtn" onClick={() => setMode("driver")}>
                Iniciar sesión
              </button>
            </div>
          </section>
        ) : !token && mode !== "passengerSignup" ? (
          <section className="auth card">
            <div className="authTitle">
              <LogIn size={18} />
              <b>Iniciar sesión con SMS</b>
              <span className="muted">Código de un solo uso</span>
            </div>
            <div className="tokenRow">
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Celular a 10 dígitos (ej. 221 319 5743)"
                inputMode="tel"
              />
              <button className="primary" onClick={sendOtp} disabled={!normalizedPhone}>
                Enviar código
              </button>
            </div>
            {normalizedPhone && (
              <small className="phoneHint">Se enviará SMS a {normalizedPhone}</small>
            )}
            {otpSent && (
              <div className="tokenRow">
                <input
                  value={otp}
                  onChange={(e) => setOtp(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && /^\d{4,10}$/.test(otp.trim()) && verifyOtp()}
                  placeholder="Código SMS recibido"
                  inputMode="numeric"
                  maxLength={10}
                />
                <button
                  className="primary"
                  onClick={verifyOtp}
                  disabled={!/^\d{4,10}$/.test(otp.trim())}
                >
                  Verificar e ingresar
                </button>
              </div>
            )}
            <div className="authFooter">
              <small className="muted">
                Solo pueden iniciar sesión números previamente vinculados a una cuenta RUTA. El rol
                lo determina el servidor.
              </small>
              <div className="authLinks">
                <button
                  type="button"
                  className="secondary small"
                  onClick={() => setMode("passengerSignup")}
                >
                  Soy nuevo pasajero
                </button>
                <button type="button" className="secondary small" onClick={() => setMode("signup")}>
                  Registrarme como conductor
                </button>
              </div>
            </div>
          </section>
        ) : null}

        {!token && !liveConfigured && (
          <section className="card demoBanner">
            <div>
              <b>Vista interactiva lista en este dispositivo</b>
              <p>
                Aún no se ha vinculado un servidor HTTPS en vivo. Puedes explorar las 3 vistas en{" "}
                <b>Modo Demo Local</b> o conectar la URL HTTPS de tu API sin recompilar la app.
              </p>
            </div>
            <div className="demoBannerActions">
              <button type="button" className="primary small" onClick={() => enterDemoProfile("passenger")}>
                Demo Pasajero
              </button>
              <button type="button" className="secondary small" onClick={() => enterDemoProfile("driver")}>
                Demo Conductor
              </button>
              <button type="button" className="secondary small" onClick={() => enterDemoProfile("admin")}>
                Demo Admin
              </button>
              <button type="button" className="secondary small" onClick={openServerConfigModal}>
                <Settings size={14} /> Conectar API
              </button>
            </div>
          </section>
        )}

        {notice && (
          <div className="notice" role="status" aria-live="polite">
            <span>{notice}</span>
            <button
              type="button"
              className="noticeDismiss"
              aria-label="Cerrar aviso"
              onClick={() => setNotice("")}
            >
              <X size={15} />
            </button>
          </div>
        )}

        {mode === "passenger" ? (
          <section className="passengerGrid">
            {!token ? (
              <section className="card passengerPanel">
                <h2>Comienza con RUTA</h2>
                <p>Inicia sesión arriba con tu celular o crea tu cuenta de pasajero en un minuto.</p>
                <button className="primary full" onClick={() => setMode("passengerSignup")}>
                  Crear cuenta de pasajero
                </button>
              </section>
            ) : (
              <>
                <section className="card passengerPanel">
                  <div className="sectionHead">
                    <div>
                      <h2>
                        <MapPin size={18} /> Punto de recogida
                      </h2>
                      <p>La ubicación GPS es obligatoria para pedir el taxi.</p>
                    </div>
                    <button
                      className="secondary small"
                      onClick={locatePassenger}
                      disabled={locationBusy}
                    >
                      <LocateFixed size={15} />
                      {locationBusy ? "Localizando…" : "Usar mi ubicación"}
                    </button>
                  </div>
                  <div className={origin ? "locationState ok" : "locationState"}>
                    <Crosshair size={18} />
                    <div>
                      <b>{origin ? "Ubicación obtenida" : "Ubicación pendiente"}</b>
                      <small>
                        {originLabel || "Activa el GPS y permite el acceso a la ubicación."}
                      </small>
                    </div>
                  </div>
                  <div className="mapFrame">
                    <iframe
                      title="Mapa de RUTA"
                      loading="lazy"
                      referrerPolicy="no-referrer-when-downgrade"
                      src={
                        destination
                          ? `https://www.google.com/maps?q=${destination.latitude},${destination.longitude}&z=16&output=embed`
                          : origin
                            ? `https://www.google.com/maps?q=${origin.latitude},${origin.longitude}&z=16&output=embed`
                            : "https://www.google.com/maps?q=Puebla,Mexico&z=12&output=embed"
                      }
                    />
                  </div>
                  <div className="fieldLabel">
                    Destino
                    <div className="tokenRow">
                      <input
                        value={destinationQuery}
                        onChange={(e) => setDestinationQuery(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && searchDestination()}
                        placeholder="Ej. Catedral de Puebla, Angelópolis o dirección"
                      />
                      <button className="primary" onClick={searchDestination} disabled={rideBusy}>
                        <Search size={16} /> Buscar
                      </button>
                    </div>
                  </div>
                  {places.length > 0 && (
                    <div className="placesList">
                      {places.map((place) => (
                        <button
                          key={place.placeId}
                          className={
                            destinationLabel === place.name ? "placeOption selected" : "placeOption"
                          }
                          onClick={() => {
                            setDestination(place.location);
                            setDestinationLabel(place.name);
                            setPlaces([]);
                            setRoutes([]);
                            setSelectedQuote("");
                          }}
                        >
                          <MapPin size={17} />
                          <span>
                            <b>{place.name}</b>
                            <small>{place.address}</small>
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                  {destination && (
                    <div className="destinationPicked">
                      <CheckCircle2 size={17} />
                      <span>
                        <b>Destino seleccionado:</b> {destinationLabel}
                      </span>
                    </div>
                  )}
                  <button
                    className="primary full"
                    disabled={!origin || !destination || rideBusy}
                    onClick={calculateRoutes}
                  >
                    <Route size={17} /> Calcular rutas y precio
                  </button>
                </section>

                <section className="card passengerPanel">
                  <div className="sectionHead">
                    <div>
                      <h2>
                        <Route size={18} /> Opciones de viaje
                      </h2>
                      <p>Tarifa única de $15.00 MXN por kilómetro.</p>
                    </div>
                    <span className="pill blue">Sin tarifa dinámica</span>
                  </div>

                  {activePolylineSvg && (
                    <div className="polylineCard" aria-label="Trazo geométrico de la ruta">
                      <div className="polylineLegend">
                        <span>
                          <i className="dot originDot" /> Origen
                        </span>
                        <span>
                          <i className="dot destDot" /> Destino
                        </span>
                      </div>
                      <svg viewBox="0 0 360 110" className="polylineSvg" role="img">
                        <path
                          d={activePolylineSvg.path}
                          fill="none"
                          stroke="#1976d2"
                          strokeWidth="3.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                        <circle
                          cx={activePolylineSvg.start.x}
                          cy={activePolylineSvg.start.y}
                          r="5"
                          fill="#25804e"
                        />
                        <circle
                          cx={activePolylineSvg.end.x}
                          cy={activePolylineSvg.end.y}
                          r="5"
                          fill="#d9383a"
                        />
                      </svg>
                    </div>
                  )}

                  {routes.length ? (
                    <>
                      <div className="routeChoices">
                        {routes.map((r, i) => (
                          <button
                            key={r.quoteId}
                            className={
                              selectedQuote === r.quoteId ? "routeChoice chosen" : "routeChoice"
                            }
                            onClick={() => setSelectedQuote(r.quoteId)}
                          >
                            <div>
                              <b>{i === 0 ? "Ruta recomendada" : `Alternativa ${i + 1}`}</b>
                              <small>
                                {(r.distanceMeters / 1000).toFixed(2)} km ·{" "}
                                {formatDurationLabel(r.duration)}
                              </small>
                            </div>
                            <strong>${r.priceMxn.toFixed(2)} MXN</strong>
                          </button>
                        ))}
                      </div>
                      <a
                        className="mapsRouteLink"
                        target="_blank"
                        rel="noreferrer"
                        href={`https://www.google.com/maps/dir/?api=1&origin=${origin?.latitude},${origin?.longitude}&destination=${destination?.latitude},${destination?.longitude}&travelmode=driving`}
                      >
                        <Navigation size={15} /> Abrir referencia en Google Maps{" "}
                        <ExternalLink size={13} />
                      </a>
                      <small className="muted">
                        Google Maps puede sugerir otra vía al navegar; el precio RUTA corresponde a
                        la alternativa seleccionada aquí.
                      </small>
                      <label className="fieldLabel">
                        Pasajeros
                        <select
                          value={passengerCount}
                          onChange={(e) => setPassengerCount(Number(e.target.value))}
                        >
                          {[1, 2, 3, 4, 5].map((n) => (
                            <option key={n} value={n}>
                              {n} {n === 1 ? "pasajero" : "pasajeros"}
                            </option>
                          ))}
                        </select>
                      </label>
                      <div className="fareNote">
                        <CircleDollarSign size={18} />
                        <span>
                          Precio calculado con metros reales de Google Routes. No se redondean
                          kilómetros al alza. El precio queda congelado al aceptar el conductor.
                        </span>
                      </div>
                      <button
                        className="primary full"
                        disabled={!selectedQuote || rideBusy}
                        onClick={requestPassengerRide}
                      >
                        Solicitar taxi
                      </button>
                    </>
                  ) : !ride ? (
                    <div className="empty">
                      <Route />
                      <b>Aún no hay una ruta calculada</b>
                      <span>Comparte tu ubicación, busca tu destino y calcula el precio.</span>
                    </div>
                  ) : null}

                  {ride && (
                    <div className="rideStatus">
                      <div className="sectionHead">
                        <div>
                          <h2>Estado de tu viaje</h2>
                          <p>
                            Folio {ride.id?.slice(0, 8)} · {ride.origin_label} →{" "}
                            {ride.destination_label}
                          </p>
                        </div>
                        <span
                          className={`pill ${
                            ride.status === "completed"
                              ? "green"
                              : ride.status === "cancelled"
                                ? "red"
                                : "blue"
                          }`}
                        >
                          {(
                            {
                              available: "Buscando conductor",
                              accepted: "Conductor asignado",
                              in_progress: "En camino",
                              completed: "Completado",
                              cancelled: "Cancelado"
                            } as Record<string, string>
                          )[ride.status] || ride.status}
                        </span>
                      </div>
                      <div className="rideFacts">
                        <span>
                          <small>Recorrido</small>
                          <b>{(Number(ride.route_meters) / 1000).toFixed(2)} km</b>
                        </span>
                        <span>
                          <small>Precio confirmado</small>
                          <b>${Number(ride.quoted_price_mxn).toFixed(2)} MXN</b>
                        </span>
                        <span>
                          <small>Pasajeros</small>
                          <b>{ride.passenger_count}</b>
                        </span>
                      </div>

                      {ride.status === "completed" && (
                        <div className="ratingPanel">
                          <div className="sectionHead">
                            <div>
                              <h3>Califica a tu conductor</h3>
                              <p>Tu opinión ayuda a mantener la calidad de RUTA.</p>
                            </div>
                            <span className="pill green">Viaje terminado</span>
                          </div>
                          {ratingStatus?.ratedByMe ? (
                            <div className="ratingThanks">
                              <b>¡Gracias por tu evaluación!</b>
                              <span>
                                Promedio del conductor:{" "}
                                {Number(ratingStatus.rateeAverage).toFixed(2)} / 5 ·{" "}
                                {ratingStatus.rateeRatingCount} evaluación(es)
                              </span>
                            </div>
                          ) : (
                            <>
                              <label>Tu calificación</label>
                              <div className="ratingStars">
                                {[1, 2, 3, 4, 5].map((n) => (
                                  <button
                                    type="button"
                                    key={n}
                                    className={n <= ratingStars ? "star selected" : "star"}
                                    onClick={() => setRatingStars(n)}
                                    aria-label={`${n} estrellas`}
                                  >
                                    ★
                                  </button>
                                ))}
                              </div>
                              <textarea
                                value={ratingComment}
                                maxLength={500}
                                onChange={(e) => setRatingComment(e.target.value)}
                                placeholder="Comentario opcional (máximo 500 caracteres)"
                              />
                              <button
                                className="primary full"
                                disabled={ratingBusy}
                                onClick={() => submitRideRating(rideId)}
                              >
                                Enviar calificación
                              </button>
                            </>
                          )}
                        </div>
                      )}

                      {ride.driver_arrived_at && (
                        <div className="destinationPicked">
                          <CheckCircle2 size={17} /> Tu conductor indicó que ya llegó al punto de
                          recogida (
                          {new Date(ride.driver_arrived_at).toLocaleTimeString("es-MX", {
                            hour: "2-digit",
                            minute: "2-digit"
                          })}
                          ).
                        </div>
                      )}

                      {driverLocation ? (
                        <div className="destinationPicked">
                          <Navigation size={17} /> Ubicación del conductor actualizada.{" "}
                          <a
                            target="_blank"
                            rel="noreferrer"
                            href={`https://www.google.com/maps?q=${driverLocation.latitude},${driverLocation.longitude}`}
                          >
                            Ver en Maps <ExternalLink size={13} />
                          </a>
                        </div>
                      ) : ride.status === "accepted" || ride.status === "in_progress" ? (
                        <p className="muted">
                          Esperando la ubicación reciente del conductor. La pantalla se actualiza
                          cada 5 segundos.
                        </p>
                      ) : null}

                      <div className="tokenRow">
                        <button className="secondary" onClick={refreshPassengerRide}>
                          Actualizar estado
                        </button>
                        {ride.status === "available" && (
                          <button
                            className="danger"
                            disabled={rideBusy}
                            onClick={cancelPassengerRide}
                          >
                            Cancelar solicitud
                          </button>
                        )}
                      </div>

                      {chatRideId && (
                        <div className="safetyActions">
                          <div className="sectionHead">
                            <div>
                              <h3>Seguridad del viaje</h3>
                              <p>Funciones disponibles mientras el servicio está activo.</p>
                            </div>
                            <ShieldCheck color="#2878c8" />
                          </div>
                          <button className="danger full" onClick={() => openSosModal(rideId)}>
                            <AlertTriangle size={16} /> SOS · Necesito ayuda
                          </button>
                          <button className="secondary full" onClick={() => shareRide(rideId)}>
                            <Share2 size={15} /> Compartir mi viaje
                          </button>
                          {activeShare?.rideId === rideId && (
                            <button className="secondary full" onClick={revokeShare}>
                              Revocar enlace compartido
                            </button>
                          )}
                          <button
                            className="secondary full"
                            onClick={() => openIncidentModal(rideId)}
                          >
                            Reportar incidente
                          </button>
                          <small className="muted">
                            SOS registra y notifica dentro de RUTA; en peligro inmediato llama al
                            911.
                          </small>
                        </div>
                      )}

                      {chatRideId && (
                        <div className="rideChat">
                          <div className="sectionHead">
                            <div>
                              <h3>Chat con tu conductor</h3>
                              <p>Conversación privada de este viaje.</p>
                            </div>
                            <span className="pill green">Privado</span>
                          </div>
                          <div className="chatMessages">
                            {chatMessages.length ? (
                              chatMessages.map((m) => (
                                <div
                                  key={m.id}
                                  className={`chatBubble ${m.is_mine ? "mine" : "theirs"}`}
                                >
                                  <small>
                                    {m.is_mine ? "Tú" : "Conductor"} ·{" "}
                                    {new Date(m.created_at).toLocaleTimeString("es-MX", {
                                      hour: "2-digit",
                                      minute: "2-digit"
                                    })}
                                  </small>
                                  <span>{m.body}</span>
                                </div>
                              ))
                            ) : (
                              <p className="muted">
                                Aún no hay mensajes. Puedes coordinarte con tu conductor aquí.
                              </p>
                            )}
                          </div>
                          <div className="chatComposer">
                            <input
                              value={chatDraft}
                              maxLength={1000}
                              onChange={(e) => setChatDraft(e.target.value)}
                              onKeyDown={(e) => e.key === "Enter" && sendChatMessage()}
                              placeholder="Escribe un mensaje…"
                            />
                            <button
                              className="primary"
                              disabled={!chatDraft.trim() || chatBusy}
                              onClick={sendChatMessage}
                            >
                              Enviar
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </section>
              </>
            )}
          </section>
        ) : null}

        {mode === "admin" ? (
          <div className="layout">
            <section className="mainCol">
              <div className="stats">
                <div className="stat card">
                  <span>Conductores autorizados</span>
                  <strong>
                    {adminSummary?.drivers.authorized ?? "—"}
                    <i>/{adminSummary?.capacity ?? 30}</i>
                  </strong>
                  <small>Capacidad operativa</small>
                </div>
                <div className="stat card">
                  <span>Solicitudes por atender</span>
                  <strong>{adminSummary?.drivers.pending ?? "—"}</strong>
                  <small>Requieren revisión documental</small>
                </div>
                <div className="stat card">
                  <span>Viajes activos</span>
                  <strong>{adminSummary?.rides.active ?? "—"}</strong>
                  <small>
                    Hoy completados: {adminSummary?.rides.completed_today ?? 0}
                  </small>
                </div>
                <div className="stat card">
                  <span>Incidentes abiertos</span>
                  <strong>{adminSummary?.openIncidents ?? "—"}</strong>
                  <small>Alertas que requieren seguimiento</small>
                </div>
              </div>

              <div className="card listCard">
                <div className="sectionHead">
                  <div>
                    <h2>Supervisión de viajes</h2>
                    <p>
                      Servicios activos y cancelaciones de las últimas 24 horas. Actualización cada
                      10 segundos.
                    </p>
                  </div>
                  <button
                    className="iconButton"
                    title="Actualizar viajes"
                    onClick={() =>
                      api
                        .adminRideMonitor()
                        .then((r) => {
                          setAdminMonitoredRides(r.rides);
                          setMonitorUpdatedAt(r.generatedAt);
                        })
                        .catch((e) => setNotice((e as Error).message))
                    }
                  >
                    <RefreshCw size={17} />
                  </button>
                </div>
                {monitorUpdatedAt && (
                  <small className="muted">
                    Última consulta: {new Date(monitorUpdatedAt).toLocaleTimeString("es-MX")}
                  </small>
                )}
                {adminMonitoredRides.length === 0 ? (
                  <p className="muted">No hay viajes activos ni cancelaciones recientes.</p>
                ) : (
                  <div className="tableWrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Viaje / estado</th>
                          <th>Trayecto</th>
                          <th>Conductor</th>
                          <th>Seguimiento GPS</th>
                          <th>Tiempo</th>
                        </tr>
                      </thead>
                      <tbody>
                        {adminMonitoredRides.map((r: any) => (
                          <tr key={r.id}>
                            <td>
                              <b>{String(r.id).slice(0, 8)}</b>
                              <small>
                                <span
                                  className={`pill ${
                                    r.status === "in_progress"
                                      ? "green"
                                      : r.status === "accepted"
                                        ? "blue"
                                        : "red"
                                  }`}
                                >
                                  {r.status === "in_progress"
                                    ? "En curso"
                                    : r.status === "accepted"
                                      ? "Aceptado"
                                      : "Cancelado"}
                                </span>
                              </small>
                            </td>
                            <td>
                              <b>{r.origin_label}</b>
                              <small>→ {r.destination_label}</small>
                              <small>
                                {(Number(r.route_meters) / 1000).toFixed(2)} km · $
                                {Number(r.quoted_price_mxn).toFixed(2)} · {r.passenger_count}{" "}
                                pasajero(s)
                              </small>
                            </td>
                            <td>{r.driver_reference || "Sin asignar"}</td>
                            <td>
                              {r.status === "cancelled" ? (
                                "No aplica"
                              ) : r.gps_status === "current" ? (
                                <>
                                  <span className="pill green">Actual</span>
                                  <small>{r.gps_age_seconds}s atrás</small>
                                  <a
                                    target="_blank"
                                    rel="noreferrer"
                                    href={`https://www.google.com/maps?q=${r.gps_latitude},${r.gps_longitude}`}
                                  >
                                    Ver ubicación
                                  </a>
                                </>
                              ) : r.gps_status === "stale" ? (
                                <>
                                  <span className="pill amber">Sin señal reciente</span>
                                  <small>Última señal hace {r.gps_age_seconds}s</small>
                                </>
                              ) : (
                                <span className="pill amber">Esperando GPS</span>
                              )}
                            </td>
                            <td>{Math.floor(Number(r.elapsed_seconds) / 60)} min</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <small className="muted">
                  La ubicación solo se muestra para viajes activos con señal de hasta 30 segundos.
                  No se exponen datos personales del pasajero ni chat.
                </small>
              </div>

              <div className="card listCard">
                <div className="sectionHead">
                  <div>
                    <h2>Reportes e indicadores</h2>
                    <p>
                      Actividad, cancelaciones, tiempos operativos e importe bruto de servicios
                      completados.
                    </p>
                  </div>
                  <button
                    className="secondary small"
                    disabled={reportBusy}
                    onClick={loadAdminReport}
                  >
                    {reportBusy ? "Generando…" : "Actualizar reporte"}
                  </button>
                </div>
                <div className="filters reportFilters">
                  <label>
                    Desde
                    <input
                      type="date"
                      value={reportFrom}
                      max={reportTo}
                      onChange={(e) => setReportFrom(e.target.value)}
                    />
                  </label>
                  <label>
                    Hasta
                    <input
                      type="date"
                      value={reportTo}
                      min={reportFrom}
                      onChange={(e) => setReportTo(e.target.value)}
                    />
                  </label>
                  <label>
                    Agrupar por
                    <select
                      value={reportGroup}
                      onChange={(e) => setReportGroup(e.target.value as "day" | "week" | "month")}
                    >
                      <option value="day">Día</option>
                      <option value="week">Semana</option>
                      <option value="month">Mes</option>
                    </select>
                  </label>
                  <button
                    className="primary small"
                    disabled={reportBusy || !reportFrom || !reportTo}
                    onClick={loadAdminReport}
                  >
                    Aplicar
                  </button>
                  {adminReport && (
                    <button className="secondary small" onClick={exportAdminReport}>
                      Exportar CSV
                    </button>
                  )}
                </div>
                {!adminReport ? (
                  <p className="muted">Selecciona un periodo y genera el reporte.</p>
                ) : (
                  <>
                    <div className="stats reportStats">
                      <div className="stat card">
                        <span>Solicitudes</span>
                        <strong>{adminReport.totals.requested}</strong>
                        <small>Viajes creados en el periodo</small>
                      </div>
                      <div className="stat card">
                        <span>Completados</span>
                        <strong>{adminReport.totals.completed}</strong>
                        <small>Servicios concluidos</small>
                      </div>
                      <div className="stat card">
                        <span>Cancelaciones</span>
                        <strong>{adminReport.totals.cancelled}</strong>
                        <small>{adminReport.totals.cancellation_rate_percent}% de solicitudes</small>
                      </div>
                      <div className="stat card">
                        <span>Importe bruto</span>
                        <strong>
                          $
                          {Number(adminReport.totals.gross_driver_fare_mxn).toLocaleString(
                            "es-MX",
                            {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2
                            }
                          )}
                        </strong>
                        <small>Servicios completados · MXN</small>
                      </div>
                    </div>
                    <div className="reportTimes">
                      <span>
                        Viajes aceptados: <b>{adminReport.totals.accepted}</b>
                      </span>
                      <span>
                        Promedio de aceptación:{" "}
                        <b>
                          {adminReport.totals.avg_accept_seconds == null
                            ? "Sin datos"
                            : `${Math.round(adminReport.totals.avg_accept_seconds / 60)} min`}
                        </b>
                      </span>
                      <span>
                        Promedio de llegada:{" "}
                        <b>
                          {adminReport.totals.avg_arrival_seconds == null
                            ? "Sin datos"
                            : `${Math.round(adminReport.totals.avg_arrival_seconds / 60)} min`}
                        </b>
                      </span>
                      <span>
                        Duración del viaje:{" "}
                        <b>
                          {adminReport.totals.avg_trip_seconds == null
                            ? "Sin datos"
                            : `${Math.round(adminReport.totals.avg_trip_seconds / 60)} min`}
                        </b>
                      </span>
                    </div>
                    <div className="sectionHead">
                      <div>
                        <h3>Actividad por periodo</h3>
                        <p>Fechas interpretadas en horario de Ciudad de México.</p>
                      </div>
                    </div>
                    <div className="tableWrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Periodo</th>
                            <th>Solicitudes</th>
                            <th>Completados</th>
                            <th>Cancelados</th>
                            <th>Importe bruto</th>
                          </tr>
                        </thead>
                        <tbody>
                          {adminReport.timeline.map((r: any) => (
                            <tr key={r.period}>
                              <td>{r.period}</td>
                              <td>{r.requested}</td>
                              <td>{r.completed}</td>
                              <td>{r.cancelled}</td>
                              <td>${Number(r.gross_driver_fare_mxn).toFixed(2)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="sectionHead reportSubhead">
                      <div>
                        <h3>Conductores con más servicios</h3>
                        <p>Hasta 20 conductores ordenados por viajes completados.</p>
                      </div>
                    </div>
                    {adminReport.topDrivers.length === 0 ? (
                      <p className="muted">
                        No hay viajes completados con conductor asignado en este periodo.
                      </p>
                    ) : (
                      <div className="tableWrap">
                        <table>
                          <thead>
                            <tr>
                              <th>Conductor</th>
                              <th>Viajes</th>
                              <th>Importe bruto</th>
                            </tr>
                          </thead>
                          <tbody>
                            {adminReport.topDrivers.map((d: any) => (
                              <tr key={d.driver_id}>
                                <td>{d.driver_name}</td>
                                <td>{d.completed_rides}</td>
                                <td>${Number(d.gross_fare_mxn).toFixed(2)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                    <small className="muted">
                      {adminReport.limitations.revenue} {adminReport.limitations.municipality} Los
                      promedios excluyen viajes sin marcas de tiempo.
                    </small>
                  </>
                )}
              </div>

              <div className="card listCard">
                <div className="sectionHead">
                  <div>
                    <h2>Operación de conductores</h2>
                    <p>Directorio, medidas administrativas y estado de autorización.</p>
                  </div>
                  <button
                    className="iconButton"
                    title="Actualizar"
                    onClick={() => {
                      api.adminDriverRoster().then((r) => setAdminRoster(r.drivers));
                      api.adminDashboardSummary().then(setAdminSummary);
                    }}
                  >
                    <RefreshCw size={17} />
                  </button>
                </div>
                {!token ? (
                  <p className="muted">Inicia sesión como administrador.</p>
                ) : (
                  <div className="tableWrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Conductor</th>
                          <th>Estado</th>
                          <th>Medidas activas</th>
                          <th>Acciones</th>
                        </tr>
                      </thead>
                      <tbody>
                        {adminRoster.map((d) => (
                          <tr key={d.id}>
                            <td>
                              <b>{d.full_name || "Sin nombre"}</b>
                              <small>Expediente {String(d.id).slice(0, 8)}</small>
                            </td>
                            <td>
                              <span className={`pill ${statusClass(d.status)}`}>
                                {labels[d.status as DriverStatus] || d.status}
                              </span>
                            </td>
                            <td>{d.active_sanctions}</td>
                            <td>
                              {d.status === "authorized" ? (
                                <div className="rowActions">
                                  <button
                                    className="tiny amberBtn"
                                    onClick={() =>
                                      openSanctionModal(
                                        d.id,
                                        d.full_name || "Conductor",
                                        "warning"
                                      )
                                    }
                                  >
                                    Advertir
                                  </button>
                                  <button
                                    className="tiny redBtn"
                                    onClick={() =>
                                      openSanctionModal(
                                        d.id,
                                        d.full_name || "Conductor",
                                        "suspension"
                                      )
                                    }
                                  >
                                    Suspender
                                  </button>
                                </div>
                              ) : d.status === "suspended" ? (
                                <button
                                  className="tiny greenBtn"
                                  onClick={() =>
                                    void prepareLiftSanctionModal(
                                      d.id,
                                      d.full_name || "Conductor"
                                    )
                                  }
                                >
                                  Levantar suspensión
                                </button>
                              ) : (
                                <span className="muted">—</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <small className="muted">
                  Los datos operativos no muestran teléfonos, documentos ni conversaciones. La
                  reactivación respeta el cupo máximo de 30 conductores.
                </small>
              </div>

              <div className="card listCard">
                <div className="sectionHead">
                  <div>
                    <h2>Solicitudes de ingreso</h2>
                    <p>Selecciona una solicitud para revisar su INE y expediente.</p>
                  </div>
                  <button className="iconButton" onClick={loadList} title="Actualizar">
                    <RefreshCw size={17} />
                  </button>
                </div>
                <div className="filters">
                  <div className="search">
                    <Search size={16} />
                    <input
                      placeholder="Buscar por nombre, ID o usuario"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                  </div>
                  <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                    <option value="">Todos los estados</option>
                    {Object.entries(labels).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
                {!token ? (
                  <div className="empty">
                    <LogIn />
                    <b>Conecta tu sesión</b>
                    <span>Necesitas iniciar sesión con una cuenta de administrador.</span>
                  </div>
                ) : filtered.length === 0 ? (
                  <div className="empty">
                    <Clock3 />
                    <b>{busy ? "Cargando solicitudes…" : "No hay solicitudes para mostrar"}</b>
                    <span>Comprueba tu conexión o cambia el filtro.</span>
                  </div>
                ) : (
                  <div className="tableWrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Solicitante</th>
                          <th>Estado</th>
                          <th>Documentos</th>
                          <th></th>
                        </tr>
                      </thead>
                      <tbody>
                        {filtered.map((a) => (
                          <tr
                            key={a.id}
                            className={selected === a.id ? "chosen" : ""}
                            onClick={() => loadDetail(a.id)}
                          >
                            <td>
                              <b>{a.full_name || `${a.id.slice(0, 8)}…`}</b>
                              <small>Expediente {a.id.slice(0, 8)}</small>
                            </td>
                            <td>
                              <span className={`pill ${statusClass(a.status)}`}>
                                {labels[a.status]}
                              </span>
                            </td>
                            <td>{a.document_count}/2</td>
                            <td>›</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="card listCard">
                <div className="sectionHead">
                  <div>
                    <h2>Seguridad e incidentes</h2>
                    <p>Alertas SOS y reportes privados enviados por participantes de viajes.</p>
                  </div>
                  <button
                    className="secondary small"
                    onClick={() =>
                      api
                        .adminSecurityIncidents()
                        .then((r) => setAdminIncidents(r.incidents))
                        .catch((e) => setNotice((e as Error).message))
                    }
                  >
                    Actualizar
                  </button>
                </div>
                {!token ? (
                  <p className="muted">Inicia sesión como administrador.</p>
                ) : adminIncidents.length === 0 ? (
                  <p className="muted">No hay reportes registrados.</p>
                ) : (
                  <div className="incidentList">
                    {adminIncidents.map((i) => (
                      <div className="incidentItem" key={i.id}>
                        <div className="incidentHeader">
                          <b>
                            {incidentCategoryLabels[i.category] || i.category} ·{" "}
                            {incidentStatusLabels[i.status] || i.status}
                          </b>
                          <span
                            className={`pill ${
                              i.status === "alert"
                                ? "red"
                                : i.status === "resolved"
                                  ? "green"
                                  : "amber"
                            }`}
                          >
                            {incidentStatusLabels[i.status] || i.status}
                          </span>
                        </div>
                        <small>
                          Viaje {String(i.ride_id).slice(0, 8)} ·{" "}
                          {new Date(i.created_at).toLocaleString("es-MX")}
                        </small>
                        <p>{i.description}</p>
                        {i.admin_notes && (
                          <small className="adminNoteBox">
                            <b>Nota administrativa:</b> {i.admin_notes}
                          </small>
                        )}
                        <small>
                          {i.origin_label} → {i.destination_label} · Alertas SOS: {i.sos_count}
                        </small>
                        {Number.isFinite(Number(i.latitude)) &&
                          i.latitude !== null &&
                          i.longitude !== null && (
                            <a
                              target="_blank"
                              rel="noreferrer"
                              href={`https://www.google.com/maps?q=${i.latitude},${i.longitude}`}
                            >
                              Ver ubicación de la alerta en Maps
                            </a>
                          )}
                        {i.status !== "alert" && (
                          <button
                            className="secondary small"
                            onClick={() => openAdminIncidentModal(i)}
                          >
                            Actualizar seguimiento
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            <aside className="card detailCard">
              <div className="sectionHead">
                <div>
                  <h2>Expediente</h2>
                  <p>Validación humana de identidad</p>
                </div>
                <FileImage color="#2878c8" />
              </div>
              {!detail ? (
                <div className="empty">
                  <FileImage />
                  <span>Selecciona una solicitud de la tabla para revisar su INE.</span>
                </div>
              ) : (
                <>
                  <div className="driverId">
                    {detail.full_name && (
                      <>
                        <small>Nombre registrado</small>
                        <strong className="applicantName">{detail.full_name}</strong>
                      </>
                    )}
                    <small>ID de solicitud</small>
                    <b>{detail.id}</b>
                    <div>
                      <span className={`pill ${statusClass(detail.status)}`}>
                        {labels[detail.status]}
                      </span>
                    </div>
                    {detail.rejection_reason && (
                      <small className="rejectionBox">
                        Motivo registrado: {detail.rejection_reason}
                      </small>
                    )}
                  </div>
                  <h3>Identificación oficial (INE)</h3>
                  {(["ine_front", "ine_back"] as const).map((type) => {
                    const doc = detail.documents.find((d) => d.type === type);
                    return (
                      <div className="docRow" key={type}>
                        <div>
                          <b>{type === "ine_front" ? "INE · Frente" : "INE · Reverso"}</b>
                          <small>
                            {doc ? `Estado: ${doc.verificationStatus}` : "Fotografía no cargada"}
                          </small>
                        </div>
                        {doc ? (
                          <button className="secondary small" onClick={() => showDocument(doc.id)}>
                            Ver imagen (60s)
                          </button>
                        ) : (
                          <span className="pill red">Faltante</span>
                        )}
                      </div>
                    );
                  })}
                  <div className="actions">
                    <h3>Revisión documental</h3>
                    {detail.documents.map((d) => (
                      <div className="verifyRow" key={d.id}>
                        <span>
                          {d.type === "ine_front" ? "Frente" : "Reverso"} · {d.verificationStatus}
                        </span>
                        <div>
                          <button
                            className="tiny greenBtn"
                            disabled={d.verificationStatus === "approved" || busy}
                            onClick={() =>
                              act(
                                () => api.verifyDocument(d.id, "approved"),
                                "Documento marcado como aprobado."
                              )
                            }
                          >
                            Aprobar
                          </button>
                          <button
                            className="tiny amberBtn"
                            disabled={busy}
                            onClick={() =>
                              act(
                                () => api.verifyDocument(d.id, "correction_required"),
                                "Se solicitó corregir esta fotografía."
                              )
                            }
                          >
                            Corregir
                          </button>
                        </div>
                      </div>
                    ))}
                    <textarea
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="Motivo o indicaciones para el conductor (obligatorio para corrección o rechazo)…"
                    />
                    <button
                      className="primary full"
                      disabled={
                        busy ||
                        detail.documents.length !== 2 ||
                        detail.documents.some((d) => d.verificationStatus !== "approved")
                      }
                      onClick={() =>
                        act(() => api.approve(detail.id), "Conductor autorizado correctamente.")
                      }
                    >
                      <CheckCircle2 size={16} /> Autorizar conductor
                    </button>
                    <button
                      className="secondary full"
                      disabled={busy || !reason.trim()}
                      onClick={() =>
                        act(
                          () => api.correction(detail.id, reason),
                          "Solicitud enviada para corrección."
                        )
                      }
                    >
                      Solicitar corrección
                    </button>
                    <button
                      className="danger full"
                      disabled={busy || !reason.trim()}
                      onClick={() =>
                        act(() => api.reject(detail.id, reason), "Solicitud rechazada.")
                      }
                    >
                      <XCircle size={16} /> Rechazar solicitud
                    </button>
                    <small className="muted">
                      El servidor vuelve a comprobar ambos documentos aprobados y el cupo máximo de
                      30 conductores al autorizar.
                    </small>
                  </div>

                  {detail.history && detail.history.length > 0 && (
                    <div className="historyBlock">
                      <h3>Bitácora del expediente</h3>
                      <div className="historyList">
                        {detail.history.map((h) => (
                          <div key={h.id} className="historyItem">
                            <b>
                              {labels[h.new_status as DriverStatus] || h.new_status} ·{" "}
                              {h.administrator_name}
                            </b>
                            <small>{new Date(h.created_at).toLocaleString("es-MX")}</small>
                            {h.comments && <span>{h.comments}</span>}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </aside>
          </div>
        ) : mode === "driver" ? (
          <section className="card driverCard">
            <div className="sectionHead">
              <div>
                <h2>Expediente y operación del conductor</h2>
                <p>Ambos lados de tu INE son obligatorios para obtener autorización.</p>
              </div>
              <FileImage color="#2878c8" />
            </div>
            {!token ? (
              <div className="notice">
                <span>
                  Inicia sesión arriba con el número telefónico registrado como conductor para
                  consultar tu solicitud o recibir viajes.
                </span>
              </div>
            ) : (
              <div className="applicationStatus">
                <div>
                  <small>Tu solicitud</small>
                  <b>{applicationId ? applicationId : "Aún no creada"}</b>
                  <span
                    className={
                      driverApplicationStatus
                        ? `pill ${statusClass(driverApplicationStatus)}`
                        : "pill blue"
                    }
                  >
                    {driverApplicationStatus ? labels[driverApplicationStatus] : "Pendiente de crear"}
                  </span>
                  {driverRejectionReason && (
                    <small className="rejectionBox">Observación: {driverRejectionReason}</small>
                  )}
                </div>
                <button className="secondary" onClick={loadMyApplication}>
                  Actualizar expediente
                </button>
              </div>
            )}

            <div className="docProgress">
              {(["ine_front", "ine_back"] as const).map((t) => {
                const d = driverDocuments.find((x) => x.type === t);
                return (
                  <span key={t}>
                    <CheckCircle2
                      size={15}
                      color={d?.verificationStatus === "approved" ? "#25804e" : "#9aa7b5"}
                    />
                    {t === "ine_front" ? "Frente" : "Reverso"}:{" "}
                    {d?.verificationStatus || "Sin cargar"}
                  </span>
                );
              })}
            </div>

            {driverApplicationStatus !== "authorized" && (
              <>
                <div className="uploadGrid">
                  <div className="uploadBox">
                    <div className="uploadIcon">
                      <FileImage />
                    </div>
                    <b>Frente de INE</b>
                    <p>Fotografía completa, legible y sin reflejos.</p>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/heic"
                      onChange={(e) => setFront(e.target.files?.[0] || null)}
                    />
                    <button
                      className="primary full"
                      disabled={!front || !token || busy}
                      onClick={() => upload("front", front)}
                    >
                      Subir frente
                    </button>
                  </div>
                  <div className="uploadBox">
                    <div className="uploadIcon">
                      <FileImage />
                    </div>
                    <b>Reverso de INE</b>
                    <p>Fotografía completa, legible y sin reflejos.</p>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/heic"
                      onChange={(e) => setBack(e.target.files?.[0] || null)}
                    />
                    <button
                      className="primary full"
                      disabled={!back || !token || busy}
                      onClick={() => upload("back", back)}
                    >
                      Subir reverso
                    </button>
                  </div>
                </div>
                <div className="privacy">
                  <ShieldCheck />
                  <span>
                    Las imágenes se envían cifradas al servidor autenticado y se resguardan en
                    almacenamiento privado con acceso temporal auditado.
                  </span>
                </div>
                <small className="muted">
                  Límite 10 MB por imagen. Formatos aceptados: JPG, PNG y HEIC.
                </small>
              </>
            )}

            {driverApplicationStatus === "authorized" && (
              <div className="driverRides">
                <div className="sectionHead">
                  <div>
                    <h2>Servicios disponibles</h2>
                    <p>Solo conductores con expediente autorizado reciben solicitudes.</p>
                  </div>
                  <button className="secondary small" onClick={loadDriverRides}>
                    <RefreshCw size={14} /> Actualizar
                  </button>
                </div>
                {driverActiveRide ? (
                  <div className="activeDriverRide">
                    <span
                      className={`pill ${driverActiveRide.status === "completed" ? "green" : "blue"}`}
                    >
                      {driverActiveRide.status === "accepted"
                        ? "Servicio aceptado"
                        : driverActiveRide.status === "completed"
                          ? "Viaje completado"
                          : "Viaje en curso"}
                    </span>
                    <b>
                      {driverActiveRide.origin_label} → {driverActiveRide.destination_label}
                    </b>
                    <div className="rideFacts">
                      <span>
                        <small>Distancia</small>
                        <b>{(driverActiveRide.route_meters / 1000).toFixed(2)} km</b>
                      </span>
                      <span>
                        <small>Tarifa</small>
                        <b>${Number(driverActiveRide.quoted_price_mxn).toFixed(2)} MXN</b>
                      </span>
                      <span>
                        <small>Pasajeros</small>
                        <b>{driverActiveRide.passenger_count}</b>
                      </span>
                    </div>
                    <p className="muted">
                      GPS activo: en Android nativo, RUTA continúa compartiendo tu ubicación cada 5
                      segundos con notificación activa mientras dure el servicio.
                    </p>
                    {driverActiveRide.status === "completed" ? (
                      <div className="ratingPanel">
                        <div className="sectionHead">
                          <div>
                            <h3>Califica al pasajero</h3>
                            <p>Evalúa tu experiencia con respeto y objetividad.</p>
                          </div>
                          <span className="pill green">Servicio concluido</span>
                        </div>
                        {ratingStatus?.ratedByMe ? (
                          <div className="ratingThanks">
                            <b>¡Gracias por evaluar!</b>
                            <span>
                              Promedio del pasajero:{" "}
                              {Number(ratingStatus.rateeAverage).toFixed(2)} / 5 ·{" "}
                              {ratingStatus.rateeRatingCount} evaluación(es)
                            </span>
                          </div>
                        ) : (
                          <>
                            <label>Tu calificación</label>
                            <div className="ratingStars">
                              {[1, 2, 3, 4, 5].map((n) => (
                                <button
                                  type="button"
                                  key={n}
                                  className={n <= ratingStars ? "star selected" : "star"}
                                  onClick={() => setRatingStars(n)}
                                  aria-label={`${n} estrellas`}
                                >
                                  ★
                                </button>
                              ))}
                            </div>
                            <textarea
                              value={ratingComment}
                              maxLength={500}
                              onChange={(e) => setRatingComment(e.target.value)}
                              placeholder="Comentario opcional (máximo 500 caracteres)"
                            />
                            <button
                              className="primary full"
                              disabled={ratingBusy}
                              onClick={() => submitRideRating(driverActiveRide.id)}
                            >
                              Enviar calificación
                            </button>
                          </>
                        )}
                      </div>
                    ) : driverActiveRide.status === "accepted" ? (
                      <div className="driverRideActions">
                        <button
                          className="secondary full"
                          disabled={rideBusy || !!driverActiveRide.driver_arrived_at}
                          onClick={() => changeDriverRide("arrived")}
                        >
                          {driverActiveRide.driver_arrived_at
                            ? "Llegada registrada"
                            : "Ya llegué al punto de recogida"}
                        </button>
                        <button
                          className="primary full"
                          disabled={rideBusy || !driverActiveRide.driver_arrived_at}
                          onClick={() => changeDriverRide("start")}
                        >
                          Iniciar viaje
                        </button>
                      </div>
                    ) : (
                      <button
                        className="primary full"
                        disabled={rideBusy}
                        onClick={() => changeDriverRide("complete")}
                      >
                        Finalizar viaje
                      </button>
                    )}

                    {["accepted", "in_progress"].includes(driverActiveRide.status) && (
                      <div className="safetyActions">
                        <div className="sectionHead">
                          <div>
                            <h3>Seguridad del viaje</h3>
                            <p>Funciones disponibles mientras el servicio está activo.</p>
                          </div>
                          <ShieldCheck color="#2878c8" />
                        </div>
                        <button
                          className="danger full"
                          onClick={() => openSosModal(driverActiveRide.id)}
                        >
                          <AlertTriangle size={16} /> SOS · Necesito ayuda
                        </button>
                        <button
                          className="secondary full"
                          onClick={() => shareRide(driverActiveRide.id)}
                        >
                          <Share2 size={15} /> Compartir viaje
                        </button>
                        {activeShare?.rideId === driverActiveRide.id && (
                          <button className="secondary full" onClick={revokeShare}>
                            Revocar enlace compartido
                          </button>
                        )}
                        <button
                          className="secondary full"
                          onClick={() => openIncidentModal(driverActiveRide.id)}
                        >
                          Reportar incidente
                        </button>
                        <small className="muted">
                          SOS registra y notifica dentro de RUTA; no llama automáticamente al 911.
                        </small>
                      </div>
                    )}

                    {["accepted", "in_progress"].includes(driverActiveRide.status) && (
                      <div className="rideChat">
                        <div className="sectionHead">
                          <div>
                            <h3>Chat con el pasajero</h3>
                            <p>Mensajes privados del servicio.</p>
                          </div>
                          <span className="pill green">Privado</span>
                        </div>
                        <div className="chatMessages">
                          {chatMessages.length ? (
                            chatMessages.map((m) => (
                              <div
                                key={m.id}
                                className={`chatBubble ${m.is_mine ? "mine" : "theirs"}`}
                              >
                                <small>
                                  {m.is_mine ? "Tú" : "Pasajero"} ·{" "}
                                  {new Date(m.created_at).toLocaleTimeString("es-MX", {
                                    hour: "2-digit",
                                    minute: "2-digit"
                                  })}
                                </small>
                                <span>{m.body}</span>
                              </div>
                            ))
                          ) : (
                            <p className="muted">Aún no hay mensajes.</p>
                          )}
                        </div>
                        <div className="chatComposer">
                          <input
                            value={chatDraft}
                            maxLength={1000}
                            onChange={(e) => setChatDraft(e.target.value)}
                            onKeyDown={(e) => e.key === "Enter" && sendChatMessage()}
                            placeholder="Escribe un mensaje…"
                          />
                          <button
                            className="primary"
                            disabled={!chatDraft.trim() || chatBusy}
                            onClick={sendChatMessage}
                          >
                            Enviar
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ) : driverRides.length ? (
                  <div className="driverRideList">
                    {driverRides.map((r) => (
                      <div className="driverRideItem" key={r.id}>
                        <div>
                          <b>
                            {r.origin_label} → {r.destination_label}
                          </b>
                          <small>
                            {(r.route_meters / 1000).toFixed(2)} km · {r.passenger_count}{" "}
                            pasajero(s)
                          </small>
                        </div>
                        <div>
                          <strong>${Number(r.quoted_price_mxn).toFixed(2)} MXN</strong>
                          <button
                            className="primary small"
                            disabled={rideBusy}
                            onClick={() => acceptDriverRide(r.id)}
                          >
                            Aceptar
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="empty">
                    <CarFront />
                    <b>No hay servicios disponibles</b>
                    <span>Cuando haya una solicitud disponible, aparecerá automáticamente aquí.</span>
                  </div>
                )}
              </div>
            )}
          </section>
        ) : null}

        <footer>
          RUTA v26.1 · Plataforma de movilidad local con tarifa transparente y validación documental.
        </footer>
      </main>

      {modal && (
        <div
          className="modalBackdrop"
          role="presentation"
          onClick={() => !modalBusy && setModal(null)}
        >
          <div
            className="modalCard"
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modalHead">
              <h3>
                {modal.kind === "serverConfig"
                  ? "Conexión de servidor RUTA API"
                  : modal.kind === "sos"
                    ? "Confirmar alerta SOS"
                  : modal.kind === "incident"
                    ? "Reportar incidente del viaje"
                    : modal.kind === "adminIncident"
                      ? "Actualizar seguimiento de incidente"
                      : modal.kind === "sanction"
                        ? modal.sanctionType === "suspension"
                          ? `Suspender a ${modal.driverName}`
                          : `Registrar advertencia a ${modal.driverName}`
                        : `Levantar suspensión de ${modal.driverName}`}
              </h3>
              <button
                type="button"
                className="iconButton"
                disabled={modalBusy}
                onClick={() => setModal(null)}
                aria-label="Cerrar ventana"
              >
                <X size={16} />
              </button>
            </div>

            {modal.kind === "serverConfig" && (
              <div className="modalBody">
                <p>
                  Conecta esta aplicación a tu servidor RUTA en producción indicando su URL HTTPS
                  pública, o explora el funcionamiento completo en Modo Demo Local.
                </p>
                <label className="fieldLabel">
                  URL HTTPS de la API
                  <input
                    value={serverUrlDraft}
                    onChange={(e) => setServerUrlDraft(e.target.value)}
                    placeholder="https://api.tudominio.mx/api"
                    inputMode="url"
                  />
                </label>
                <div className="demoBannerActions">
                  <button type="button" className="secondary small" onClick={() => enterDemoProfile("passenger")}>
                    Probar Pasajero Demo
                  </button>
                  <button type="button" className="secondary small" onClick={() => enterDemoProfile("driver")}>
                    Probar Conductor Demo
                  </button>
                  <button type="button" className="secondary small" onClick={() => enterDemoProfile("admin")}>
                    Probar Admin Demo
                  </button>
                </div>
                <div className="modalActions">
                  <button className="secondary" onClick={() => setModal(null)}>
                    Cancelar
                  </button>
                  <button className="primary" onClick={applyServerConfig}>
                    Guardar servidor
                  </button>
                </div>
              </div>
            )}

            {modal.kind === "sos" && (
              <div className="modalBody">
                <p>
                  RUTA registrará tu alerta con ubicación actual (si está disponible) y notificará
                  al otro participante y a la administración.
                </p>
                <div className="sosEmergencyBox">
                  <AlertTriangle size={18} />
                  <span>
                    <b>Importante:</b> RUTA no contacta automáticamente a servicios de emergencia.
                    Si estás en peligro inmediato, llama primero al 911.
                  </span>
                </div>
                <div className="modalActions">
                  <a className="danger emergencyLink" href="tel:911">
                    <PhoneCall size={16} /> Llamar al 911
                  </a>
                  <button className="primary" disabled={modalBusy} onClick={confirmRideSOS}>
                    {modalBusy ? "Enviando…" : "Registrar SOS en RUTA"}
                  </button>
                </div>
              </div>
            )}

            {modal.kind === "incident" && (
              <div className="modalBody">
                <label className="fieldLabel">
                  Categoría del incidente
                  <select
                    value={modalCategory}
                    onChange={(e) => setModalCategory(e.target.value)}
                  >
                    <option value="safety">Seguridad</option>
                    <option value="conduct">Conducta</option>
                    <option value="vehicle">Vehículo</option>
                    <option value="payment">Pago / tarifa</option>
                    <option value="route">Ruta / desvío</option>
                    <option value="other">Otro</option>
                  </select>
                </label>
                <label className="fieldLabel">
                  Descripción detallada ({modalText.trim().length}/2000)
                  <textarea
                    value={modalText}
                    maxLength={2000}
                    onChange={(e) => setModalText(e.target.value)}
                    placeholder="Describe qué ocurrió (mínimo 10 caracteres)…"
                  />
                </label>
                <div className="modalActions">
                  <button className="secondary" disabled={modalBusy} onClick={() => setModal(null)}>
                    Cancelar
                  </button>
                  <button
                    className="primary"
                    disabled={modalBusy || modalText.trim().length < 10}
                    onClick={submitIncidentModal}
                  >
                    {modalBusy ? "Guardando…" : "Enviar reporte"}
                  </button>
                </div>
              </div>
            )}

            {modal.kind === "adminIncident" && (
              <div className="modalBody">
                <label className="fieldLabel">
                  Estado del reporte
                  <select value={modalStatus} onChange={(e) => setModalStatus(e.target.value)}>
                    <option value="open">Abierto</option>
                    <option value="reviewing">En revisión</option>
                    <option value="resolved">Resuelto</option>
                    <option value="dismissed">Descartado</option>
                  </select>
                </label>
                <label className="fieldLabel">
                  Nota administrativa (opcional)
                  <textarea
                    value={modalText}
                    maxLength={2000}
                    onChange={(e) => setModalText(e.target.value)}
                    placeholder="Acuerdos, seguimiento realizado o resolución…"
                  />
                </label>
                <div className="modalActions">
                  <button className="secondary" disabled={modalBusy} onClick={() => setModal(null)}>
                    Cancelar
                  </button>
                  <button
                    className="primary"
                    disabled={modalBusy}
                    onClick={submitAdminIncidentModal}
                  >
                    {modalBusy ? "Actualizando…" : "Guardar seguimiento"}
                  </button>
                </div>
              </div>
            )}

            {modal.kind === "sanction" && (
              <div className="modalBody">
                <p className="muted">
                  {modal.sanctionType === "suspension"
                    ? "Al suspender al conductor, su expediente pasará a Suspendido y dejará de recibir viajes inmediatamente."
                    : "La advertencia queda asentada en el historial disciplinario sin suspender la autorización."}
                </p>
                <label className="fieldLabel">
                  Motivo ({modalText.trim().length}/1000)
                  <textarea
                    value={modalText}
                    maxLength={1000}
                    onChange={(e) => setModalText(e.target.value)}
                    placeholder="Indica el motivo fundamentado (mínimo 5 caracteres)…"
                  />
                </label>
                <div className="modalActions">
                  <button className="secondary" disabled={modalBusy} onClick={() => setModal(null)}>
                    Cancelar
                  </button>
                  <button
                    className={modal.sanctionType === "suspension" ? "danger" : "primary"}
                    disabled={modalBusy || modalText.trim().length < 5}
                    onClick={submitSanctionModal}
                  >
                    {modalBusy
                      ? "Registrando…"
                      : modal.sanctionType === "suspension"
                        ? "Confirmar suspensión"
                        : "Registrar advertencia"}
                  </button>
                </div>
              </div>
            )}

            {modal.kind === "liftSanction" && (
              <div className="modalBody">
                <p className="muted">
                  Se levantará la suspensión activa y se reactivará al conductor si existe cupo
                  disponible dentro del límite operativo de 30 autorizados.
                </p>
                <label className="fieldLabel">
                  Motivo de reactivación ({modalText.trim().length}/1000)
                  <textarea
                    value={modalText}
                    maxLength={1000}
                    onChange={(e) => setModalText(e.target.value)}
                    placeholder="Indica la resolución o motivo para levantar la medida (mínimo 5 caracteres)…"
                  />
                </label>
                <div className="modalActions">
                  <button className="secondary" disabled={modalBusy} onClick={() => setModal(null)}>
                    Cancelar
                  </button>
                  <button
                    className="primary"
                    disabled={modalBusy || modalText.trim().length < 5}
                    onClick={submitLiftSanctionModal}
                  >
                    {modalBusy ? "Procesando…" : "Levantar suspensión"}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
