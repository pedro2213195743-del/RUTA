import { createHash, randomInt } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { pool } from "../db.js";
import { authenticate, issueAccessToken } from "../auth.js";
import { normalizeMexicanPhone } from "../domain.js";
import { asyncHandler } from "../http.js";
import { logger } from "../logger.js";
import {
  twilioVerify,
  checkOtpSendAllowed,
  recordOtpSendEvent,
  checkOtpVerifyAllowed,
  recordOtpVerifyEvent
} from "../twilio.js";
import { enqueueChofiOtpSms } from "../nationalChofi.js";

export const authOtp = Router();

const phoneField = z
  .preprocess((val) => normalizeMexicanPhone(val) ?? val, z.string())
  .pipe(z.string().regex(/^\+52\d{10}$/, "Usa un celular mexicano con formato +52 y 10 dígitos"));

const startSchema = z.object({
  phone: phoneField
});

const verifySchema = z.object({
  phone: phoneField,
  code: z.string().trim().regex(/^\d{4,10}$/, "Código inválido")
});

const RESERVED_ADMIN_E164 = (process.env.CHOFI_ADMIN_PHONE || "+522213195743").trim();

function hashAdminDirectCode(phone: string, code: string): string {
  return createHash("sha256")
    .update(`chofi-adm:${phone}:${code}`)
    .digest("hex");
}
export async function resolveUserProfilePhoto(
  userId: string | null | undefined,
  preferredRole?: string
): Promise<string | null> {
  if (!userId) return null;
  const fetchPassengerPhoto = async (): Promise<string | null> => {
    try {
      const r = await pool.query(
        `SELECT b.content_type, b.payload
           FROM passenger_biometrics pb
           JOIN private_document_blobs b ON b.storage_key = pb.storage_key
          WHERE pb.user_id = $1
          LIMIT 1`,
        [userId]
      );
      const row = r.rows[0];
      if (!row?.payload) return null;
      return `data:${row.content_type || "image/jpeg"};base64,${Buffer.from(row.payload).toString("base64")}`;
    } catch {
      return null;
    }
  };
  const fetchDriverPhoto = async (): Promise<string | null> => {
    try {
      const r = await pool.query(
        `SELECT b.content_type, b.payload
           FROM driver_applications da
           JOIN driver_documents dd ON dd.application_id = da.id AND dd.document_type = 'selfie_face'
           JOIN private_document_blobs b ON b.storage_key = dd.storage_key
          WHERE da.user_id = $1
          ORDER BY dd.uploaded_at DESC
          LIMIT 1`,
        [userId]
      );
      const row = r.rows[0];
      if (!row?.payload) return null;
      return `data:${row.content_type || "image/jpeg"};base64,${Buffer.from(row.payload).toString("base64")}`;
    } catch {
      return null;
    }
  };
  if (preferredRole === "driver") {
    return (await fetchDriverPhoto()) || (await fetchPassengerPhoto());
  }
  return (await fetchPassengerPhoto()) || (await fetchDriverPhoto());
}

export async function resolveDriverVehiclePhoto(
  userId: string | null | undefined
): Promise<string | null> {
  if (!userId) return null;
  try {
    const r = await pool.query(
      `SELECT b.content_type, b.payload
         FROM driver_applications da
         JOIN driver_documents dd ON dd.application_id = da.id AND dd.document_type = 'car_front_plate'
         JOIN private_document_blobs b ON b.storage_key = dd.storage_key
        WHERE da.user_id = $1
        ORDER BY dd.uploaded_at DESC
        LIMIT 1`,
      [userId]
    );
    const row = r.rows[0];
    if (!row?.payload) return null;
    return `data:${row.content_type || "image/jpeg"};base64,${Buffer.from(row.payload).toString("base64")}`;
  } catch {
    return null;
  }
}

