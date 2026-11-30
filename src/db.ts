import pg from "pg";
import { env } from "./config.js";
export const pool = new pg.Pool({ connectionString: env.DATABASE_URL, max: 10, ssl: process.env.NODE_ENV === "production" ? { rejectUnauthorized: true } : undefined });
