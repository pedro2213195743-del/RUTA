import type { Application, ApplicationDetail, DriverStatus } from "./api";

const PUEBLA_PLACES = [
  {
    placeId: "demo-catedral",
    name: "Catedral de Puebla (Centro Histórico)",
    address: "C. 16 de Septiembre s/n, Centro, 72000 Heroica Puebla de Zaragoza, Pue.",
    location: { latitude: 19.0428, longitude: -98.1985 }
  },
  {
    placeId: "demo-angelopolis",
    name: "Centro Comercial Angelópolis",
    address: "Blvd. del Niño Poblano 2510, Concepción la Cruz, 72190 Puebla, Pue.",
    location: { latitude: 19.0312, longitude: -98.2326 }
  },
  {
    placeId: "demo-capu",
    name: "CAPU · Central de Autobuses de Puebla",
    address: "Blvd. Norte 4222, Las Cuartillas, 72050 Heroica Puebla de Zaragoza, Pue.",
    location: { latitude: 19.0748, longitude: -98.2045 }
  },
  {
    placeId: "demo-estrella",
    name: "Estrella de Puebla (Parque Lineal)",
    address: "Osa Mayor 2520, Reserva Territorial Atlixcáyotl, 72190 Puebla, Pue.",
    location: { latitude: 19.0345, longitude: -98.2301 }
  },
  {
    placeId: "demo-buap",
    name: "BUAP · Ciudad Universitaria",
    address: "Av. San Claudio s/n, Jardines de San Manuel, 72570 Puebla, Pue.",
    location: { latitude: 18.9995, longitude: -98.2014 }
  },
  {
    placeId: "demo-cholula",
    name: "Zócalo de San Pedro Cholula",
    address: "Portal Guerrero, Centro, 72760 Cholula de Rivadavia, Pue.",
    location: { latitude: 19.0631, longitude: -98.3065 }
  }
];

function haversineMeters(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number }
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * sinLng * sinLng;
  return Math.max(600, Math.round(2 * R * Math.asin(Math.min(1, Math.sqrt(h))) * 1.28));
}

function encodePointValue(value: number): string {
  let v = value < 0 ? ~(value << 1) : value << 1;
  let out = "";
  while (v >= 0x20) {
    out += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
    v >>= 5;
  }
  out += String.fromCharCode(v + 63);
  return out;
}

function encodeSimplePolyline(points: Array<[number, number]>): string {
  let lastLat = 0;
  let lastLng = 0;
  let result = "";
  for (const [lat, lng] of points) {
    const iLat = Math.round(lat * 1e5);
    const iLng = Math.round(lng * 1e5);
    result += encodePointValue(iLat - lastLat);
    result += encodePointValue(iLng - lastLng);
    lastLat = iLat;
    lastLng = iLng;
  }
  return result;
}

const priceFor = (meters: number) => Math.round(meters * 1.5) / 100;

type DemoState = {
  quotes: Map<string, any>;
  rides: any[];
  messages: Record<string, any[]>;
  ratings: Record<string, any>;
  incidents: any[];
  applications: ApplicationDetail[];
  sanctions: Record<string, any[]>;
};

