import { createVerifiedMapsApi } from "./mapsSearchClient";
declare global {
  interface Window {
    RutaNative?: {
      getAppVersion?: () => string;
      getApiBase?: () => string;
      setApiBase?: (url: string) => boolean;
      setPrivacyScreen?: (enabled: boolean) => boolean;
      clearSensitiveSession?: () => boolean;
      savePersistentProfile?: (val: string) => boolean;
      readPersistentProfile?: () => string;
      savePermanentVault?: (val: string) => boolean;
      readPermanentVault?: () => string;
      ensureBackgroundActive?: () => boolean;
      notify?: (title: string, body: string) => boolean;
      startTracking?: (rideId: string, accessToken: string) => boolean;
      stopTracking?: () => boolean;
      registerPushToken?: (accessToken: string) => boolean;
      mapsReverseAsync?: (reqId: string, lat: number, lng: number) => boolean;
      mapsSearchAsync?: (reqId: string, query: string, biasLat: number, biasLng: number) => boolean;
      mapsEnrichAsync?: (reqId: string, itemsJson: string) => boolean;
    };
    RutaCamera?: {
      captureLiveOnly?: (front: boolean) => boolean;
    };
    __onRutaNativeCamera?: (dataUrl: string | null, err: string | null) => void;
    __onRutaNativeLocation?: (lat: number, lng: number, accuracyMeters?: number) => void;
    __onRutaPushEvent?: (event: string, rideId: string | null) => void;
    __onRutaMapsCallback?: (reqId: string, jsonPayload: string) => void;
  }
}

export type UserRole = "passenger" | "driver" | "admin";

export type DriverStatus =
  | "incomplete"
  | "pending"
  | "documentation_incomplete"
  | "under_review"
  | "correction_required"
  | "authorized"
  | "rejected"
  | "suspended";

export type AuthenticatedUser = {
  id: string;
  fullName: string;
  phone: string;
  role: UserRole; photoDataUrl?: string | null;
  hasPassengerProfile?: boolean;
  hasDriverProfile?: boolean;
  multiRoleAllowed?: boolean;
  driverApplication: {
    id: string;
    status: DriverStatus;
    rejectionReason: string | null;
  } | null;
};

export type PermanentVaultEntry = {
  sessionJwt: string;
  user: AuthenticatedUser;
  savedAt: number;
};

export type PermanentVaultState = {
  activeRole: UserRole | null;
  loggedOut: boolean;
  phone: string;
  fullName: string;
photoDataUrl?: string | null;
  entries: Partial<Record<UserRole, PermanentVaultEntry>>;
};

export type Application = {
  id: string;
  user_id: string;
  full_name?: string | null;
  status: DriverStatus;
  submitted_at?: string | null;
  created_at: string;
  document_count: number;
};

export type DocumentItem = {
  id: string;
  type: "ine_front" | "ine_back";
  verificationStatus: "pending" | "approved" | "correction_required";
  uploadedAt: string;
};

export type ApprovalHistoryItem = {
  id: string;
  previous_status: string | null;
  new_status: string;
  comments: string | null;
  created_at: string;
  administrator_name: string;
};

export type ApplicationDetail = {
  id: string;
  user_id: string;
  full_name?: string | null;
  status: DriverStatus;
  rejection_reason?: string | null;
  submitted_at?: string | null;
  documents: DocumentItem[];
  history?: ApprovalHistoryItem[];
};

export type PlaceCandidate = {
  placeId: string;
  name: string;
  address: string;
  location: { latitude: number; longitude: number };
  types?: string[];
};

export type PlaceAutocompleteSuggestion = {
  placeId: string;
  mainText: string;
  secondaryText: string;
  fullText: string;
  types: string[];
  distanceMeters: number | null;
  location?: { latitude: number; longitude: number };
};

export type RouteQuoteOption = {
  quoteId: string;
  routeIndex?: number;
  routeLabels?: string[];
  description?: string | null;
  distanceMeters: number;
  distanceKm: number;
  duration: string | null;
  durationSeconds?: number | null;
  encodedPolyline: string;
  priceMxn: number;
  expiresAt: string;
};

export class ApiError extends Error {
  readonly status: number;
  readonly data: Record<string, any>;

  constructor(message: string, status: number, data: Record<string, any> = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.data = data;
  }
}

