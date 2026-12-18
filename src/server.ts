import { installOpenMapsFallback } from "./openMaps.js";
import { env } from "./config.js";
import { pool } from "./db.js";
import { APP_VERSION, normalizeMexicanPhone } from "./domain.js";
import { createApp } from "./app.js";
import { logger } from "./logger.js";
import { ensureNationalCommercialSchema } from "./nationalChofi.js";

installOpenMapsFallback();
const app = createApp();
const HOUSEKEEPING_INTERVAL_MS = 6 * 60 * 60 * 1000;

async function ensureConfiguredAdmin() {
  const rawPhone = (process.env.CHOFI_ADMIN_PHONE || "").trim();
  if (!rawPhone) return;
  const normalized = normalizeMexicanPhone(rawPhone);
  if (!normalized) {
    logger.warn("chofi_admin_phone_invalid_format");
    return;
  }
  const adminName = (process.env.CHOFI_ADMIN_NAME || "Administrador Chofí").trim().slice(0, 120);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const existing = await client.query(
      "SELECT user_id FROM auth_phone_identities WHERE phone_e164 = $1 FOR UPDATE",
      [normalized]
    );
    if (existing.rowCount && existing.rows[0]?.user_id) {
      await client.query(
        "UPDATE auth_phone_identities SET is_active = TRUE, phone_verified_at = COALESCE(phone_verified_at, NOW()), updated_at = NOW() WHERE phone_e164 = $1",
        [normalized]
      );
      await client.query(
        "UPDATE users SET full_name = COALESCE(NULLIF(full_name, ''), $2), updated_at = NOW() WHERE id = $1",
        [existing.rows[0].user_id, adminName]
      );
    } else {
      const createdUser = await client.query(
        "INSERT INTO users(full_name) VALUES($1) RETURNING id",
        [adminName]
      );
      await client.query(
        "INSERT INTO auth_phone_identities(user_id, phone_e164, role, is_active, phone_verified_at) VALUES($1, $2, 'admin', TRUE, NOW())",
        [createdUser.rows[0].id, normalized]
      );
    }
    await client.query("COMMIT");
    logger.info("chofi_admin_ready", { role: "admin" });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    logger.error("chofi_admin_setup_failed", { err });
  } finally {
    client.release();
  }
}

async function runScheduledHousekeeping() {
  try {
    const res = await pool.query("SELECT ruta_purge_expired_operational_data() AS summary");
    logger.info("scheduled_housekeeping_completed", {
      summary: res.rows[0]?.summary || {}
    });
  } catch (err) {
    logger.error("scheduled_housekeeping_failed", { err });
  }
}

const server = app.listen(Number(env.PORT), "0.0.0.0", () => {
  logger.info("server_started", {
    port: env.PORT,
    nodeEnv: env.NODE_ENV,
    version: APP_VERSION
  });
  void ensureNationalCommercialSchema();
  void ensureConfiguredAdmin();
  setInterval(() => void runScheduledHousekeeping(), HOUSEKEEPING_INTERVAL_MS).unref();
});

function shutdown(signal: string) {
  logger.info("server_shutdown_initiated", { signal });
  server.close(async () => {
    await pool.end().catch(() => undefined);
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("unhandledRejection", (reason) => {
  logger.error("unhandled_promise_rejection", {
    err: reason instanceof Error ? reason : new Error(String(reason))
  });
});
process.on("uncaughtException", (err) => {
  logger.error("uncaught_exception", { err });
  shutdown("uncaughtException");
});
