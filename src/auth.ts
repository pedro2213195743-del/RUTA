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
    const identity = await pool.query(
      "SELECT role,is_active FROM auth_phone_identities WHERE user_id=$1 LIMIT 1",
      [userId]
    );
    if (!identity.rowCount || identity.rows[0].is_active !== true || identity.rows[0].role !== tokenRole) {
      return res.status(401).json({ error: "La sesión ya no está activa. Inicia sesión nuevamente." });
    }
    req.auth = { userId, role: identity.rows[0].role };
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