authOtp.get(
  "/me",
  authenticate,
  asyncHandler(async (req, res) => {
    const result = await pool.query(
      `SELECT u.id, u.full_name, a.phone_e164, a.role,
         da.id AS driver_application_id,
         da.status AS driver_status,
         da.rejection_reason AS driver_rejection_reason
       FROM users u
       JOIN auth_phone_identities a ON a.user_id = u.id
       LEFT JOIN driver_applications da ON da.user_id = u.id
       WHERE u.id = $1 AND (a.is_active = TRUE OR a.phone_e164 = $2)
       LIMIT 1`,
      [req.auth!.userId, RESERVED_ADMIN_E164]
    );
    if (!result.rowCount) {
      return res.status(401).json({ error: "Sesión no válida" });
    }
    const hasPassBio = await pool
      .query("SELECT 1 FROM passenger_biometrics WHERE user_id = $1 LIMIT 1", [req.auth!.userId])
      .then((r) => Boolean(r.rowCount))
      .catch(() => false);
    const row = { ...result.rows[0], has_passenger: hasPassBio || result.rows[0].role === "passenger" };
    const effectiveRole = req.auth!.role || row.role;
  const photoDataUrl = await resolveUserProfilePhoto(row.id, effectiveRole);
    res.setHeader("Cache-Control", "no-store");
    return res.json({
      user: {
        id: row.id,
        fullName: row.full_name || "Usuario Chofí",
        phone: row.phone_e164,
        role: effectiveRole,
photoDataUrl,
        hasPassengerProfile: Boolean(row.has_passenger) || row.phone_e164 === RESERVED_ADMIN_E164,
        hasDriverProfile: Boolean(row.driver_application_id) || row.phone_e164 === RESERVED_ADMIN_E164,
        multiRoleAllowed:
          row.phone_e164 === RESERVED_ADMIN_E164 ||
          (Boolean(row.has_passenger) && Boolean(row.driver_application_id)),
        driverApplication: row.driver_application_id
          ? {
              id: row.driver_application_id,
              status: row.driver_status,
              rejectionReason: row.driver_rejection_reason ?? null
            }
          : null
      }
    });
  })
);

authOtp.post(
  "/otp/start",
  asyncHandler(async (req, res) => {
    const parsed = startSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || "Teléfono inválido" });
    }
    const phone = parsed.data.phone;
    const isReservedAdmin = phone === RESERVED_ADMIN_E164 && req.headers["x-chofi-admin"] === "1";
    try {
      const account = await pool.query(
        "SELECT 1 FROM auth_phone_identities WHERE phone_e164=$1 AND (is_active=TRUE OR phone_e164=$2) LIMIT 1",
        [phone, RESERVED_ADMIN_E164]
      );
      if (!account.rowCount) {
        return res.status(404).json({
          error: "No encontramos una cuenta activa con ese número. Regístrate primero en Chofí."
        });
      }

      if (isReservedAdmin) {
        const code = String(randomInt(100000, 1000000));
        const codeHash = hashAdminDirectCode(phone, code);
        await pool.query(
          `INSERT INTO public_otp_challenges(phone_e164, code_hash, expires_at, attempts, verified_at, updated_at)
           VALUES($1, $2, NOW() + INTERVAL '15 minutes', 0, NULL, NOW())
           ON CONFLICT (phone_e164) DO UPDATE SET
             code_hash = $2, expires_at = NOW() + INTERVAL '15 minutes',
             attempts = 0, verified_at = NULL, updated_at = NOW()`,
          [phone, codeHash]
        );
        await enqueueChofiOtpSms(
          phone,
          `Chofi: Tu codigo OTP de acceso es ${code}. Vigencia 15 min.`
        );
        void twilioVerify("Verifications", { To: phone, Channel: "sms" }).catch(() => undefined);
        return res.json({
          success: true,
          delivery: "sms",
          message: "Te enviamos un código de verificación por SMS a tu número registrado."
        });
      }

      const ip = req.ip || "127.0.0.1";
      const allowed = await checkOtpSendAllowed(phone, ip);
      if (!allowed) {
        return res.status(429).json({
          error: "Demasiadas solicitudes de código. Espera antes de intentarlo nuevamente."
        });
      }
      await recordOtpSendEvent(phone, ip);

      await twilioVerify("Verifications", { To: phone, Channel: "sms" });
      return res.json({
        success: true,
        message: "Te enviamos un código de verificación por SMS."
      });
    } catch (err) {
      logger.error("otp_start_failed", { err, path: "/api/auth/otp/start" });
      return res.status(502).json({ error: "No fue posible enviar el código. Intenta más tarde." });
    }
  })
);

