import { Router } from "express";
import { z } from "zod";
import { pool } from "../db.js";
import { env } from "../config.js";
import { issueAccessToken } from "../auth.js";
import { MAX_REGISTERED_DRIVERS, normalizeMexicanPhone } from "../domain.js";
import { asyncHandler } from "../http.js";
import { logger } from "../logger.js";
import {
  twilioVerify,
  checkOtpSendAllowed,
  recordOtpSendEvent,
  checkOtpVerifyAllowed,
  recordOtpVerifyEvent
} from "../twilio.js";

export const publicSignup = Router();

const phoneField = z
  .preprocess((val) => normalizeMexicanPhone(val) ?? val, z.string())
  .pipe(z.string().regex(/^\+52\d{10}$/, "Usa un celular mexicano en formato +52 y 10 dígitos"));

const baseSchema = z.object({
  phone: phoneField,
  fullName: z.string().trim().min(3, "Ingresa tu nombre completo").max(120),
  privacyAccepted: z.boolean().refine((v) => v === true, {
    message: "Debes aceptar el aviso de privacidad para continuar"
  })
});

const verifySchema = baseSchema.extend({
  code: z.string().trim().regex(/^\d{4,10}$/, "Código SMS inválido")
});

async function getRemainingDriverSlotsSnapshot(): Promise<{
  maxCapacity: number;
  registeredCount: number;
  hasSlot: boolean;
}> {
  const res = await pool.query(
    `SELECT
       COALESCE((SELECT max_authorized FROM driver_capacity_control WHERE id = 1), $1)::int AS max_cap,
       GREATEST(
         (SELECT count(*)::int FROM auth_phone_identities WHERE role = 'driver' AND is_active = TRUE),
         (SELECT count(*)::int FROM driver_applications WHERE status <> 'rejected')
       )::int AS used_slots`,
    [MAX_REGISTERED_DRIVERS]
  );
  const maxCapacity = Math.min(MAX_REGISTERED_DRIVERS, Number(res.rows[0]?.max_cap ?? MAX_REGISTERED_DRIVERS));
  const registeredCount = Number(res.rows[0]?.used_slots ?? 0);
  return {
    maxCapacity,
    registeredCount,
    hasSlot: registeredCount < maxCapacity
  };
}

