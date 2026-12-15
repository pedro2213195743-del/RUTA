import pg from "pg";
import { env } from "./config.js";

function resolvePoolSsl() {
  if (process.env.NODE_ENV !== "production") {
    return undefined;
  }

  let hostname = "";
  try {
    hostname = new URL(env.DATABASE_URL).hostname;
  } catch {
    return undefined;
  }

  const isInternalOrLocal =
    !hostname ||
    !hostname.includes(".") ||
    hostname.endsWith(".railway.internal") ||
    hostname === "localhost" ||
    hostname === "127.0.0.1";

  return isInternalOrLocal ? undefined : { rejectUnauthorized: false };
}

export const pool = new pg.Pool({
  connectionString: env.DATABASE_URL,
  max: 10,
  ssl: resolvePoolSsl(),
});
