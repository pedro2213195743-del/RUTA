import { env } from "./config.js";
import { pool } from "./db.js";
import { createApp } from "./app.js";

const app = createApp();
const server = app.listen(env.PORT, () => {
  console.log(`RUTA API v26.0 listening on port ${env.PORT}`);
});

function shutdown(signal: string) {
  console.log(`RUTA API received ${signal}; closing server gracefully...`);
  server.close(async () => {
    await pool.end().catch(() => undefined);
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