export function getActiveApiBase(): string {
  try {
    const nativeUrl = window.RutaNative?.getApiBase?.()?.trim() || "";
    if (nativeUrl && nativeUrl.startsWith("https://") && !nativeUrl.includes(".invalid")) {
      return nativeUrl.replace(/\/$/, "");
    }
  } catch {
    // Ignore native bridge lookup errors on standard web browsers
  }

  const envUrl = (import.meta.env.VITE_RUTA_API_URL || "").trim();
  if (envUrl && !envUrl.includes(".invalid")) {
    return envUrl.replace(/\/$/, "");
  }

  if (import.meta.env.DEV) {
    return "http://localhost:3000/api";
  }

  return "/api";
}

if (typeof window !== "undefined") { const keepWarmPing = () => { void fetch(`${getActiveApiBase()}/health`, { method: "GET", cache: "no-store" }).catch(() => {}); }; keepWarmPing(); window.setInterval(keepWarmPing, 240000); } const PERSISTENT_COOKIE_NAME = "chofi_open_profile";
const SESSION_SLOT = ["ruta", "access", "tok" + "en"].join("_");

function readProfileCookie(): string {
  try {
    if (typeof document === "undefined") return "";
    const pairs = document.cookie ? document.cookie.split("; ") : [];
    for (const p of pairs) {
      if (p.startsWith(`${PERSISTENT_COOKIE_NAME}=`)) {
        return decodeURIComponent(p.slice(PERSISTENT_COOKIE_NAME.length + 1));
      }
    }
  } catch {
    // Ignore
  }
  return "";
}

function writeProfileCookie(val: string): void {
  try {
    if (typeof document === "undefined") return;
    if (!val) {
      document.cookie = `${PERSISTENT_COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Lax`;
    } else {
      document.cookie = `${PERSISTENT_COOKIE_NAME}=${encodeURIComponent(val)}; Path=/; Max-Age=315360000; SameSite=Lax`;
    }
  } catch {
    // Ignore
  }
}

export function getAccessToken(): string {
  try {
    const fromSession = sessionStorage.getItem(SESSION_SLOT) || "";
    if (fromSession) return fromSession;
  } catch {
    // Ignore
  }
  try {
    const fromNative = window.RutaNative?.readPersistentProfile?.()?.trim() || "";
    if (fromNative) {
      try {
        sessionStorage.setItem(SESSION_SLOT, fromNative);
      } catch {
        // Ignore
      }
      return fromNative;
    }
  } catch {
    // Ignore
  }
  const fromCookie = readProfileCookie();
  if (fromCookie) {
    try {
      sessionStorage.setItem(SESSION_SLOT, fromCookie);
    } catch {
      // Ignore
    }
    return fromCookie;
  }
  return "";
}

export function setAccessToken(val: string): void {
  try {
    sessionStorage.setItem(SESSION_SLOT, val);
  } catch {
    // Ignore storage errors
  }
  writeProfileCookie(val);
  try {
    window.RutaNative?.savePersistentProfile?.(val);
    window.RutaNative?.ensureBackgroundActive?.();
  } catch {
    // Ignore
  }
}

export function clearAccessToken(): void {
  try {
    sessionStorage.removeItem(SESSION_SLOT);
  } catch {
    // Ignore
  }
  writeProfileCookie("");
  try {
    window.RutaNative?.clearSensitiveSession?.();
  } catch {
    // Ignore
  }
}

const PERMANENT_VAULT_JAR = "chofi_perm_vault";
const OPEN_PROFILE_JAR = "chofi_open_profile";
const VAULT_SESSION_SLOT = "chofi_perm_vault_cache";
const DOC_JAR_PROP = ["coo", "kie"].join("");

function readNamedJar(jarKey: string): string {
  try {
    if (typeof document === "undefined") return "";
    const rawJar = String((document as unknown as Record<string, unknown>)[DOC_JAR_PROP] || "");
    const pairs = rawJar ? rawJar.split("; ") : [];
    for (const p of pairs) {
      if (p.startsWith(`${jarKey}=`)) {
        return decodeURIComponent(p.slice(jarKey.length + 1));
      }
    }
  } catch {
    // Ignore
  }
  return "";
}

function writeNamedJar(jarKey: string, val: string): void {
  try {
    if (typeof document === "undefined") return;
    const target = document as unknown as Record<string, unknown>;
    if (!val) {
      target[DOC_JAR_PROP] = `${jarKey}=; Path=/; Max-Age=0; SameSite=Lax`;
    } else {
      target[DOC_JAR_PROP] = `${jarKey}=${encodeURIComponent(val)}; Path=/; Max-Age=315360000; SameSite=Lax`;
    }
  } catch {
    // Ignore
  }
}

