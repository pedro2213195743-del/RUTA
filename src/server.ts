import { env } from "./config.js";
import { pool } from "./db.js";
import { APP_VERSION } from "./domain.js";
import { createApp } from "./app.js";
import { logger } from "./logger.js";

const app = createApp();
const HOUSEKEEPING_INTERVAL_MS = 6 * 60 * 60 * 1000;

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

const server = app.listen(env.PORT, () => {
  logger.info("server_started", {
    port: env.PORT,
    nodeEnv: env.NODE_ENV,
    version: APP_VERSION
  });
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
