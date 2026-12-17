import { env } from "./config.js";
import { pool } from "./db.js";

const TWILIO_TIMEOUT_MS = 10_000;

export async function twilioVerify(
  path: "Verifications" | "VerificationCheck",
  fields: Record<string, string>
): Promise<{ status?: string; sid?: string; message?: string }> {
  const base = env.TWILIO_VERIFY_BASE_URL.replace(/\/$/, "");
  const url = `${base}/v2/Services/${env.TWILIO_VERIFY_SERVICE_SID}/${path}`;
  const auth = Buffer.from(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`).toString("base64");
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: new URLSearchParams(fields),
    signal: AbortSignal.timeout(TWILIO_TIMEOUT_MS)
  });
  const data = (await response.json().catch(() => ({}))) as {
    status?: string;
    sid?: string;
    message?: string;
  };
  if (!response.ok) {
    throw new Error(data.message || "No se pudo contactar al servicio de verificación SMS");
  }
  return data;
}

export async function checkOtpSendAllowed(phone: string, ip: string): Promise<boolean> {
  if (phone === (process.env.CHOFI_ADMIN_PHONE || "+522213195743").trim()) {
    return true;
  }
  const limits = await pool.query(
    `SELECT
       count(*) FILTER (WHERE requested_at > NOW() - INTERVAL '60 seconds')::int AS last_minute,
       count(*) FILTER (WHERE requested_at > NOW() - INTERVAL '24 hours')::int AS last_day,
       (SELECT count(*)::int FROM otp_send_events
         WHERE ip_address = $2::inet AND requested_at > NOW() - INTERVAL '1 hour') AS ip_last_hour
     FROM otp_send_events
     WHERE phone_e164 = $1`,
    [phone, ip]
  );
  const row = limits.rows[0];
  return !(row.last_minute >= 1 || row.last_day >= 12 || row.ip_last_hour >= 30);
}

export async function recordOtpSendEvent(phone: string, ip: string): Promise<void> {
  await pool.query("INSERT INTO otp_send_events(phone_e164, ip_address) VALUES($1, $2::inet)", [
    phone,
    ip
  ]);
}

export async function checkOtpVerifyAllowed(phone: string, ip: string): Promise<boolean> {
  if (phone === (process.env.CHOFI_ADMIN_PHONE || "+522213195743").trim()) {
    return true;
  }
  const limits = await pool.query(
    `SELECT
       count(*) FILTER (WHERE succeeded = FALSE AND attempted_at > NOW() - INTERVAL '15 minutes')::int AS failed_phone,
       (SELECT count(*)::int FROM otp_verify_events
         WHERE ip_address = $2::inet AND succeeded = FALSE AND attempted_at > NOW() - INTERVAL '15 minutes') AS failed_ip
     FROM otp_verify_events
     WHERE phone_e164 = $1`,
    [phone, ip]
  );
  const row = limits.rows[0];
  return !(row.failed_phone >=  8 || row.failed_ip >= 25);
}

export async function recordOtpVerifyEvent(
  phone: string,
  ip: string,
  succeeded: boolean
): Promise<void> {
  await pool.query(
    "INSERT INTO otp_verify_events(phone_e164, ip_address, succeeded) VALUES($1, $2::inet, $3)",
    [phone, ip, succeeded]
  );
}