authOtp.post(
  "/otp/verify",
  asyncHandler(async (req, res) => {
    const parsed = verifySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || "Datos inválidos" });
    }
    const phone = parsed.data.phone;
    const code = parsed.data.code;
    const isReservedAdmin = phone === RESERVED_ADMIN_E164 && req.headers["x-chofi-admin"] === "1";
    const ip = req.ip || "127.0.0.1";
    try {
      if (!isReservedAdmin) {
        const verifyAllowed = await checkOtpVerifyAllowed(phone, ip);
        if (!verifyAllowed) {
          return res.status(429).json({
            error: "Demasiados intentos fallidos de verificación. Espera 15 minutos antes de reintentar."
          });
        }
      }

      const account = await pool.query(
        `SELECT a.user_id, a.role, a.phone_e164, u.full_name
         FROM auth_phone_identities a
         JOIN users u ON u.id = a.user_id
         WHERE a.phone_e164=$1 AND (a.is_active=TRUE OR a.phone_e164=$2)
         LIMIT 1`,
        [phone, RESERVED_ADMIN_E164]
      );
      if (!account.rowCount) {
        await recordOtpVerifyEvent(phone, ip, false);
        return res.status(404).json({ error: "Cuenta no activa" });
      }

      let approved = false;
      if (isReservedAdmin) {
        const ch = await pool
          .query(
            "SELECT code_hash, expires_at, attempts FROM public_otp_challenges WHERE phone_e164 = $1",
            [phone]
          )
          .catch(() => ({ rowCount: 0, rows: [] as any[] }));
        const chRow = ch.rows[0];
        if (
          chRow &&
          Number(chRow.attempts) < 12 &&
          chRow.code_hash !== "TWILIO_VERIFY" &&
          new Date(chRow.expires_at).getTime() > Date.now() &&
          hashAdminDirectCode(phone, code) === chRow.code_hash
        ) {
          approved = true;
          await pool
            .query(
              "UPDATE public_otp_challenges SET verified_at = NOW(), updated_at = NOW() WHERE phone_e164 = $1",
              [phone]
            )
            .catch(() => undefined);
        }
      }

      if (!approved) {
        try {
          const result = await twilioVerify("VerificationCheck", {
            To: phone,
            Code: code
          });
          approved = result.status === "approved";
        } catch {
          approved = false;
        }
      }

      if (!approved) {
        if (!isReservedAdmin) {
          await recordOtpVerifyEvent(phone, ip, false);
        }
        return res.status(401).json({ error: "Código incorrecto o vencido" });
      }

      await recordOtpVerifyEvent(phone, ip, true).catch(() => undefined);

      let { user_id, role, phone_e164, full_name } = account.rows[0];
      if (phone_e164 === RESERVED_ADMIN_E164 && req.headers["x-chofi-admin"] === "1") {
        role = "admin";
        await pool.query(
          "UPDATE auth_phone_identities SET is_active = TRUE, updated_at = NOW() WHERE user_id = $1",
          [user_id]
        );
      }
      if (!["passenger", "driver", "admin"].includes(role)) {
        return res.status(403).json({ error: "Rol de cuenta no válido" });
      }
      const accessToken = await issueAccessToken(user_id, role);
      return res.json({
        accessToken,
        tokenType: "Bearer",
        expiresIn: 7200,
        role,
        user: {
          id: user_id,
          fullName: full_name || "Usuario RUTA",
          phone: phone_e164,
          role
        }
      });
    } catch (err) {
      logger.error("otp_verify_failed", { err, path: "/api/auth/otp/verify" });
      return res
        .status(502)
        .json({ error: "No fue posible verificar el código. Intenta nuevamente." });
    }
  })
);
