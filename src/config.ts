import { z } from "zod";

const Env = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().default(3000),
    DATABASE_URL: z.string().min(1),
    S3_REGION: z.string().min(1),
    S3_BUCKET: z.string().min(1),
    S3_ENDPOINT: z.string().optional(),
    S3_SSE_AES256: z.enum(["true", "false"]).optional(),
    AWS_ACCESS_KEY_ID: z.string().optional(),
    AWS_SECRET_ACCESS_KEY: z.string().optional(),
    MAX_DOCUMENT_BYTES: z.coerce.number().default(10 * 1024 * 1024),
    AUTH_JWT_SECRET: z.string().min(43),
    AUTH_JWT_ISSUER: z.string().min(1),
    AUTH_JWT_AUDIENCE: z.string().min(1),
    TWILIO_ACCOUNT_SID: z.string().startsWith("AC"),
    TWILIO_AUTH_TOKEN: z.string().min(1),
    TWILIO_VERIFY_SERVICE_SID: z.string().startsWith("VA"),
    TWILIO_VERIFY_BASE_URL: z.string().url().default("https://verify.twilio.com"),
    CORS_ORIGINS: z.string().default("http://localhost:5173"),
    APP_PUBLIC_URL: z.string().url().default("http://localhost:3000"),
    GOOGLE_MAPS_API_KEY: z.string().optional(),
    GOOGLE_MAPS_DAILY_CAP: z.coerce.number().int().min(50).max(500000).default(5000),
    GOOGLE_PLACES_BASE_URL: z.string().url().default("https://places.googleapis.com"),
    GOOGLE_ROUTES_BASE_URL: z.string().url().default("https://routes.googleapis.com"),
    GOOGLE_GEOCODE_BASE_URL: z.string().url().default("https://maps.googleapis.com"),
    FIREBASE_SERVICE_ACCOUNT_JSON: z.string().optional(),
    PRIVACY_NOTICE_VERSION: z.string().default("2026-11-17")
  })
  .superRefine((cfg, ctx) => {
    if (cfg.NODE_ENV === "production") {
      if (!cfg.APP_PUBLIC_URL.startsWith("https://")) {
        ctx.addIssue({
          code: "custom",
          path: ["APP_PUBLIC_URL"],
          message: "En producción APP_PUBLIC_URL debe utilizar HTTPS estricto (https://...)"
        });
      }
      const origins = cfg.CORS_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean);
      if (origins.length === 0 || origins.some((o) => !o.startsWith("https://"))) {
        ctx.addIssue({
          code: "custom",
          path: ["CORS_ORIGINS"],
          message: "En producción todos los orígenes de CORS_ORIGINS deben utilizar HTTPS"
        });
      }
      if (
        cfg.GOOGLE_PLACES_BASE_URL !== "https://places.googleapis.com" ||
        cfg.GOOGLE_ROUTES_BASE_URL !== "https://routes.googleapis.com" ||
        cfg.GOOGLE_GEOCODE_BASE_URL !== "https://maps.googleapis.com"
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["GOOGLE_PLACES_BASE_URL"],
          message: "En producción los endpoints de Google Maps deben apuntar exclusivamente a googleapis.com"
        });
      }
      if (cfg.TWILIO_VERIFY_BASE_URL !== "https://verify.twilio.com") {
        ctx.addIssue({
          code: "custom",
          path: ["TWILIO_VERIFY_BASE_URL"],
          message: "En producción TWILIO_VERIFY_BASE_URL debe apuntar exclusivamente a https://verify.twilio.com"
        });
      }
    }
  });

export const env = Env.parse(process.env);