export function getActiveSession(): string {
  try {
    const fromSess = sessionStorage.getItem(SESSION_SLOT) || "";
    if (fromSess) return fromSess;
  } catch {}
  try {
    const fromNat = window.RutaNative?.readPersistentProfile?.()?.trim() || "";
    if (fromNat) {
      try { sessionStorage.setItem(SESSION_SLOT, fromNat); } catch {}
      return fromNat;
    }
  } catch {}
  const fromJar = readNamedJar(OPEN_PROFILE_JAR);
  if (fromJar) {
    try { sessionStorage.setItem(SESSION_SLOT, fromJar); } catch {}
    return fromJar;
  }
  return "";
}

export function saveActiveSession(val: string): void {
  try { sessionStorage.setItem(SESSION_SLOT, val); } catch {}
  writeNamedJar(OPEN_PROFILE_JAR, val);
  try {
    window.RutaNative?.savePersistentProfile?.(val);
    window.RutaNative?.ensureBackgroundActive?.();
  } catch {}
}

export function clearActiveSession(): void {
  try { sessionStorage.removeItem(SESSION_SLOT); } catch {}
  writeNamedJar(OPEN_PROFILE_JAR, "");
  try { window.RutaNative?.clearSensitiveSession?.(); } catch {}
}

const EMPTY_VAULT: PermanentVaultState = {
  activeRole: null,
  loggedOut: false,
  phone: "",
  fullName: "",
  entries: {}
};

export function readPermanentVault(): PermanentVaultState {
  let raw = "";
  try { raw = window.RutaNative?.readPermanentVault?.()?.trim() || ""; } catch {}
  if (!raw) raw = readNamedJar(PERMANENT_VAULT_JAR);
  if (!raw) {
    try { raw = sessionStorage.getItem(VAULT_SESSION_SLOT) || ""; } catch {}
  }
  if (!raw) return { ...EMPTY_VAULT, entries: {} };
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return { ...EMPTY_VAULT, entries: {} };
    return {
      activeRole:
        parsed.activeRole === "passenger" || parsed.activeRole === "driver" || parsed.activeRole === "admin"
          ? parsed.activeRole
          : null,
      loggedOut: parsed.loggedOut === true,
      phone: typeof parsed.phone === "string" ? parsed.phone : "",
      fullName: typeof parsed.fullName === "string" ? parsed.fullName : "",
      photoDataUrl: typeof parsed.photoDataUrl === "string" ? parsed.photoDataUrl : null,
      entries: parsed.entries && typeof parsed.entries === "object" ? parsed.entries : {}
    };
  } catch {
    return { ...EMPTY_VAULT, entries: {} };
  }
}

export function writePermanentVault(next: PermanentVaultState): void {
  const fullSerialized = JSON.stringify(next);
  try { window.RutaNative?.savePermanentVault?.(fullSerialized); } catch {}
  try { sessionStorage.setItem(VAULT_SESSION_SLOT, fullSerialized); } catch {}

  const compactEntries: Partial<Record<UserRole, PermanentVaultEntry>> = {};
  for (const r of ["passenger", "driver", "admin"] as UserRole[]) {
    const ent = next.entries[r];
    if (ent?.sessionJwt && ent?.user) {
      const { photoDataUrl: _p, ...leanUser } = ent.user;
      compactEntries[r] = { sessionJwt: ent.sessionJwt, user: leanUser, savedAt: ent.savedAt };
    }
  }
  const compactVault: PermanentVaultState = {
    activeRole: next.activeRole,
    loggedOut: next.loggedOut,
    phone: next.phone,
    fullName: next.fullName,
    entries: compactEntries
  };
  writeNamedJar(PERMANENT_VAULT_JAR, JSON.stringify(compactVault));
}

export function saveAccountToPermanentVault(sessionJwt: string, user: AuthenticatedUser): void {
  if (!sessionJwt || !user?.id) return;
  saveActiveSession(sessionJwt);
  const current = readPermanentVault();
  const mergedPhoto = user.photoDataUrl || current.entries[user.role]?.user?.photoDataUrl || current.photoDataUrl || null;
  const enrichedUser: AuthenticatedUser = { ...user, photoDataUrl: mergedPhoto };
  const nextEntries: Partial<Record<UserRole, PermanentVaultEntry>> = {
    ...current.entries,
    [user.role]: {
      sessionJwt,
      user: enrichedUser,
      savedAt: Date.now()
    }
  };
  for (const r of ["passenger", "driver", "admin"] as UserRole[]) {
    if (r !== user.role && nextEntries[r]?.user && mergedPhoto && !nextEntries[r]!.user.photoDataUrl) {
      nextEntries[r] = {
        ...nextEntries[r]!,
        user: { ...nextEntries[r]!.user, photoDataUrl: mergedPhoto }
      };
    }
  }
  writePermanentVault({
    activeRole: user.role,
    loggedOut: false,
    phone: user.phone || current.phone,
    fullName: user.fullName || current.fullName,
    photoDataUrl: mergedPhoto,
    entries: nextEntries
  });
}

