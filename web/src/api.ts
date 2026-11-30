import { demoApi } from "./demoApi";

export type DriverStatus =
  | "incomplete"
  | "pending"
  | "documentation_incomplete"
  | "under_review"
  | "correction_required"
  | "authorized"
  | "rejected"
  | "suspended";

export type Application = {
  id: string;
  user_id: string;
  full_name?: string | null;
  status: DriverStatus;
  submitted_at?: string | null;
  created_at: string;
  document_count: number;
};

export type Document = {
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
  documents: Document[];
  history?: ApprovalHistoryItem[];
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
    const nativeUrl = window.RutaNative?.getApiBase?.() || "";
    if (nativeUrl && !nativeUrl.includes(".invalid")) {
      return nativeUrl.replace(/\/$/, "");
    }
  } catch {
    // Ignore bridge lookup errors
  }
  try {
    const customUrl = localStorage.getItem("ruta_custom_api_url") || "";
    if (customUrl) return customUrl.replace(/\/$/, "");
  } catch {
    // Ignore storage errors
  }
  const envUrl = import.meta.env.VITE_RUTA_API_URL || "";
  if (envUrl && !envUrl.includes(".invalid")) {
    return envUrl.replace(/\/$/, "");
  }
  return "http://localhost:3000/api";
}

export function isLiveServerConfigured(): boolean {
  const base = getActiveApiBase();
  return (
    base.startsWith("https://") &&
    !base.includes(".invalid") &&
    !base.includes("localhost")
  );
}

export function isDemoMode(): boolean {
  try {
    return sessionStorage.getItem("ruta_demo_mode") === "1";
  } catch {
    return false;
  }
}

export function setDemoMode(enabled: boolean): void {
  try {
    if (enabled) sessionStorage.setItem("ruta_demo_mode", "1");
    else sessionStorage.removeItem("ruta_demo_mode");
  } catch {
    // Ignore storage errors
  }
}

export function saveCustomApiBase(rawUrl: string): boolean {
  const trimmed = rawUrl.trim().replace(/\/$/, "");
  if (!trimmed) {
    try {
      localStorage.removeItem("ruta_custom_api_url");
      window.RutaNative?.setApiBase?.("");
    } catch {
      // Ignore
    }
    return true;
  }
  if (!/^https:\/\/[^/\s]+/i.test(trimmed)) {
    return false;
  }
  const normalized = trimmed.endsWith("/api") ? trimmed : `${trimmed}/api`;
  try {
    localStorage.setItem("ruta_custom_api_url", normalized);
    window.RutaNative?.setApiBase?.(normalized);
    setDemoMode(false);
  } catch {
    // Ignore
  }
  return true;
}

function token() {
  try {
    return sessionStorage.getItem("ruta_access_token") || "";
  } catch {
    return "";
  }
}

