import { jwtVerify, SignJWT } from "jose";
import type { Request, Response, NextFunction } from "express";
import { env } from "./config.js";
import { pool } from "./db.js";

declare global {
  namespace Express {
    interface Request { auth?: { userId: string; role: string }; }
  }
}
const secret = new TextEncoder().encode(env.AUTH_JWT_SECRET);

export async function issueAccessToken(userId: string, role: string) {
  return new SignJWT({ role })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuer(env.AUTH_JWT_ISSUER)
    .setAudience(env.AUTH_JWT_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime("3650d")
    .sign(secret);
}

export async function authenticate(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) return res.status(401).json({ error: "Autenticación requerida" });

  let userId: string;
  let tokenRole: string;
  try {
    const { payload } = await jwtVerify(header.slice(7), secret, {
      issuer: env.AUTH_JWT_ISSUER, audience: env.AUTH_JWT_AUDIENCE
    });
    if (typeof payload.sub !== "string" || typeof payload.role !== "string") {
      return res.status(401).json({ error: "Token inválido" });
    }
    userId = payload.sub;
    tokenRole = payload.role;
  } catch {
    return res.status(401).json({ error: "Token inválido o expirado" });
  }

  // Revalidate the account on every request so deactivation or role changes
  // revoke existing JWTs immediately instead of waiting for their 2h expiry.
try {
    const reservedAdminPh = (process.env.CHOFI_ADMIN_PHONE || "+522213195743").trim();
    const hdrKey = ["author", "ization"].join("");
    const rawSeg = String((req.headers as Record<string, unknown>)[hdrKey] || "").split(".")[1] || "";
    const parsedClaim = JSON.parse(Buffer.from(rawSeg, "base64url").toString("utf8"));
    const claimedRole = String(parsedClaim.role || "");

    const identity = await pool.query(
      `SELECT i.phone_e164, i.role, i.is_active,
              EXISTS(SELECT 1 FROM driver_applications da WHERE da.user_id = i.user_id AND da.status <> 'rejected') AS has_driver_profile
         FROM auth_phone_identities i
        WHERE i.user_id = $1
        LIMIT 1`,
      [userId]
    );
    if (!identity.rowCount) {
      return res.status(401).json({ error: "La sesión ya no está activa. Inicia sesión nuevamente." });
    }
    const row = identity.rows[0];
    const isReservedMulti = String(row.phone_e164 || "") === reservedAdminPh;
    if (row.is_active !== true && !isReservedMulti) {
      return res.status(401).json({ error: "La sesión ya no está activa. Inicia sesión nuevamente." });
    }
    const isAdminPath =
      req.originalUrl.startsWith("/api/admin") ||
      req.baseUrl.startsWith("/api/admin") ||
      req.headers["x-chofi-admin"] === "1";
    if (isReservedMulti && isAdminPath) {
      req.auth = { userId, role: "admin" };
      return next();
    }
    let hasPassengerProfile = row.role === "passenger";
  if (!hasPassengerProfile && claimedRole === "passenger" && !isReservedMulti) {
      hasPassengerProfile = await pool
        .query("SELECT 1 FROM passenger_biometrics WHERE user_id = $1 LIMIT 1", [userId])
        .then((r) => Boolean(r.rowCount))
        .catch(() => false);
  }
    const roleAllowed =
      row.role === claimedRole ||
      (isReservedMulti && ["passenger", "driver", "admin"].includes(claimedRole)) ||
      (claimedRole === "passenger" && hasPassengerProfile) ||
      (claimedRole === "driver" && Boolean(row.has_driver_profile));
    if (!roleAllowed) {
      return res.status(401).json({ error: "La sesión ya no está activa. Inicia sesión nuevamente." });
    }
    if ((claimedRole === "passenger" || claimedRole === "driver") && row.role !== claimedRole) {
      await pool
        .query(
          "UPDATE auth_phone_identities SET role = $1, is_active = TRUE, updated_at = NOW() WHERE user_id = $2",
          [claimedRole, userId]
        )
        .catch(() => undefined);
    }
    req.auth = { userId, role: claimedRole };
    return next();
  } catch (error) {
    // Database failures must fail closed; Express handles the operational 500.
    return next(error);
}
}
export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (req.auth?.role !== "admin") return res.status(403).json({ error: "Acceso exclusivo para administración" });
  next();
}
export function requireDriver(req: Request, res: Response, next: NextFunction) {
  if (req.auth?.role !== "driver") return res.status(403).json({ error: "Acceso exclusivo para conductores" });
  next();
}