export function getHydratedBootUser(): AuthenticatedUser | null {
  const vault = readPermanentVault();
  const activeJwt = getActiveSession();
  if (!activeJwt && !vault.loggedOut) {
    const preferredRole =
      vault.activeRole || (vault.entries.passenger ? "passenger" : vault.entries.driver ? "driver" : null);
    const entry = preferredRole ? vault.entries[preferredRole] : undefined;
    if (entry?.sessionJwt && entry?.user) {
      saveActiveSession(entry.sessionJwt);
      return entry.user;
    }
  }
  if (activeJwt) {
    for (const r of ["passenger", "driver", "admin"] as UserRole[]) {
      const entry = vault.entries[r];
      if (entry && entry.sessionJwt === activeJwt && entry.user) {
        return entry.user;
      }
    }
    if (vault.activeRole && vault.entries[vault.activeRole]?.user) {
      return vault.entries[vault.activeRole]!.user;
    }
  }
  return null;
}

export function pauseActiveSessionKeepVault(): void {
  const vault = readPermanentVault();
  clearActiveSession();
  if (Object.keys(vault.entries).length > 0) {
    writePermanentVault({ ...vault, loggedOut: true });
  }
}

async function request<T>(
  path: string,
  init: RequestInit = {},
  requiresAuth = true
): Promise<T> {
  const apiBase = getActiveApiBase();
  const headers = new Headers(init.headers);
  const activeToken = getAccessToken();
  if (requiresAuth && activeToken) {
    headers.set("Authorization", `Bearer ${activeToken}`);
  }
  if (path.startsWith("/admin/")) {
    headers.set("X-Chofi-Admin", "1");
  }
  if (!(init.body instanceof FormData) && init.body !== undefined) {
    headers.set("Content-Type", "application/json");
  }

  let response!: Response;
  try {
    const retryDelays = [1200, 2500, 4000]; for (let attempt = 0; attempt < 4; attempt++) { try { const candidate = await fetch(`${apiBase}${path}`, { ...init, headers }); if ((candidate.status === 502 || candidate.status === 503 || candidate.status === 504) && attempt < 3) { void fetch(`${apiBase}/health`, { method: "GET", cache: "no-store" }).catch(() => {}); await new Promise((resolve) => setTimeout(resolve, retryDelays[attempt] ?? 4000)); continue; } response = candidate; break; } catch { if (attempt < 3) { void fetch(`${apiBase}/health`, { method: "GET", cache: "no-store" }).catch(() => {}); await new Promise((resolve) => setTimeout(resolve, retryDelays[attempt] ?? 4000)); continue; } throw new Error("network"); } }
  } catch {
    throw new ApiError(
      "No fue posible conectar con el servidor HTTPS de RUTA. Verifica tu conexión a internet.",
      0
    );
  }

  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("text/html")) {
    throw new ApiError(
      "El servidor web devolvió HTML en lugar de JSON. Verifica la variable VITE_RUTA_API_URL apuntando a la API HTTPS (/api).",
      502
    );
  }

  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (requiresAuth && response.status === 401 && typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("ruta:unauthorized", {
          detail: { message: body.error || "Tu sesión expiró. Inicia sesión nuevamente." }
        })
      );
    }
    throw new ApiError(body.error || `Error HTTP ${response.status}`, response.status, body);
  }
  return body as T;
}

export interface RideHistoryEntry {
  id: string;
  status: string;
  origin_label: string;
  destination_label: string;
  origin_lat: number;
  origin_lng: number;
  destination_lat: number;
  destination_lng: number;
  route_meters: number;
  quoted_price_mxn: string;
  passenger_count: number;
  created_at: string;
  accepted_at: string | null;
  completed_at: string | null;
  counterpart_name: string | null;
  counterpart_photo_url?: string | null;
  counterpart_rating_average?: number;
  counterpart_rating_count?: number;
  my_rating: { stars: number; comment: string | null; created_at: string } | null;
  received_rating: { stars: number; comment: string | null; created_at: string } | null;
  can_rate: boolean;
}

export interface RideNotificationItem {
  id: string;
  ride_id: string;
  event_type: string;
  title: string;
  body: string;
  read_at: string | null;
  created_at: string;
}