const demoState: DemoState = {
  quotes: new Map(),
  rides: [
    {
      id: "11111111-2222-4333-8444-555555555501",
      status: "available",
      origin_label: "Catedral de Puebla (Centro Histórico)",
      destination_label: "Centro Comercial Angelópolis",
      origin_lat: 19.0428,
      origin_lng: -98.1985,
      destination_lat: 19.0312,
      destination_lng: -98.2326,
      route_meters: 4850,
      route_polyline: encodeSimplePolyline([
        [19.0428, -98.1985],
        [19.0385, -98.211],
        [19.0342, -98.223],
        [19.0312, -98.2326]
      ]),
      quoted_price_mxn: "72.75",
      passenger_count: 2,
      created_at: new Date(Date.now() - 4 * 60_000).toISOString(),
      accepted_at: null,
      driver_arrived_at: null,
      started_at: null,
      completed_at: null,
      driver_reference: null,
      ownedByDemoPassenger: false
    }
  ],
  messages: {},
  ratings: {},
  incidents: [],
  applications: [
    {
      id: "aaaa1111-2222-4333-8444-bbbbbbbbbb01",
      user_id: "dddd1111-2222-4333-8444-eeeeeeeeee01",
      full_name: "Carlos Mendoza · Conductor Demo",
      status: "authorized",
      submitted_at: new Date(Date.now() - 86400_000).toISOString(),
      documents: [
        {
          id: "doc00001-2222-4333-8444-000000000001",
          type: "ine_front",
          verificationStatus: "approved",
          uploadedAt: new Date(Date.now() - 86000_000).toISOString()
        },
        {
          id: "doc00001-2222-4333-8444-000000000002",
          type: "ine_back",
          verificationStatus: "approved",
          uploadedAt: new Date(Date.now() - 85900_000).toISOString()
        }
      ],
      history: [
        {
          id: "hist-1",
          previous_status: "under_review",
          new_status: "authorized",
          comments: "Expediente demo autorizado",
          created_at: new Date(Date.now() - 80000_000).toISOString(),
          administrator_name: "Administrador Demo"
        }
      ]
    },
    {
      id: "aaaa1111-2222-4333-8444-bbbbbbbbbb02",
      user_id: "dddd1111-2222-4333-8444-eeeeeeeeee02",
      full_name: "Laura Ramírez · Solicitud en revisión",
      status: "pending",
      submitted_at: new Date(Date.now() - 3600_000).toISOString(),
      documents: [
        {
          id: "doc00002-2222-4333-8444-000000000001",
          type: "ine_front",
          verificationStatus: "pending",
          uploadedAt: new Date(Date.now() - 3500_000).toISOString()
        },
        {
          id: "doc00002-2222-4333-8444-000000000002",
          type: "ine_back",
          verificationStatus: "pending",
          uploadedAt: new Date(Date.now() - 3400_000).toISOString()
        }
      ],
      history: []
    }
  ],
  sanctions: {}
};

