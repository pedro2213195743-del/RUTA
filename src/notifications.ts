import { initializeApp, cert, getApps } from "firebase-admin/app";
import { getMessaging } from "firebase-admin/messaging";
import { env } from "./config.js";
import { pool } from "./db.js";
import { logger } from "./logger.js";

export interface FcmMulticastEnvelope {
  tokens: string[];
  notification: { title: string; body: string };
  data: Record<string, string>;
  android: {
    priority: "high";
    notification: {
      channelId: string;
      sound: string;
      visibility: "private";
    };
  };
}

export interface FcmMulticastResponse {
  responses: Array<{
    success: boolean;
    error?: { code?: string; message?: string };
  }>;
}

export type FcmMulticastSender = (
  envelope: FcmMulticastEnvelope
) => Promise<FcmMulticastResponse>;

let firebaseReady = false;
let firebaseInitFailed = false;
let customTestSender: FcmMulticastSender | null = null;
const FCM_BATCH_LIMIT = 500;

export function setFcmMulticastSenderForTesting(sender: FcmMulticastSender | null) {
  customTestSender = sender;
}

function parseServiceAccountJson(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  if (trimmed.startsWith("{")) {
    return JSON.parse(trimmed) as Record<string, unknown>;
  }
  const decoded = Buffer.from(trimmed, "base64").toString("utf8");
  return JSON.parse(decoded) as Record<string, unknown>;
}

export function isFirebasePushConfigured(): boolean {
  return Boolean(customTestSender || (env.FIREBASE_SERVICE_ACCOUNT_JSON && !firebaseInitFailed));
}

function resolveMulticastSender(): FcmMulticastSender | null {
  if (customTestSender) return customTestSender;
  if (!env.FIREBASE_SERVICE_ACCOUNT_JSON || firebaseInitFailed) return null;
  if (!firebaseReady) {
    try {
      const serviceAccount = parseServiceAccountJson(env.FIREBASE_SERVICE_ACCOUNT_JSON);
      if (!getApps().length) {
        initializeApp({ credential: cert(serviceAccount as any) });
      }
      firebaseReady = true;
    } catch (error) {
      firebaseInitFailed = true;
      logger.error("firebase_fcm_init_failed", { err: error });
      return null;
    }
  }
  const messaging = getMessaging();
  return (envelope) => messaging.sendEachForMulticast(envelope);
}

function sanitizeFcmDataMap(data: Record<string, string>): Record<string, string> {
  const clean: Record<string, string> = {};
  for (const [key, val] of Object.entries(data)) {
    if (val !== undefined && val !== null) {
      clean[String(key)] = String(val);
    }
  }
  return clean;
}

export async function notifyUser(
  userId: string,
  title: string,
  body: string,
  data: Record<string, string> = {}
) {
  try {
    const sender = resolveMulticastSender();
    if (!sender) return;

    const rows = await pool.query(
      `SELECT pd.fcm_token
       FROM push_devices pd
       WHERE pd.user_id = $1
         AND EXISTS (
           SELECT 1 FROM auth_phone_identities p
           WHERE p.user_id = pd.user_id AND p.is_active = TRUE
         )`,
      [userId]
    );
    if (!rows.rowCount) return;

    const allTokens: string[] = rows.rows.map((r: { fcm_token: string }) => r.fcm_token);
    const invalidTokens: string[] = [];
    const safeData = sanitizeFcmDataMap(data);

    for (let offset = 0; offset < allTokens.length; offset += FCM_BATCH_LIMIT) {
      const chunk = allTokens.slice(offset, offset + FCM_BATCH_LIMIT);
      const result = await sender({
        tokens: chunk,
        notification: {
          title: title.slice(0, 120),
          body: body.slice(0, 240)
        },
        data: safeData,
        android: {
          priority: "high",
          notification: {
            channelId: "ruta_updates",
            sound: "default",
            visibility: "private"
          }
        }
      });

      result.responses.forEach((resp, idx) => {
        if (
          !resp.success &&
          [
            "messaging/registration-token-not-registered",
            "messaging/invalid-registration-token"
          ].includes(resp.error?.code || "")
        ) {
          invalidTokens.push(chunk[idx]);
        }
      });
    }

    if (invalidTokens.length > 0) {
      await pool.query("DELETE FROM push_devices WHERE fcm_token = ANY($1::text[])", [
        invalidTokens
      ]);
    }
  } catch (error) {
    logger.error("fcm_multicast_dispatch_failed", {
      err: error,
      event: data.event || "unknown"
    });
  }
}
