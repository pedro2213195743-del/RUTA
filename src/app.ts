import { randomUUID } from "node:crypto";
import express from "express";
import helmet from "helmet";
import cors from "cors";
import { env } from "./config.js";
import { pool } from "./db.js";
import { APP_VERSION } from "./domain.js";
import { authenticate, requireAdmin, requireDriver } from "./auth.js";
import { asyncHandler } from "./http.js";
import { logger, recordDatabaseFailure, recordHttpOutcome } from "./logger.js";
import { adminDrivers, driverDocuments } from "./routes/adminDrivers.js";
import { authOtp } from "./routes/authOtp.js";
import { publicSignup } from "./routes/publicSignup.js";
import { mobility } from "./routes/mobility.js";
import { push } from "./routes/push.js";
import { publicShare } from "./routes/publicShare.js";
import { installNationalChofiMiddleware } from "./nationalChofi.js";

class CorsOriginError extends Error {
  readonly statusCode = 403;
  constructor() {
    super("Origen no permitido");
    this.name = "CorsOriginError";
  }
}

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
    }
  }
}

export function createApp() {
  const app = express();
  app.set("trust proxy", 1);
  app.use(helmet());

  app.use((req, res, next) => {
    const incoming = req.headers["x-request-id"];
    const reqId =
      typeof incoming === "string" && /^[A-Za-z0-9._-]{8,64}$/.test(incoming)
        ? incoming
        : randomUUID();
    req.requestId = reqId;
    res.setHeader("X-Request-Id", reqId);
    res.on("finish", () => {
      recordHttpOutcome(res.statusCode);
    });
    next();
  });

  const allowedOrigins = env.CORS_ORIGINS.split(",")
    .map((v) => v.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
        if (env.NODE_ENV !== "test" && (origin === "null" || origin.endsWith(".github.io") || origin.endsWith(".androidplatform.net"))) return callback(null, true); return callback(new CorsOriginError());
      },
      credentials: false
    })
  );

  app.use(express.json({ limit: "100kb" }));

  const healthPayload = () => ({
    status: "ok",
    service: "ruta-api",
    version: APP_VERSION,
    timestamp: new Date().toISOString()
  });

  app.get("/health", (_req, res) => res.json(healthPayload()));
  app.get("/api/health", (_req, res) => res.json(healthPayload()));
  app.get(
    "/api/health/ready",
    asyncHandler(async (req, res) => {
      try {
        await pool.query("SELECT 1");
        res.setHeader("Cache-Control", "no-store");
        return res.json({ ...healthPayload(), database: "connected" });
      } catch (err) {
        recordDatabaseFailure();
        logger.error("health_readiness_db_unavailable", {
          err,
          requestId: req.requestId,
          path: req.path,
          statusCode: 503
        });
        res.setHeader("Cache-Control", "no-store");
        return res.status(503).json({ status: "degraded", error: "Base de datos no disponible" });
      }
    })
  );

  installNationalChofiMiddleware(app);
  app.use("/api", publicShare);
  app.use("/api/auth", authOtp);
  app.use("/api/signup", publicSignup);
  app.use("/api/push", authenticate, push);
  app.use("/api", authenticate, mobility);
  app.use("/api/admin/drivers", authenticate, requireAdmin, adminDrivers);
  app.use("/api/driver", authenticate, requireDriver, driverDocuments);

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Ruta de API no encontrada" });
  });

  app.use((err: any, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (err instanceof CorsOriginError || err?.name === "CorsOriginError") {
      return res.status(403).json({ error: "Origen no permitido por la política CORS" });
    }
    if (err?.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({ error: "La imagen supera el límite de 10 MB" });
    }
    if (err?.code === "LIMIT_FILE_COUNT" || err?.code === "LIMIT_UNEXPECTED_FILE") {
      return res.status(400).json({ error: "Adjunta únicamente un archivo válido en el campo file" });
    }
    if (err?.type === "entity.parse.failed" || err instanceof SyntaxError) {
      return res.status(400).json({ error: "El cuerpo JSON de la solicitud no es válido" });
    }
    if (err?.code === "22P02") {
      return res.status(400).json({ error: "Formato de identificador inválido" });
    }
    logger.error("unhandled_operational_error", {
      err,
      requestId: req.requestId,
      method: req.method,
      path: req.originalUrl,
      statusCode: 500
    });
    return res.status(500).json({ error: "Error interno", requestId: req.requestId });
  });

  return app;
}
