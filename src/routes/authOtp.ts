import { Router } from "express";
import { z } from "zod";
import { pool } from "../db.js";
import { issueAccessToken } from "../auth.js";
import { normalizeMexicanPhone } from "../domain.js";
import { asyncHandler } from "../http.js";
import {
  twilioVerify,
  checkOtpSendAllowed,
  recordOtpSendEvent,
  checkOtpVerifyAllowed,
  recordOtpVerifyEvent
} from "../twilio.js";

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

authOtp.post(
  "/otp/start",
  asyncHandler(async (req, res) => {
    const parsed = startSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || "Teléfono inválido" });
    }
    try {
      const account = await pool.query(
        "SELECT 1 FROM auth_phone_identities WHERE phone_e164=$1 AND is_active=TRUE LIMIT 1",
        [parsed.data.phone]
      );
      if (!account.rowCount) {
        return res.status(404).json({
          error: "No encontramos una cuenta activa con ese número. Solicita tu registro a RUTA."
        });
      }

      const ip = req.ip || "127.0.0.1";
      const allowed = await checkOtpSendAllowed(parsed.data.phone, ip);
      if (!allowed) {
        return res.status(429).json({
          error: "Demasiadas solicitudes de código. Espera antes de intentarlo nuevamente."
        });
      }
      await recordOtpSendEvent(parsed.data.phone, ip);

      await twilioVerify("Verifications", { To: parsed.data.phone, Channel: "sms" });
      return res.json({
        success: true,
        message: "Si el número está habilitado, recibirás un código por SMS."
      });
    } catch {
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
    const ip = req.ip || "127.0.0.1";
    try {
      const verifyAllowed = await checkOtpVerifyAllowed(parsed.data.phone, ip);
      if (!verifyAllowed) {
        return res.status(429).json({
          error: "Demasiados intentos fallidos de verificación. Espera 15 minutos antes de reintentar."
        });
      }

      const account = await pool.query(
        `SELECT user_id, role FROM auth_phone_identities
         WHERE phone_e164=$1 AND is_active=TRUE LIMIT 1`,
        [parsed.data.phone]
      );
      if (!account.rowCount) {
        await recordOtpVerifyEvent(parsed.data.phone, ip, false);
        return res.status(404).json({ error: "Cuenta no activa" });
      }

      const result = await twilioVerify("VerificationCheck", {
        To: parsed.data.phone,
        Code: parsed.data.code
      });
      if (result.status !== "approved") {
        await recordOtpVerifyEvent(parsed.data.phone, ip, false);
        return res.status(401).json({ error: "Código incorrecto o vencido" });
      }

      await recordOtpVerifyEvent(parsed.data.phone, ip, true);

      const { user_id, role } = account.rows[0];
      if (!["passenger", "driver", "admin"].includes(role)) {
        return res.status(403).json({ error: "Rol de cuenta no válido" });
      }
      const accessToken = await issueAccessToken(user_id, role);
      return res.json({ accessToken, tokenType: "Bearer", expiresIn: 7200, role });
    } catch {
      return res
        .status(502)
        .json({ error: "No fue posible verificar el código. Intenta nuevamente." });
    }
  })
);
