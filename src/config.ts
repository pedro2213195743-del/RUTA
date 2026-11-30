import { z } from "zod";

const Env = z.object({
  PORT: z.coerce.number().default(3000),
  DATABASE_URL: z.string().min(1),
  S3_REGION: z.string().min(1),
  S3_BUCKET: z.string().min(1),
  S3_ENDPOINT: z.string().optional(),
  AWS_ACCESS_KEY_ID: z.string().optional(),
  AWS_SECRET_ACCESS_KEY: z.string().optional(),
  MAX_DOCUMENT_BYTES: z.coerce.number().default(10 * 1024 * 1024),
  AUTH_JWT_SECRET: z.string().min(43),
  AUTH_JWT_ISSUER: z.string().min(1),
  AUTH_JWT_AUDIENCE: z.string().min(1),
  TWILIO_ACCOUNT_SID: z.string().startsWith("AC"),
  TWILIO_AUTH_TOKEN: z.string().min(1),
  TWILIO_VERIFY_SERVICE_SID: z.string().startsWith("VA"),
  CORS_ORIGINS: z.string().default("http://localhost:5173"),
  APP_PUBLIC_URL: z.string().url().default("http://localhost:3000"),
  GOOGLE_MAPS_API_KEY: z.string().optional(),
  FIREBASE_SERVICE_ACCOUNT_JSON: z.string().optional(),
  PRIVACY_NOTICE_VERSION: z.string().default("2026-11-17")
});
export const env = Env.parse(process.env);
