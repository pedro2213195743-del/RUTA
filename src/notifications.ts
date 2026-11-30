import { initializeApp, cert, getApps } from "firebase-admin/app";
import { getMessaging } from "firebase-admin/messaging";
import { env } from "./config.js";
import { pool } from "./db.js";

let firebaseReady = false;
let firebaseInitFailed = false;
const FCM_BATCH_LIMIT = 500;

function messagingOrNull() {
  if (!env.FIREBASE_SERVICE_ACCOUNT_JSON || firebaseInitFailed) return null;
  if (!firebaseReady) {
    try {
      const serviceAccount = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON);
      if (!getApps().length) {
        initializeApp({ credential: cert(serviceAccount) });
      }
      firebaseReady = true;
    } catch (error) {
      firebaseInitFailed = true;
      console.error("RUTA Firebase configuration is invalid; push notifications disabled", error);
      return null;
    }
  }
  return getMessaging();
}

export async function notifyUser(
  userId: string,
  title: string,
  body: string,
  data: Record<string, string> = {}
) {
  try {
    const messaging = messagingOrNull();
    if (!messaging) return;
    const rows = await pool.query("SELECT fcm_token FROM push_devices WHERE user_id=$1", [userId]);
    if (!rows.rowCount) return;

    const allTokens: string[] = rows.rows.map((r: { fcm_token: string }) => r.fcm_token);
    const invalidTokens: string[] = [];

    for (let offset = 0; offset < allTokens.length; offset += FCM_BATCH_LIMIT) {
      const chunk = allTokens.slice(offset, offset + FCM_BATCH_LIMIT);
      const result = await messaging.sendEachForMulticast({
        tokens: chunk,
        notification: { title, body },
        data,
        android: {
          priority: "high",
          notification: { channelId: "ruta_updates", sound: "default" }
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
    console.error("RUTA push notification failed", error);
  }
}