async function request<T>(
  path: string,
  init: RequestInit = {},
  requiresAuth = true
): Promise<T> {
  const apiBase = getActiveApiBase();
  const headers = new Headers(init.headers);
  const activeToken = token();
  if (requiresAuth && activeToken) {
    headers.set("Authorization", `Bearer ${activeToken}`);
  }
  if (!(init.body instanceof FormData) && init.body) {
    headers.set("Content-Type", "application/json");
  }
  let response: Response;
  try {
    response = await fetch(`${apiBase}${path}`, { ...init, headers });
  } catch {
    throw new ApiError(
      "No se pudo conectar al servidor API. Configura la URL HTTPS de tu servidor o activa el Modo Demo.",
      0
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

export const api = {
  startDriverSignup: (phone: string, fullName: string) =>
    isDemoMode()
      ? demoApi.startDriverSignup(phone, fullName)
      : request<{ success: boolean; message: string }>(
          "/signup/driver/start",
          {
            method: "POST",
            body: JSON.stringify({ phone, fullName, privacyAccepted: true })
          },
          false
        ),
  verifyDriverSignup: (phone: string, fullName: string, code: string) =>
    isDemoMode()
      ? demoApi.verifyDriverSignup(phone, fullName, code)
      : request<{
          accessToken: string;
          role: string;
          applicationId: string;
          status: DriverStatus;
          message: string;
        }>(
          "/signup/driver/verify",
          {
            method: "POST",
            body: JSON.stringify({ phone, fullName, code, privacyAccepted: true })
          },
          false
        ),
  startPassengerSignup: (phone: string, fullName: string) =>
    isDemoMode()
      ? demoApi.startPassengerSignup(phone, fullName)
      : request<{ success: boolean; message: string }>(
          "/signup/passenger/start",
          {
            method: "POST",
            body: JSON.stringify({ phone, fullName, privacyAccepted: true })
          },
          false
        ),
  verifyPassengerSignup: (phone: string, fullName: string, code: string) =>
    isDemoMode()
      ? demoApi.verifyPassengerSignup(phone, fullName, code)
      : request<{ accessToken: string; role: string; message: string }>(
          "/signup/passenger/verify",
          {
            method: "POST",
            body: JSON.stringify({ phone, fullName, code, privacyAccepted: true })
          },
          false
        ),
  startOtp: (phone: string) =>
    isDemoMode()
      ? demoApi.startOtp(phone)
      : request<{ success: boolean; message: string }>(
          "/auth/otp/start",
          {
            method: "POST",
            body: JSON.stringify({ phone })
          },
          false
        ),
  verifyOtp: (phone: string, code: string) =>
    isDemoMode()
      ? demoApi.verifyOtp(phone, code)
      : request<{ accessToken: string; role: string; expiresIn: number }>(
          "/auth/otp/verify",
          {
            method: "POST",
            body: JSON.stringify({ phone, code })
          },
          false
        ),
  searchPlaces: (query: string) =>
    isDemoMode()
      ? demoApi.searchPlaces(query)
      : request<{
          places: {
            placeId: string;
            name: string;
            address: string;
            location: { latitude: number; longitude: number };
          }[];
        }>("/places/search", { method: "POST", body: JSON.stringify({ query }) }),
  quoteRoute: (payload: {
    origin: { latitude: number; longitude: number };
    destination: { latitude: number; longitude: number };
    originLabel: string;
    destinationLabel: string;
  }) =>
    isDemoMode()
      ? demoApi.quoteRoute(payload)
      : request<{
          routes: {
            quoteId: string;
            distanceMeters: number;
            distanceKm: number;
            duration: string;
            encodedPolyline: string;
            priceMxn: number;
            expiresAt: string;
          }[];
        }>("/routes/quote", { method: "POST", body: JSON.stringify(payload) }),
  requestRide: (quoteId: string, passengerCount: number) =>
    isDemoMode()
      ? demoApi.requestRide(quoteId, passengerCount)
      : request<{
          id: string;
          status: string;
          route_meters: number;
          quoted_price_mxn: string;
        }>("/rides", { method: "POST", body: JSON.stringify({ quoteId, passengerCount }) }),
  myActivePassengerRide: () =>
    isDemoMode()
      ? demoApi.myActivePassengerRide()
      : request<{ ride: any | null }>("/passenger/rides/active"),
  getRide: (id: string) =>
    isDemoMode()
      ? demoApi.getRide(id)
      : request<{
          id: string;
          status: string;
          origin_label: string;
          destination_label: string;
          route_meters: number;
          route_polyline?: string;
          quoted_price_mxn: string;
          passenger_count: number;
          created_at: string;
          driver_arrived_at: string | null;
        }>(`/rides/${id}`),
  availableRides: () =>
    isDemoMode() ? demoApi.availableRides() : request<{ rides: any[] }>("/driver/rides/available"),
  myActiveDriverRide: () =>
    isDemoMode()
      ? demoApi.myActiveDriverRide()
      : request<{ ride: any | null }>("/driver/rides/mine"),
  acceptRide: (id: string) =>
    isDemoMode()
      ? demoApi.acceptRide(id)
      : request(`/driver/rides/${id}/accept`, { method: "POST", body: "{}" }),
  markDriverArrived: (id: string) =>
    isDemoMode()
      ? demoApi.markDriverArrived(id)
      : request(`/driver/rides/${id}/arrived`, { method: "POST", body: "{}" }),
  startRide: (id: string) =>
    isDemoMode()
      ? demoApi.startRide(id)
      : request(`/driver/rides/${id}/start`, { method: "POST", body: "{}" }),
  completeRide: (id: string) =>
    isDemoMode()
      ? demoApi.completeRide(id)
      : request(`/driver/rides/${id}/complete`, { method: "POST", body: "{}" }),
  sendRideSOS: (id: string, location?: { latitude: number; longitude: number }) =>
    isDemoMode()
      ? demoApi.sendRideSOS(id, location)
      : request<{ success: boolean; message: string }>(`/rides/${id}/sos`, {
          method: "POST",
          body: JSON.stringify(location ? { location } : {})
        }),
  reportRideIncident: (id: string, category: string, description: string) =>
    isDemoMode()
      ? demoApi.reportRideIncident(id, category, description)
      : request<{ incident: any; message: string }>(`/rides/${id}/incidents`, {
          method: "POST",
          body: JSON.stringify({ category, description })
        }),
  createRideShare: (id: string) =>
    isDemoMode()
      ? demoApi.createRideShare(id)
      : request<{ id: string; url: string; expiresAt: string; expiresInHours: number }>(
          `/rides/${id}/share`,
          { method: "POST", body: "{}" }
        ),
  revokeRideShare: (id: string, shareId: string) =>
    isDemoMode()
      ? demoApi.revokeRideShare(id, shareId)
      : request(`/rides/${id}/share/${shareId}`, { method: "DELETE" }),
  adminSecurityIncidents: () =>
    isDemoMode()
      ? demoApi.adminSecurityIncidents()
      : request<{ incidents: any[] }>("/admin/security/incidents"),
  adminDashboardSummary: () =>
    isDemoMode()
      ? demoApi.adminDashboardSummary()
      : request<{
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
    isDemoMode()
      ? demoApi.adminRideMonitor()
      : request<{ rides: any[]; generatedAt: string; gpsFreshnessSeconds: number }>(
          "/admin/drivers/monitor/rides"
        ),
  adminReports: (from: string, to: string, groupBy: "day" | "week" | "month") =>
    isDemoMode()
      ? demoApi.adminReports(from, to, groupBy)
      : request<any>(
          `/admin/drivers/reports?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&groupBy=${groupBy}`
        ),
  adminDriverRoster: (status?: string) =>
    isDemoMode()
      ? demoApi.adminDriverRoster(status)
      : request<{ drivers: any[] }>(
          `/admin/drivers/drivers${status ? `?status=${encodeURIComponent(status)}` : ""}`
        ),
  addDriverSanction: (id: string, type: "warning" | "suspension", reason: string) =>
    isDemoMode()
      ? demoApi.addDriverSanction(id, type, reason)
      : request(`/admin/drivers/drivers/${id}/sanctions`, {
          method: "POST",
          body: JSON.stringify({ type, reason })
        }),
  liftDriverSanction: (id: string, sanctionId: string, note: string) =>
    isDemoMode()
      ? demoApi.liftDriverSanction(id, sanctionId, note)
      : request(`/admin/drivers/drivers/${id}/sanctions/${sanctionId}/lift`, {
          method: "POST",
          body: JSON.stringify({ note })
        }),
  listDriverSanctions: (id: string) =>
    isDemoMode()
      ? demoApi.listDriverSanctions(id)
      : request<{ sanctions: any[] }>(`/admin/drivers/drivers/${id}/sanctions`),
  updateSecurityIncident: (id: string, status: string, adminNotes: string) =>
    isDemoMode()
      ? demoApi.updateSecurityIncident(id, status, adminNotes)
      : request(`/admin/security/incidents/${id}`, {
          method: "PATCH",
          body: JSON.stringify({ status, adminNotes })
        }),
  submitRideRating: (id: string, stars: number, comment: string) =>
    isDemoMode()
      ? demoApi.submitRideRating(id, stars, comment)
      : request<{ rating: any; ratedUser: { average: number; count: number } }>(
          `/rides/${id}/ratings`,
          { method: "POST", body: JSON.stringify({ stars, comment }) }
        ),
  getRideRatingStatus: (id: string) =>
    isDemoMode()
      ? demoApi.getRideRatingStatus(id)
      : request<{
          completed: boolean;
          ratedByMe: boolean;
          myRating: any;
          rateeAverage: number;
          rateeRatingCount: number;
        }>(`/rides/${id}/ratings`),
  cancelRide: (id: string) =>
    isDemoMode()
      ? demoApi.cancelRide(id)
      : request(`/rides/${id}/cancel`, { method: "POST", body: "{}" }),
  getRideMessages: (id: string) =>
    isDemoMode()
      ? demoApi.getRideMessages(id)
      : request<{
          messages: {
            id: string;
            sender_id: string;
            is_mine: boolean;
            body: string;
            created_at: string;
          }[];
        }>(`/rides/${id}/messages`),
  sendRideMessage: (id: string, body: string) =>
    isDemoMode()
      ? demoApi.sendRideMessage(id, body)
      : request(`/rides/${id}/messages`, { method: "POST", body: JSON.stringify({ body }) }),
  updateRideLocation: (id: string, latitude: number, longitude: number) =>
    isDemoMode()
      ? demoApi.updateRideLocation(id, latitude, longitude)
      : request(`/rides/${id}/location`, {
          method: "POST",
          body: JSON.stringify({ latitude, longitude })
        }),
  getRideLocation: (id: string) =>
    isDemoMode()
      ? demoApi.getRideLocation(id)
      : request<{ location: { latitude: number; longitude: number; recorded_at: string } | null }>(
          `/rides/${id}/location`
        ),
  listApplications: (status?: string) =>
    isDemoMode()
      ? demoApi.listApplications(status)
      : request<{ applications: Application[] }>(
          `/admin/drivers/applications${status ? `?status=${encodeURIComponent(status)}` : ""}`
        ),
  getApplication: (id: string) =>
    isDemoMode()
      ? demoApi.getApplication(id)
      : request<ApplicationDetail>(`/admin/drivers/applications/${id}`),
  documentUrl: (id: string) =>
    isDemoMode()
      ? demoApi.documentUrl(id)
      : request<{ url: string; expiresInSeconds: number }>(
          `/admin/drivers/documents/${id}/view`
        ),
  verifyDocument: (id: string, decision: "approved" | "correction_required") =>
    isDemoMode()
      ? demoApi.verifyDocument(id, decision)
      : request(`/admin/drivers/documents/${id}/verify`, {
          method: "POST",
          body: JSON.stringify({ decision })
        }),
  approve: (id: string) =>
    isDemoMode()
      ? demoApi.approve(id)
      : request(`/admin/drivers/applications/${id}/approve`, { method: "POST", body: "{}" }),
  correction: (id: string, reason: string) =>
    isDemoMode()
      ? demoApi.correction(id, reason)
      : request(`/admin/drivers/applications/${id}/correction`, {
          method: "POST",
          body: JSON.stringify({ reason })
        }),
  reject: (id: string, reason: string) =>
    isDemoMode()
      ? demoApi.reject(id, reason)
      : request(`/admin/drivers/applications/${id}/reject`, {
          method: "POST",
          body: JSON.stringify({ reason })
        }),
  createDriverApplication: () =>
    isDemoMode()
      ? demoApi.createDriverApplication()
      : request<{ applicationId: string; status: DriverStatus }>("/driver/applications", {
          method: "POST",
          body: "{}"
        }),
  myDriverApplication: () =>
    isDemoMode()
      ? demoApi.myDriverApplication()
      : request<{
          id: string;
          status: DriverStatus;
          rejection_reason?: string | null;
          documents: Document[];
        }>("/driver/applications/mine"),
  uploadDocument: (applicationId: string, side: "front" | "back", file: File) => {
    if (isDemoMode()) return demoApi.uploadDocument(applicationId, side, file);
    const data = new FormData();
    data.append("file", file);
    return request(`/driver/applications/${applicationId}/documents/${side}`, {
      method: "POST",
      body: data
    });
  }
};
