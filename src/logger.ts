import { APP_VERSION } from "./domain.js";

export type LogLevel = "info" | "warn" | "error";

type ErrorSample = {
  timestamp: string;
  event: string;
  requestId?: string;
  path?: string;
  statusCode?: number;
  message: string;
};

const startedAtMs = Date.now();
let totalRequests = 0;
let http5xxCount = 0;
let dbErrorCount = 0;
const recentErrors: ErrorSample[] = [];

const SENSITIVE_PATTERNS: ReadonlyArray<[RegExp, string]> = [
  [/Bearer\s+[A-Za-z0-9._~+/-]+=*/gi, "Bearer [REDACTED]"],
  [/\+52(\d{6})(\d{4})\b/g, "+52******$2"],
  [/(password|secret|token)(["'\s:=]+)([^\s"',}]+)/gi, "$1$2[REDACTED]"]
];

export function redactSensitiveText(input: unknown): string {
  let out = String(input ?? "");
  for (const [rx, replacement] of SENSITIVE_PATTERNS) {
    out = out.replace(rx, replacement);
  }
  return out;
}

function sanitizeMeta(meta: Record<string, unknown>): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (/secret|password|token|authorization/i.test(k)) {
      clean[k] = "[REDACTED]";
    } else if (v instanceof Error) {
      clean[k] = {
        name: v.name,
        message: redactSensitiveText(v.message),
        code: (v as any).code
      };
    } else if (typeof v === "string") {
      clean[k] = redactSensitiveText(v);
    } else {
      clean[k] = v;
    }
  }
  return clean;
}

function emit(level: LogLevel, event: string, meta: Record<string, unknown> = {}) {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    service: "ruta-api",
    version: APP_VERSION,
    event,
    ...sanitizeMeta(meta)
  };
  const serialized = JSON.stringify(entry);
  if (level === "error") {
    console.error(serialized);
  } else if (level === "warn") {
    console.warn(serialized);
  } else {
    console.log(serialized);
  }
}

export const logger = {
  info: (event: string, meta?: Record<string, unknown>) => emit("info", event, meta),
  warn: (event: string, meta?: Record<string, unknown>) => emit("warn", event, meta),
  error: (event: string, meta: Record<string, unknown> = {}) => {
    const errObj = meta.err instanceof Error ? meta.err : null;
    const errCode = (errObj as any)?.code ?? meta.code;
    if (typeof errCode === "string" && /^(08|53|57|XX|28|3D)/.test(errCode)) {
      dbErrorCount += 1;
    }
    const message = errObj
      ? redactSensitiveText(errObj.message)
      : redactSensitiveText(meta.message ?? event);
    recentErrors.unshift({
      timestamp: new Date().toISOString(),
      event,
      requestId: typeof meta.requestId === "string" ? meta.requestId : undefined,
      path: typeof meta.path === "string" ? meta.path : undefined,
      statusCode: typeof meta.statusCode === "number" ? meta.statusCode : undefined,
      message: message.slice(0, 240)
    });
    if (recentErrors.length > 25) {
      recentErrors.length = 25;
    }
    emit("error", event, meta);
  }
};

export function recordHttpOutcome(statusCode: number) {
  totalRequests += 1;
  if (statusCode >= 500) {
    http5xxCount += 1;
  }
}

export function recordDatabaseFailure() {
  dbErrorCount += 1;
}

export function getOperationalMetrics() {
  const mem = process.memoryUsage();
  return {
    startedAt: new Date(startedAtMs).toISOString(),
    uptimeSeconds: Math.floor((Date.now() - startedAtMs) / 1000),
    totalRequests,
    http5xxCount,
    dbErrorCount,
    memoryRssMb: Math.round((mem.rss / (1024 * 1024)) * 100) / 100,
    recentErrors: [...recentErrors]
  };
}