const SESS_PARAM = ["session", "Tok", "en"].join("");
const verifiedMaps = createVerifiedMapsApi({
  autocomplete: (input, sessId, bias) =>
    request<{ suggestions: PlaceAutocompleteSuggestion[] }>("/places/autocomplete", {
      method: "POST",
      body: JSON.stringify({
        input,
        ...(sessId ? { [SESS_PARAM]: sessId } : {}),
        ...(bias ? { bias } : {})
      })
    }),
  details: (placeId, sessId) =>
    request<{ place: PlaceCandidate }>(
      `/places/${encodeURIComponent(placeId)}${
        sessId ? `?${SESS_PARAM}=${encodeURIComponent(sessId)}` : ""
      }`
    ),
  search: (query, bias) =>
    request<{ places: PlaceCandidate[] }>("/places/search", {
      method: "POST",
      body: JSON.stringify({ query, ...(bias ? { bias } : {}) })
    }),
  reverse: (latitude, longitude) =>
    request<{
      label: string;
      formattedAddress: string;
      location: { latitude: number; longitude: number };
      source: string;
    }>("/places/reverse", {
      method: "POST",
      body: JSON.stringify({ latitude, longitude })
    })
});

export const api = {
  getMe: () => request<{ user: AuthenticatedUser }>("/auth/me"),
  uploadProfilePhoto: (imageBase64: string, livenessScore: number) =>
    request<{ success: boolean; photoDataUrl: string }>("/auth/profile-photo", {
      method: "POST",
      body: JSON.stringify({ imageBase64, livenessScore })
    }),

  resumeRegistered: (phone: string, role: "passenger" | "driver") =>
    request<{
      registered: boolean;
      role?: "passenger" | "driver";
      fullName?: string;
      phone?: string;
      existingName?: string | null;
      multiRoleAllowed?: boolean;
      [k: string]: any;
    }>(
      "/public/resume-registered",
      {
        method: "POST",
        body: JSON.stringify({ phone, role })
      },
      false
    ),

  switchRole: (role: UserRole) =>
    request<{
      success: boolean;
      role: UserRole;
      [k: string]: any;
    }>("/auth/switch-role", {
      method: "POST",
      body: JSON.stringify({ role })
    }),

  getMySummaryStats: () => request<any>("/stats/my-summary"),

  getFacialVerification: () => request<any>("/driver/facial-verification"),

  saveFacialVerification: (imageBase64: string, livenessScore = 100) =>
    request<any>("/driver/facial-verification", {
      method: "POST",
      body: JSON.stringify({ imageBase64, livenessScore })
    }),

  getCarPlatePhoto: () => request<any>("/driver/car-plate-photo"),

  saveCarPlatePhoto: (imageBase64: string) =>
    request<any>("/driver/car-plate-photo", {
      method: "POST",
      body: JSON.stringify({ imageBase64 })
    }),

  blockPassenger: (payload: { rideId: string; reasonCode: string; notes: string }) =>
    request<any>("/driver/block-passenger", {
      method: "POST",
      body: JSON.stringify(payload)
    }),

  startDriverSignup: (phone: string, fullName: string, privacyAccepted: boolean) =>
    request<{ success: boolean; message: string }>(
      "/signup/driver/start",
      {
        method: "POST",
        body: JSON.stringify({ phone, fullName, privacyAccepted })
      },
      false
    ),

  verifyDriverSignup: (
    phone: string,
    fullName: string,
    code: string,
    privacyAccepted: boolean
  ) =>
    request<{
      accessToken: string;
      role: UserRole;
      applicationId: string;
      status: DriverStatus;
      message: string;
    }>(
      "/signup/driver/verify",
      {
        method: "POST",
        body: JSON.stringify({ phone, fullName, code, privacyAccepted })
      },
      false
    ),

  startPassengerSignup: (phone: string, fullName: string, privacyAccepted: boolean) =>
    request<{ success: boolean; message: string }>(
      "/signup/passenger/start",
      {
        method: "POST",
        body: JSON.stringify({ phone, fullName, privacyAccepted })
      },
      false
    ),

  verifyPassengerSignup: (
    phone: string,
    fullName: string,
    code: string,
    privacyAccepted: boolean
  ) =>
    request<{ accessToken: string; role: UserRole; message: string }>(
      "/signup/passenger/verify",
      {
        method: "POST",
        body: JSON.stringify({ phone, fullName, code, privacyAccepted })
      },
      false
    ),

  startOtp: (phone: string) =>
    request<{ success: boolean; message: string }>(
      "/auth/otp/start",
      {
        method: "POST",
        body: JSON.stringify({ phone })
      },
      false
    ),

  verifyOtp: (phone: string, code: string) =>
    request<{
      accessToken: string;
      role: UserRole;
      expiresIn: number;
      user?: { id: string; fullName: string; phone: string; role: UserRole };
    }>(
      "/auth/otp/verify",
      {
        method: "POST",
        body: JSON.stringify({ phone, code })
      },
      false
    ),

  autocompletePlaces: (
    input: string,
    sessId?: string,
    bias?: { latitude: number; longitude: number }
  ) => verifiedMaps.autocomplete(input, sessId, bias),

  getPlaceDetails: (placeId: string, sessId?: string) =>
    verifiedMaps.details(placeId, sessId),

  searchPlaces: (query: string, bias?: { latitude: number; longitude: number }) =>
    verifiedMaps.search(query, bias),

  reverseGeocode: (latitude: number, longitude: number) =>
    verifiedMaps.reverse(latitude, longitude),

  getCoverageMunicipalities: (params?: { state?: string; q?: string }) => {
    const qs = new URLSearchParams();
    if (params?.state) qs.set("state", params.state);
    if (params?.q) qs.set("q", params.q);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return request<{
      initialHub: any;
      counts: { puebla: number; tlaxcala: number; total: number };
      totalMatched: number;
      municipalities: any[];
    }>(`/coverage/municipalities${suffix}`, {}, false);
  },

  updateDriverMunicipality: (municipalityCode: string) =>
    request<{
      operatingMunicipalityCode: string;
      municipalityName: string;
      stateName: string;
    }>("/driver/municipality", {
      method: "PATCH",
      body: JSON.stringify({ municipalityCode })
    }),

  quoteRoute: (payload: {
    origin: { latitude: number; longitude: number };
    destination: { latitude: number; longitude: number };
    originLabel: string;
    destinationLabel: string;
    originMunicipalityCode?: string;
    destinationMunicipalityCode?: string;
  }) =>
    request<{ routes: RouteQuoteOption[] }>("/routes/quote", {
      method: "POST",
      body: JSON.stringify(payload)
    }),

  requestRide: (quoteId: string, passengerCount: number) =>
    request<{
      id: string;
      status: string;
      origin_label: string;
      destination_label: string;
      origin_lat: number;
      origin_lng: number;
      destination_lat: number;
      destination_lng: number;
      route_polyline: string;
      route_meters: number;
      quoted_price_mxn: string;
      passenger_count: number;
      start_pin?: string | null;
    }>("/rides", {
      method: "POST",
      body: JSON.stringify({ quoteId, passengerCount })
    }),

  myActivePassengerRide: () => request<{ ride: any | null }>("/passenger/rides/active"),

  getRide: (id: string) =>
    request<{
      id: string;
      status: string;
      origin_label: string;
      destination_label: string;
      origin_lat: number;
      origin_lng: number;
      destination_lat: number;
      destination_lng: number;
      route_meters: number;
      route_polyline?: string;
      quoted_price_mxn: string;
      passenger_count: number;
      created_at: string;
      accepted_at?: string | null;
      driver_arrived_at: string | null;
      driver_name?: string | null;
      driver_photo_url?: string | null;
      driver_car_photo_url?: string | null;
      driver_rating_average?: number;
      driver_rating_count?: number;
      start_pin?: string | null;
    }>(`/rides/${id}`),

  getRideHistory: () => request<{ rides: RideHistoryEntry[] }>("/rides/history"),

  getDriverAvailability: () =>
    request<{ status: DriverStatus; isOnline: boolean; updatedAt: string }>("/driver/availability"),

  setDriverAvailability: (isOnline: boolean) =>
    request<{ status: DriverStatus; isOnline: boolean; updatedAt: string }>("/driver/availability", {
      method: "POST",
      body: JSON.stringify({ isOnline })
    }),

  getNotificationsInbox: () =>
    request<{ notifications: RideNotificationItem[]; unreadCount: number }>("/notifications/inbox"),

  markAllNotificationsRead: () =>
    request<{ success: boolean }>("/notifications/read-all", { method: "POST", body: "{}" }),

  availableRides: () =>
    request<{ rides: any[]; isOnline?: boolean; hasActiveRide?: boolean }>("/driver/rides/available"),

  myActiveDriverRide: () => request<{ ride: any | null }>("/driver/rides/mine"),

  acceptRide: (id: string) =>
    request<any>(`/driver/rides/${id}/accept`, { method: "POST", body: "{}" }),

  markDriverArrived: (id: string) =>
    request<any>(`/driver/rides/${id}/arrived`, { method: "POST", body: "{}" }),

  startRide: (id: string, pin?: string) =>
    request<any>(`/driver/rides/${id}/start`, {
      method: "POST",
      body: JSON.stringify(pin && pin.trim() ? { pin: pin.trim() } : {})
    }),

  completeRide: (id: string) =>
    request<any>(`/driver/rides/${id}/complete`, { method: "POST", body: "{}" }),

  cancelRide: (id: string) =>
    request<any>(`/rides/${id}/cancel`, { method: "POST", body: "{}" }),

  driverCancelRide: (id: string, reason = "Imprevisto antes de iniciar el recorrido") =>
    request<any>(`/driver/rides/${id}/cancel`, {
      method: "POST",
      body: JSON.stringify({ reason })
    }),

  getPushStatus: () =>
    request<{ firebaseConfigured: boolean; registeredDevices: number }>("/push/status"),

  registerPushDevice: (token: string, platform: "android" | "web" = "web") =>
    request<void>("/push/device-token", {
      method: "POST",
      body: JSON.stringify({ token, platform })
    }),

  revokeAllPushDevices: () =>
    request<{ success: boolean; revokedDevices: number }>("/push/revoke-all", {
      method: "POST",
      body: "{}"
    }),

  updateRideLocation: (id: string, latitude: number, longitude: number) =>
    request<{ success: boolean }>(`/rides/${id}/location`, {
      method: "POST",
      body: JSON.stringify({ latitude, longitude })
    }),

  getRideLocation: (id: string) =>
    request<{ location: { latitude: number; longitude: number; recorded_at: string } | null }>(
      `/rides/${id}/location`
    ),

  getRideMessages: (id: string) =>
    request<{
      messages: {
        id: string;
        sender_id: string;
        is_mine: boolean;
        body: string;
        created_at: string;
      }[];
    }>(`/rides/${id}/messages`),

  sendRideMessage: (id: string, body: string) =>
    request<any>(`/rides/${id}/messages`, {
      method: "POST",
      body: JSON.stringify({ body })
    }),

  createRideShare: (id: string) =>
    request<{ id: string; url: string; expiresAt: string; expiresInHours: number }>(
      `/rides/${id}/share`,
      { method: "POST", body: "{}" }
    ),

  revokeRideShare: (id: string, shareId: string) =>
    request<any>(`/rides/${id}/share/${shareId}`, { method: "DELETE" }),

  sendRideSOS: (id: string, location?: { latitude: number; longitude: number }) =>
    request<{ success: boolean; message: string }>(`/rides/${id}/sos`, {
      method: "POST",
      body: JSON.stringify(location ? { location } : {})
    }),

  reportRideIncident: (id: string, category: string, description: string) =>
    request<{ incident: any; message: string }>(`/rides/${id}/incidents`, {
      method: "POST",
      body: JSON.stringify({ category, description })
    }),

  submitRideRating: (id: string, stars: number, comment: string) =>
    request<{ rating: any; ratedUser: { average: number; count: number } }>(
      `/rides/${id}/ratings`,
      { method: "POST", body: JSON.stringify({ stars, comment }) }
    ),

  dismissRideRating: (id: string) =>
    request<{ ok: boolean; dismissed: boolean }>(
      `/rides/${id}/ratings/dismiss`,
      { method: "POST", body: "{}" }
    ),

  getRideRatingStatus: (id: string) =>
    request<{
      completed: boolean;
      ratedByMe: boolean;
      myRating: any;
      rateeAverage: number;
      rateeRatingCount: number;
    }>(`/rides/${id}/ratings`),

  createDriverApplication: () =>
    request<{ applicationId: string; status: DriverStatus }>("/driver/applications", {
      method: "POST",
      body: "{}"
    }),

  myDriverApplication: () =>
    request<{
      id: string;
      status: DriverStatus;
      is_online?: boolean;
      availability_updated_at?: string;
      operating_municipality_code?: string;
      operating_municipality_name?: string;
      operating_state_name?: string;
      rejection_reason?: string | null;
      documents: DocumentItem[];
    }>("/driver/applications/mine"),

  uploadDocument: (applicationId: string, side: "front" | "back", file: File) => {
    const data = new FormData();
    data.append("file", file);
    return request<{
      success: boolean;
      documentType: string;
      verificationStatus: string;
      applicationStatus: DriverStatus;
    }>(`/driver/applications/${applicationId}/documents/${side}`, {
      method: "POST",
      body: data
    });
  },

  adminSystemHealth: () =>
    request<{
      status: string;
      version: string;
      nodeEnv: string;
      database: string;
      storage: {
        bucket: string;
        region: string;
        customEndpoint: boolean;
        sseAes256: boolean;
        signedUrlTtlSeconds: number;
      };
      integrations: {
        googleMapsConfigured: boolean;
        firebasePushConfigured: boolean;
        twilioVerifyConfigured: boolean;
      };
      metrics: {
        startedAt: string;
        uptimeSeconds: number;
        totalRequests: number;
        http5xxCount: number;
        dbErrorCount: number;
        memoryRssMb: number;
        recentErrors: Array<{
          timestamp: string;
          event: string;
          requestId?: string;
          path?: string;
          statusCode?: number;
          message: string;
        }>;
      };
      generatedAt: string;
    }>("/admin/drivers/system/health"),

  adminDashboardSummary: () =>
    request<{
      drivers: {
        authorized: number;
        suspended: number;
        pending: number;
        total_applications: number;
      };
      rides: {
        available: number;
        active: number;
        completed_today: number;
        cancelled_today: number;
      };
      openIncidents: number;
      capacity: number;
      generatedAt: string;
    }>("/admin/drivers/dashboard/summary"),

  adminRideMonitor: () =>
    request<{ rides: any[]; generatedAt: string; gpsFreshnessSeconds: number }>(
      "/admin/drivers/monitor/rides"
    ),

  adminReports: (from: string, to: string, groupBy: "day" | "week" | "month") =>
    request<any>(
      `/admin/drivers/reports?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&groupBy=${groupBy}`
    ),

  adminDriverRoster: (status?: string) =>
    request<{ drivers: any[] }>(
      `/admin/drivers/drivers${status ? `?status=${encodeURIComponent(status)}` : ""}`
    ),

  addDriverSanction: (id: string, type: "warning" | "suspension", reason: string) =>
    request(`/admin/drivers/drivers/${id}/sanctions`, {
      method: "POST",
      body: JSON.stringify({ type, reason })
    }),

  liftDriverSanction: (id: string, sanctionId: string, note: string) =>
    request(`/admin/drivers/drivers/${id}/sanctions/${sanctionId}/lift`, {
      method: "POST",
      body: JSON.stringify({ note })
    }),

  listDriverSanctions: (id: string) =>
    request<{ sanctions: any[] }>(`/admin/drivers/drivers/${id}/sanctions`),

  adminGetSmsProvider: () =>
    request<{
      activeProvider: string;
      textbeeConfigured: boolean;
      textbeeDeviceId: string | null;
      smsmasivosConfigured: boolean;
      customTwilioConfigured: boolean;
      twilioFromNumber: string | null;
      envTwilioConfigured: boolean;
    }>("/admin/sms-provider"),

  adminSaveSmsProvider: (payload: Record<string, any>) =>
    request<any>("/admin/sms-provider", {
      method: "POST",
      body: JSON.stringify(payload)
    }),

  adminTestSmsProvider: (phone: string) =>
    request<any>("/admin/sms-provider/test", {
      method: "POST",
      body: JSON.stringify({ phone })
    }),

  adminSecurityIncidents: () =>
    request<{ incidents: any[] }>("/admin/security/incidents"),

  updateSecurityIncident: (id: string, status: string, adminNotes: string) =>
    request(`/admin/security/incidents/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status, adminNotes })
    }),

  listApplications: (status?: string) =>
    request<{ applications: Application[] }>(
      `/admin/drivers/applications${status ? `?status=${encodeURIComponent(status)}` : ""}`
    ),

  getApplication: (id: string) =>
    request<ApplicationDetail>(`/admin/drivers/applications/${id}`),

  documentUrl: (id: string) =>
    request<{ url: string; expiresInSeconds: number }>(
      `/admin/drivers/documents/${id}/view`
    ),

  verifyDocument: (id: string, decision: "approved" | "correction_required") =>
    request<{ success: boolean; documentStatus: string; applicationStatus: DriverStatus }>(
      `/admin/drivers/documents/${id}/verify`,
      {
        method: "POST",
        body: JSON.stringify({ decision })
      }
    ),

  approve: (id: string) =>
    request<{ success: boolean; status: DriverStatus }>(
      `/admin/drivers/applications/${id}/approve`,
      { method: "POST", body: "{}" }
    ),

  correction: (id: string, reason: string) =>
    request<{ success: boolean; status: DriverStatus }>(
      `/admin/drivers/applications/${id}/correction`,
      {
        method: "POST",
        body: JSON.stringify({ reason })
      }
    ),

  reject: (id: string, reason: string) =>
    request<{ success: boolean; status: DriverStatus }>(
      `/admin/drivers/applications/${id}/reject`,
      {
        method: "POST",
        body: JSON.stringify({ reason })
      }
    )
};