function uid(): string {
  return "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export const demoApi = {
  async startOtp(_phone: string) {
    return { success: true, message: "Modo Demo: ingresa cualquier código de 6 dígitos (ej. 123456)." };
  },
  async verifyOtp(_phone: string, _code: string) {
    const role = sessionStorage.getItem("ruta_role") || "passenger";
    return { accessToken: `demo-token-${role}`, role, expiresIn: 7200 };
  },
  async startPassengerSignup(_phone: string, _fullName: string) {
    return { success: true, message: "Modo Demo: ingresa el código 123456 para continuar." };
  },
  async verifyPassengerSignup(_phone: string, _fullName: string, _code: string) {
    return {
      accessToken: "demo-token-passenger",
      role: "passenger",
      message: "Cuenta demo de pasajero activa."
    };
  },
  async startDriverSignup(_phone: string, _fullName: string) {
    return { success: true, message: "Modo Demo: ingresa el código 123456 para continuar." };
  },
  async verifyDriverSignup(_phone: string, fullName: string, _code: string) {
    const app = demoState.applications[0];
    if (fullName) app.full_name = fullName;
    return {
      accessToken: "demo-token-driver",
      role: "driver",
      applicationId: app.id,
      status: app.status,
      message: "Cuenta demo de conductor activa."
    };
  },
  async searchPlaces(query: string) {
    const q = query.toLowerCase();
    const matched = PUEBLA_PLACES.filter(
      (p) => p.name.toLowerCase().includes(q) || p.address.toLowerCase().includes(q)
    );
    if (matched.length > 0) return { places: matched };
    return {
      places: [
        {
          placeId: `demo-custom-${Date.now()}`,
          name: query,
          address: `${query}, Heroica Puebla de Zaragoza, Pue.`,
          location: { latitude: 19.0375, longitude: -98.2145 }
        },
        ...PUEBLA_PLACES.slice(0, 3)
      ]
    };
  },
  async quoteRoute(payload: {
    origin: { latitude: number; longitude: number };
    destination: { latitude: number; longitude: number };
    originLabel: string;
    destinationLabel: string;
  }) {
    const baseMeters = haversineMeters(payload.origin, payload.destination);
    const altMeters = Math.round(baseMeters * 1.14);
    const midLat = (payload.origin.latitude + payload.destination.latitude) / 2;
    const midLng = (payload.origin.longitude + payload.destination.longitude) / 2;
    const poly1 = encodeSimplePolyline([
      [payload.origin.latitude, payload.origin.longitude],
      [midLat + 0.0025, midLng - 0.0018],
      [payload.destination.latitude, payload.destination.longitude]
    ]);
    const poly2 = encodeSimplePolyline([
      [payload.origin.latitude, payload.origin.longitude],
      [midLat - 0.003, midLng + 0.0025],
      [payload.destination.latitude, payload.destination.longitude]
    ]);
    const q1 = {
      quoteId: uid(),
      distanceMeters: baseMeters,
      distanceKm: baseMeters / 1000,
      duration: `${Math.max(180, Math.round(baseMeters / 8.5))}s`,
      encodedPolyline: poly1,
      priceMxn: priceFor(baseMeters),
      expiresAt: new Date(Date.now() + 600_000).toISOString(),
      ...payload
    };
    const q2 = {
      quoteId: uid(),
      distanceMeters: altMeters,
      distanceKm: altMeters / 1000,
      duration: `${Math.max(240, Math.round(altMeters / 8.0))}s`,
      encodedPolyline: poly2,
      priceMxn: priceFor(altMeters),
      expiresAt: new Date(Date.now() + 600_000).toISOString(),
      ...payload
    };
    demoState.quotes.set(q1.quoteId, q1);
    demoState.quotes.set(q2.quoteId, q2);
    return { routes: [q1, q2] };
  },
  async requestRide(quoteId: string, passengerCount: number) {
    const q = demoState.quotes.get(quoteId);
    const meters = q?.distanceMeters || 4200;
    const price = priceFor(meters).toFixed(2);
    const ride = {
      id: uid(),
      status: "accepted",
      origin_label: q?.originLabel || "Mi ubicación en Puebla",
      destination_label: q?.destinationLabel || "Centro Comercial Angelópolis",
      route_meters: meters,
      route_polyline: q?.encodedPolyline || "",
      quoted_price_mxn: price,
      passenger_count: passengerCount,
      created_at: new Date().toISOString(),
      accepted_at: new Date().toISOString(),
      driver_arrived_at: new Date().toISOString(),
      started_at: null,
      completed_at: null,
      driver_reference: "carlos01",
      ownedByDemoPassenger: true
    };
    demoState.rides.unshift(ride);
    demoState.messages[ride.id] = [
      {
        id: uid(),
        sender_id: "driver",
        is_mine: false,
        body: "Hola, soy tu conductor demo en Renault Scala plata. Voy llegando al punto de recogida.",
        created_at: new Date().toISOString()
      }
    ];
    return {
      id: ride.id,
      status: ride.status,
      route_meters: ride.route_meters,
      quoted_price_mxn: ride.quoted_price_mxn
    };
  },
  async myActivePassengerRide() {
    const found = demoState.rides.find(
      (r) =>
        r.ownedByDemoPassenger &&
        (["available", "accepted", "in_progress"].includes(r.status) ||
          (r.status === "completed" && !demoState.ratings[r.id]))
    );
    return { ride: found || null };
  },
  async getRide(id: string) {
    const r = demoState.rides.find((x) => x.id === id) || demoState.rides[0];
    return r;
  },
  async cancelRide(id: string) {
    const r = demoState.rides.find((x) => x.id === id);
    if (r) r.status = "cancelled";
    return { id, status: "cancelled" };
  },
  async availableRides() {
    return { rides: demoState.rides.filter((r) => r.status === "available") };
  },
  async myActiveDriverRide() {
    const active = demoState.rides.find(
      (r) =>
        ["accepted", "in_progress"].includes(r.status) ||
        (r.status === "completed" && !demoState.ratings[`driver:${r.id}`])
    );
    return { ride: active || null };
  },
  async acceptRide(id: string) {
    const r = demoState.rides.find((x) => x.id === id);
    if (r) {
      r.status = "accepted";
      r.accepted_at = new Date().toISOString();
      r.driver_reference = "carlos01";
    }
    return { success: true, ride: r };
  },
  async markDriverArrived(id: string) {
    const r = demoState.rides.find((x) => x.id === id);
    if (r) r.driver_arrived_at = new Date().toISOString();
    return r;
  },
  async startRide(id: string) {
    const r = demoState.rides.find((x) => x.id === id);
    if (r) {
      r.status = "in_progress";
      r.started_at = new Date().toISOString();
    }
    return r;
  },
  async completeRide(id: string) {
    const r = demoState.rides.find((x) => x.id === id);
    if (r) {
      r.status = "completed";
      r.completed_at = new Date().toISOString();
    }
    return r;
  },
  async updateRideLocation(_id: string, _latitude: number, _longitude: number) {
    return { success: true };
  },
  async getRideLocation(_id: string) {
    return {
      location: {
        latitude: 19.0415,
        longitude: -98.206,
        recorded_at: new Date().toISOString()
      }
    };
  },
  async getRideMessages(id: string) {
    return { messages: demoState.messages[id] || [] };
  },
  async sendRideMessage(id: string, body: string) {
    const list = demoState.messages[id] || (demoState.messages[id] = []);
    const msg = {
      id: uid(),
      sender_id: "me",
      is_mine: true,
      body,
      created_at: new Date().toISOString()
    };
    list.push(msg);
    return msg;
  },
  async sendRideSOS(id: string, location?: { latitude: number; longitude: number }) {
    demoState.incidents.unshift({
      id: uid(),
      ride_id: id,
      category: "SOS",
      description: "Alerta SOS activada en Modo Demo",
      status: "alert",
      created_at: new Date().toISOString(),
      origin_label: "Origen Demo",
      destination_label: "Destino Demo",
      latitude: location?.latitude ?? 19.0428,
      longitude: location?.longitude ?? -98.1985,
      sos_count: 1
    });
    return {
      success: true,
      message:
        "Modo Demo: alerta SOS registrada localmente. En emergencia real llama siempre al 911."
    };
  },
  async reportRideIncident(id: string, category: string, description: string) {
    const inc = {
      id: uid(),
      ride_id: id,
      category,
      description,
      status: "open",
      created_at: new Date().toISOString(),
      origin_label: "Catedral de Puebla",
      destination_label: "Angelópolis",
      latitude: null,
      longitude: null,
      sos_count: 0
    };
    demoState.incidents.unshift(inc);
    return { incident: inc, message: "Reporte demo registrado para revisión administrativa." };
  },
  async createRideShare(id: string) {
    return {
      id: uid(),
      url: `https://demo.ruta.local/public/trips/${id}`,
      expiresAt: new Date(Date.now() + 12 * 3600_000).toISOString(),
      expiresInHours: 12
    };
  },
  async revokeRideShare(_id: string, _shareId: string) {
    return { success: true };
  },
  async submitRideRating(id: string, stars: number, comment: string) {
    const key = sessionStorage.getItem("ruta_role") === "driver" ? `driver:${id}` : id;
    const rating = { id: uid(), stars, comment, created_at: new Date().toISOString() };
    demoState.ratings[key] = rating;
    return { rating, ratedUser: { average: stars, count: 1 } };
  },
  async getRideRatingStatus(id: string) {
    const key = sessionStorage.getItem("ruta_role") === "driver" ? `driver:${id}` : id;
    const own = demoState.ratings[key] || null;
    return {
      completed: true,
      ratedByMe: Boolean(own),
      myRating: own,
      rateeAverage: own ? own.stars : 5,
      rateeRatingCount: own ? 1 : 12
    };
  },
  async createDriverApplication() {
    const app = demoState.applications[0];
    return { applicationId: app.id, status: app.status };
  },
  async myDriverApplication() {
    const app = demoState.applications[0];
    return {
      id: app.id,
      status: app.status,
      rejection_reason: app.rejection_reason || null,
      documents: app.documents
    };
  },
  async uploadDocument(applicationId: string, side: "front" | "back", _file: File) {
    const app =
      demoState.applications.find((a) => a.id === applicationId) || demoState.applications[0];
    const docType = side === "front" ? "ine_front" : "ine_back";
    const existing = app.documents.find((d) => d.type === docType);
    if (existing) {
      existing.verificationStatus = "pending";
      existing.uploadedAt = new Date().toISOString();
    } else {
      app.documents.push({
        id: uid(),
        type: docType,
        verificationStatus: "pending",
        uploadedAt: new Date().toISOString()
      });
    }
    return { success: true };
  },
  async listApplications(status?: string): Promise<{ applications: Application[] }> {
    const rows = demoState.applications
      .filter((a) => !status || a.status === status)
      .map((a) => ({
        id: a.id,
        user_id: a.user_id,
        full_name: a.full_name,
        status: a.status,
        submitted_at: a.submitted_at,
        created_at: a.submitted_at || new Date().toISOString(),
        document_count: a.documents.length
      }));
    return { applications: rows };
  },
  async getApplication(id: string): Promise<ApplicationDetail> {
    return (
      demoState.applications.find((a) => a.id === id) || demoState.applications[0]
    );
  },
  async documentUrl(_id: string) {
    return {
      url: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='480' height='300'%3E%3Crect width='480' height='300' rx='18' fill='%23eaf3ff'/%3E%3Ctext x='240' y='145' text-anchor='middle' font-family='sans-serif' font-size='20' fill='%23176bc0'%3EINE Demo · Vista temporal (60s)%3C/text%3E%3C/svg%3E",
      expiresInSeconds: 60
    };
  },
  async verifyDocument(id: string, decision: "approved" | "correction_required") {
    for (const app of demoState.applications) {
      const doc = app.documents.find((d) => d.id === id);
      if (doc) {
        doc.verificationStatus = decision;
        app.status = app.documents.some((d) => d.verificationStatus === "correction_required")
          ? "correction_required"
          : "under_review";
      }
    }
    return { success: true };
  },
  async approve(id: string) {
    const app = demoState.applications.find((a) => a.id === id);
    if (app) app.status = "authorized";
    return { success: true, status: "authorized" };
  },
  async correction(id: string, reason: string) {
    const app = demoState.applications.find((a) => a.id === id);
    if (app) {
      app.status = "correction_required";
      app.rejection_reason = reason;
    }
    return { success: true };
  },
  async reject(id: string, reason: string) {
    const app = demoState.applications.find((a) => a.id === id);
    if (app) {
      app.status = "rejected";
      app.rejection_reason = reason;
    }
    return { success: true };
  },
  async adminDashboardSummary() {
    return {
      drivers: {
        authorized: demoState.applications.filter((a) => a.status === "authorized").length,
        suspended: demoState.applications.filter((a) => a.status === "suspended").length,
        pending: demoState.applications.filter((a) =>
          ["pending", "under_review", "correction_required", "documentation_incomplete"].includes(
            a.status
          )
        ).length,
        total_applications: demoState.applications.length
      },
      rides: {
        available: demoState.rides.filter((r) => r.status === "available").length,
        active: demoState.rides.filter((r) => ["accepted", "in_progress"].includes(r.status))
          .length,
        completed_today: demoState.rides.filter((r) => r.status === "completed").length + 3,
        cancelled_today: demoState.rides.filter((r) => r.status === "cancelled").length
      },
      openIncidents: demoState.incidents.filter((i) =>
        ["alert", "open", "reviewing"].includes(i.status)
      ).length,
      capacity: 30,
      generatedAt: new Date().toISOString()
    };
  },
  async adminRideMonitor() {
    const rows = demoState.rides
      .filter((r) => ["accepted", "in_progress", "cancelled"].includes(r.status))
      .map((r) => ({
        ...r,
        gps_latitude: 19.0415,
        gps_longitude: -98.206,
        gps_status: r.status === "cancelled" ? "not_applicable" : "current",
        gps_age_seconds: 4,
        elapsed_seconds: 240
      }));
    return { rides: rows, generatedAt: new Date().toISOString(), gpsFreshnessSeconds: 30 };
  },
  async adminReports(from: string, to: string, groupBy: "day" | "week" | "month") {
    return {
      period: { from, to, timezone: "America/Mexico_City", groupBy },
      totals: {
        requested: 14,
        accepted: 13,
        in_progress: 1,
        completed: 11,
        cancelled: 1,
        awaiting_driver: 1,
        gross_driver_fare_mxn: "842.50",
        avg_accept_seconds: 45,
        avg_arrival_seconds: 310,
        avg_trip_seconds: 920,
        cancellation_rate_percent: 7.14,
        cancellation_events: 1
      },
      timeline: [
        {
          period: to,
          requested: 14,
          completed: 11,
          cancelled: 1,
          gross_driver_fare_mxn: "842.50"
        }
      ],
      topDrivers: [
        {
          driver_id: "dddd1111-2222-4333-8444-eeeeeeeeee01",
          driver_name: "Carlos Mendoza · Conductor Demo",
          completed_rides: 11,
          gross_fare_mxn: "842.50"
        }
      ],
      limitations: {
        municipality:
          "Modo Demo Local: datos ilustrativos en memoria sin conexión a servidor PostgreSQL.",
        revenue: "Importe bruto de viajes completados a $15.00 MXN/km.",
        times: "Promedios operativos simulados en Modo Demo."
      },
      generatedAt: new Date().toISOString()
    };
  },
  async adminDriverRoster(status?: string) {
    return {
      drivers: demoState.applications
        .filter((a) => !status || a.status === status)
        .map((a) => ({
          id: a.id,
          user_id: a.user_id,
          full_name: a.full_name,
          status: a.status,
          active_sanctions: (demoState.sanctions[a.id] || []).filter((s) => !s.lifted_at).length
        }))
    };
  },
  async addDriverSanction(id: string, type: "warning" | "suspension", reason: string) {
    const list = demoState.sanctions[id] || (demoState.sanctions[id] = []);
    list.unshift({ id: uid(), sanction_type: type, reason, lifted_at: null });
    const app = demoState.applications.find((a) => a.id === id);
    if (app && type === "suspension") app.status = "suspended";
    return { success: true };
  },
  async listDriverSanctions(id: string) {
    return { sanctions: demoState.sanctions[id] || [] };
  },
  async liftDriverSanction(id: string, sanctionId: string, note: string) {
    const list = demoState.sanctions[id] || [];
    const found = list.find((s) => s.id === sanctionId);
    if (found) {
      found.lifted_at = new Date().toISOString();
      found.lift_note = note;
    }
    const app = demoState.applications.find((a) => a.id === id);
    if (app && app.status === "suspended") app.status = "authorized";
    return { success: true, note: "Conductor reactivado en Modo Demo." };
  },
  async adminSecurityIncidents() {
    return { incidents: demoState.incidents };
  },
  async updateSecurityIncident(id: string, status: string, adminNotes: string) {
    const inc = demoState.incidents.find((x) => x.id === id);
    if (inc) {
      inc.status = status;
      inc.admin_notes = adminNotes;
    }
    return { incident: inc };
  }
};
