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

const API = (import.meta.env.VITE_RUTA_API_URL || "http://localhost:3000/api").replace(/\/$/, "");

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
  const headers = new Headers(init.headers);
  const activeToken = token();
  if (requiresAuth && activeToken) {
    headers.set("Authorization", `Bearer ${activeToken}`);
  }
  if (!(init.body instanceof FormData) && init.body) {
    headers.set("Content-Type", "application/json");
  }
  const response = await fetch(`${API}${path}`, { ...init, headers });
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
    request<{ success: boolean; message: string }>(
      "/signup/driver/start",
      {
        method: "POST",
        body: JSON.stringify({ phone, fullName, privacyAccepted: true })
      },
      false
    ),
  verifyDriverSignup: (phone: string, fullName: string, code: string) =>
    request<{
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
    request<{ success: boolean; message: string }>(
      "/signup/passenger/start",
      {
        method: "POST",
        body: JSON.stringify({ phone, fullName, privacyAccepted: true })
      },
      false
    ),
  verifyPassengerSignup: (phone: string, fullName: string, code: string) =>
    request<{ accessToken: string; role: string; message: string }>(
      "/signup/passenger/verify",
      {
        method: "POST",
        body: JSON.stringify({ phone, fullName, code, privacyAccepted: true })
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
    request<{ accessToken: string; role: string; expiresIn: number }>(
      "/auth/otp/verify",
      {
        method: "POST",
        body: JSON.stringify({ phone, code })
      },
      false
    ),
  searchPlaces: (query: string) =>
    request<{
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
    request<{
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
    request<{ id: string; status: string; route_meters: number; quoted_price_mxn: string }>(
      "/rides",
      { method: "POST", body: JSON.stringify({ quoteId, passengerCount }) }
    ),
  myActivePassengerRide: () => request<{ ride: any | null }>("/passenger/rides/active"),
  getRide: (id: string) =>
    request<{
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
  availableRides: () => request<{ rides: any[] }>("/driver/rides/available"),
  myActiveDriverRide: () => request<{ ride: any | null }>("/driver/rides/mine"),
  acceptRide: (id: string) =>
    request(`/driver/rides/${id}/accept`, { method: "POST", body: "{}" }),
  markDriverArrived: (id: string) =>
    request(`/driver/rides/${id}/arrived`, { method: "POST", body: "{}" }),
  startRide: (id: string) =>
    request(`/driver/rides/${id}/start`, { method: "POST", body: "{}" }),
  completeRide: (id: string) =>
    request(`/driver/rides/${id}/complete`, { method: "POST", body: "{}" }),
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
  createRideShare: (id: string) =>
    request<{ id: string; url: string; expiresAt: string; expiresInHours: number }>(
      `/rides/${id}/share`,
      { method: "POST", body: "{}" }
    ),
  revokeRideShare: (id: string, shareId: string) =>
    request(`/rides/${id}/share/${shareId}`, { method: "DELETE" }),
  adminSecurityIncidents: () => request<{ incidents: any[] }>("/admin/security/incidents"),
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
  updateSecurityIncident: (id: string, status: string, adminNotes: string) =>
    request(`/admin/security/incidents/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status, adminNotes })
    }),
  submitRideRating: (id: string, stars: number, comment: string) =>
    request<{ rating: any; ratedUser: { average: number; count: number } }>(
      `/rides/${id}/ratings`,
      { method: "POST", body: JSON.stringify({ stars, comment }) }
    ),
  getRideRatingStatus: (id: string) =>
    request<{
      completed: boolean;
      ratedByMe: boolean;
      myRating: any;
      rateeAverage: number;
      rateeRatingCount: number;
    }>(`/rides/${id}/ratings`),
  cancelRide: (id: string) =>
    request(`/rides/${id}/cancel`, { method: "POST", body: "{}" }),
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
    request(`/rides/${id}/messages`, { method: "POST", body: JSON.stringify({ body }) }),
  updateRideLocation: (id: string, latitude: number, longitude: number) =>
    request(`/rides/${id}/location`, {
      method: "POST",
      body: JSON.stringify({ latitude, longitude })
    }),
  getRideLocation: (id: string) =>
    request<{ location: { latitude: number; longitude: number; recorded_at: string } | null }>(
      `/rides/${id}/location`
    ),
  listApplications: (status?: string) =>
    request<{ applications: Application[] }>(
      `/admin/drivers/applications${status ? `?status=${encodeURIComponent(status)}` : ""}`
    ),
  getApplication: (id: string) =>
    request<ApplicationDetail>(`/admin/drivers/applications/${id}`),
  documentUrl: (id: string) =>
    request<{ url: string; expiresInSeconds: number }>(`/admin/drivers/documents/${id}/view`),
  verifyDocument: (id: string, decision: "approved" | "correction_required") =>
    request(`/admin/drivers/documents/${id}/verify`, {
      method: "POST",
      body: JSON.stringify({ decision })
    }),
  approve: (id: string) =>
    request(`/admin/drivers/applications/${id}/approve`, { method: "POST", body: "{}" }),
  correction: (id: string, reason: string) =>
    request(`/admin/drivers/applications/${id}/correction`, {
      method: "POST",
      body: JSON.stringify({ reason })
    }),
  reject: (id: string, reason: string) =>
    request(`/admin/drivers/applications/${id}/reject`, {
      method: "POST",
      body: JSON.stringify({ reason })
    }),
  createDriverApplication: () =>
    request<{ applicationId: string; status: DriverStatus }>("/driver/applications", {
      method: "POST",
      body: "{}"
    }),
  myDriverApplication: () =>
    request<{
      id: string;
      status: DriverStatus;
      rejection_reason?: string | null;
      documents: Document[];
    }>("/driver/applications/mine"),
  uploadDocument: (applicationId: string, side: "front" | "back", file: File) => {
    const data = new FormData();
    data.append("file", file);
    return request(`/driver/applications/${applicationId}/documents/${side}`, {
      method: "POST",
      body: data
    });
  }
};
