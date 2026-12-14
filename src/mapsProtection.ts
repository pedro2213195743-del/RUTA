// Escudo servidor anti-abuso financiero para Google Maps Platform (Places New, Geocoding y Routes v2):
// 1. Límite de ráfaga por usuario autenticado (ventana móvil de 60 s).
// 2. Cortacircuitos diario de presupuesto (GOOGLE_MAPS_DAILY_CAP en zona America/Mexico_City).
// 3. Caché LRU/TTL corto en memoria para Places y Geocoding (ahorra llamadas repetidas en San Bernabé Temoxtitla).

export class MapsQuotaError extends Error {
  readonly statusCode: number;
  readonly reason: "user_rate_limit" | "daily_budget_cap";

  constructor(statusCode: number, reason: "user_rate_limit" | "daily_budget_cap", message: string) {
    super(message);
    this.name = "MapsQuotaError";
    this.statusCode = statusCode;
    this.reason = reason;
  }
}

interface CacheEntry<T = unknown> {
  value: T;
  expiresAt: number;
}

const MAX_CACHE_ENTRIES = 600;
const responseCache = new Map<string, CacheEntry>();
const userWindows = new Map<string, number[]>();

let currentMxDay = "";
let externalCallsToday = 0;
let cacheHitsToday = 0;
let rateLimitedCount = 0;
let budgetBlockedCount = 0;

function todayInMexicoCity(): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Mexico_City",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === "year")?.value || "2026";
  const m = parts.find((p) => p.type === "month")?.value || "01";
  const d = parts.find((p) => p.type === "day")?.value || "01";
  return `${y}-${m}-${d}`;
}

function rotateDayIfNeeded() {
  const today = todayInMexicoCity();
  if (today !== currentMxDay) {
    currentMxDay = today;
    externalCallsToday = 0;
    cacheHitsToday = 0;
  }
}

export function getCachedMapsResponse<T>(cacheKey: string): T | null {
  rotateDayIfNeeded();
  const hit = responseCache.get(cacheKey);
  if (!hit) return null;
  if (Date.now() >= hit.expiresAt) {
    responseCache.delete(cacheKey);
    return null;
  }
  cacheHitsToday += 1;
  return hit.value as T;
}

export function setCachedMapsResponse<T>(cacheKey: string, value: T, ttlMs: number) {
  if (ttlMs <= 0) return;
  if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey) responseCache.delete(oldestKey);
  }
  responseCache.set(cacheKey, {
    value,
    expiresAt: Date.now() + ttlMs
  });
}

export function acquireMapsExternalCallBudget(options: {
  userId: string;
  bucket: "places" | "routes";
  perMinuteLimit?: number;
  dailyCap: number;
}) {
  rotateDayIfNeeded();
  const now = Date.now();
  const windowKey = `${options.bucket}:${options.userId}`;
  const maxPerMin =
    options.perMinuteLimit ?? (options.bucket === "routes" ? 20 : 45);

  const recent = (userWindows.get(windowKey) || []).filter((ts) => now - ts < 60_000);
  if (recent.length >= maxPerMin) {
    rateLimitedCount += 1;
    userWindows.set(windowKey, recent);
    throw new MapsQuotaError(
      429,
      "user_rate_limit",
      "Demasiadas consultas seguidas de mapa o ruta. Espera unos segundos antes de intentar de nuevo."
    );
  }

  if (options.dailyCap > 0 && externalCallsToday >= options.dailyCap) {
    budgetBlockedCount += 1;
    throw new MapsQuotaError(
      503,
      "daily_budget_cap",
      "Se alcanzó el límite diario preventivo de consultas a Google Maps configurado en el servidor."
    );
  }

  recent.push(now);
  userWindows.set(windowKey, recent);
  externalCallsToday += 1;
}

export function getMapsProtectionStats(dailyCap: number) {
  rotateDayIfNeeded();
  return {
    dayMexicoCity: currentMxDay,
    externalCallsToday,
    dailyCap,
    remainingToday: Math.max(0, dailyCap - externalCallsToday),
    cacheHitsToday,
    cachedEntries: responseCache.size,
    rateLimitedCount,
    budgetBlockedCount
  };
}

export function resetMapsProtectionForTesting() {
  responseCache.clear();
  userWindows.clear();
  currentMxDay = "";
  externalCallsToday = 0;
  cacheHitsToday = 0;
  rateLimitedCount = 0;
  budgetBlockedCount = 0;
}