function register(role: "driver" | "passenger") {
  publicSignup.post(
    `/${role}/start`,
    asyncHandler(async (req, res) => {
      const parsed = baseSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || "Datos inválidos" });
      }
      try {
        const existing = await pool.query(
          "SELECT 1 FROM auth_phone_identities WHERE phone_e164=$1",
          [parsed.data.phone]
        );
        if (existing.rowCount) {
          return res.status(409).json({
            error: "Este número ya tiene una cuenta RUTA. Inicia sesión o contacta a soporte."
          });
        }

        if (role === "driver") {
          const cap = await getRemainingDriverSlotsSnapshot();
          if (!cap.hasSlot) {
            return res.status(409).json({
              error: `El cupo máximo de ${cap.maxCapacity} conductores registrados en RUTA está completo.`,
              capacity: cap.maxCapacity,
              registeredDrivers: cap.registeredCount
            });
          }
        }

        const ip = req.ip || "127.0.0.1";
        const allowed = await checkOtpSendAllowed(parsed.data.phone, ip);
        if (!allowed) {
          return res.status(429).json({ error: "Demasiadas solicitudes. Intenta más tarde." });
        }
        await recordOtpSendEvent(parsed.data.phone, ip);
        await twilioVerify("Verifications", { To: parsed.data.phone, Channel: "sms" });
        return res.json({ success: true, message: "Te enviamos un código SMS." });
      } catch (err) {
        logger.error("public_signup_start_failed", { err, role });
        return res.status(502).json({ error: "No fue posible enviar el código SMS." });
      }
    })
  );

  publicSignup.post(
    `/${role}/verify`,
    asyncHandler(async (req, res) => {
      const parsed = verifySchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || "Datos inválidos" });
      }
      const ip = req.ip || "127.0.0.1";

      const verifyAllowed = await checkOtpVerifyAllowed(parsed.data.phone, ip);
      if (!verifyAllowed) {
        return res.status(429).json({
          error: "Demasiados intentos fallidos de verificación. Espera 15 minutos antes de reintentar."
        });
      }

      const preCheck = await pool.query(
        "SELECT 1 FROM auth_phone_identities WHERE phone_e164=$1",
        [parsed.data.phone]
      );
      if (preCheck.rowCount) {
        return res.status(409).json({ error: "Este número ya tiene una cuenta RUTA." });
      }

      if (role === "driver") {
        const cap = await getRemainingDriverSlotsSnapshot();
        if (!cap.hasSlot) {
          return res.status(409).json({
            error: `El cupo máximo de ${cap.maxCapacity} conductores registrados en RUTA está completo.`,
            capacity: cap.maxCapacity,
            registeredDrivers: cap.registeredCount
          });
        }
      }

      // Verificar código con Twilio fuera de la transacción de base de datos para no retener conexiones del pool.
      let checked: { status?: string };
      try {
        checked = await twilioVerify("VerificationCheck", {
          To: parsed.data.phone,
          Code: parsed.data.code
        });
      } catch (err) {
        logger.error("public_signup_twilio_verify_failed", { err, role });
        return res.status(502).json({ error: "No fue posible verificar el código SMS." });
      }

      if (checked.status !== "approved") {
        await recordOtpVerifyEvent(parsed.data.phone, ip, false);
        return res.status(401).json({ error: "Código incorrecto o vencido" });
      }

      await recordOtpVerifyEvent(parsed.data.phone, ip, true);

      const client = await pool.connect();
      let inTx = false;
      try {
        await client.query("BEGIN");
        inTx = true;

        if (role === "driver") {
          // Serializar registros simultáneos de conductores sobre la fila maestra de capacidad
          const capRow = await client.query(
            "SELECT max_authorized FROM driver_capacity_control WHERE id = 1 FOR UPDATE"
          );
          const maxCap = Math.min(
            MAX_REGISTERED_DRIVERS,
            Number(capRow.rows[0]?.max_authorized ?? MAX_REGISTERED_DRIVERS)
          );
          const usedRes = await client.query(
            `SELECT GREATEST(
               (SELECT count(*)::int FROM auth_phone_identities WHERE role = 'driver' AND is_active = TRUE),
               (SELECT count(*)::int FROM driver_applications WHERE status <> 'rejected')
             )::int AS total`
          );
          if (Number(usedRes.rows[0].total) >= maxCap) {
            await client.query("ROLLBACK");
            inTx = false;
            return res.status(409).json({
              error: `El cupo máximo de ${maxCap} conductores registrados se completó.`,
              capacity: maxCap
            });
          }
        }

        const existing = await client.query(
          "SELECT 1 FROM auth_phone_identities WHERE phone_e164=$1",
          [parsed.data.phone]
        );
        if (existing.rowCount) {
          await client.query("ROLLBACK");
          inTx = false;
          return res.status(409).json({ error: "Este número ya tiene una cuenta RUTA." });
        }

        const user = await client.query(
          `INSERT INTO users(full_name, privacy_accepted_at, privacy_notice_version)
           VALUES($1, NOW(), $2) RETURNING id`,
          [parsed.data.fullName, env.PRIVACY_NOTICE_VERSION]
        );
        const userId: string = user.rows[0].id;

        await client.query(
          `INSERT INTO auth_phone_identities(user_id, phone_e164, role, phone_verified_at)
           VALUES($1, $2, $3, NOW())`,
          [userId, parsed.data.phone, role]
        );

        let application: { id: string; status: string } | null = null;
        if (role === "driver") {
          const appRow = await client.query(
            `INSERT INTO driver_applications(user_id, status, submitted_at)
             VALUES($1, 'documentation_incomplete', NOW()) RETURNING id, status`,
            [userId]
          );
          application = appRow.rows[0];
        }

        await client.query("COMMIT");
        inTx = false;

        const accessToken = await issueAccessToken(userId, role);
        return res.status(201).json({
          success: true,
          accessToken,
          tokenType: "Bearer",
          expiresIn: 7200,
          role,
          ...(application ? { applicationId: application.id, status: application.status } : {}),
          message:
            role === "driver"
              ? "Cuenta creada dentro del cupo oficial (máx. 10,000 conductores). Carga ambos lados de tu INE y espera autorización."
              : "Cuenta de pasajero creada. Ya puedes seleccionar origen y destino para solicitar viajes."
        });
      } catch (e: any) {
        if (inTx) await client.query("ROLLBACK").catch(() => undefined);
        if (e?.code === "23505") {
          return res.status(409).json({ error: "El número ya está registrado." });
        }
        if (e?.code === "23514" && /cupo m[áa]ximo/i.test(String(e?.message || ""))) {
          return res.status(409).json({
            error: `El cupo máximo de ${MAX_REGISTERED_DRIVERS} conductores registrados está completo.`,
            capacity: MAX_REGISTERED_DRIVERS
          });
        }
        logger.error("public_signup_tx_failed", { err: e, role });
        return res.status(500).json({ error: "No se pudo completar el registro." });
      } finally {
        client.release();
      }
    })
  );
}

register("driver");
register("passenger");
