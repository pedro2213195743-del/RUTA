import { Router } from "express";
import { z } from "zod";
import { pool } from "../db.js";
import { asyncHandler } from "../http.js";

export const push = Router();

const tokenSchema = z.object({
  token: z.string().trim().min(30).max(4096),
  platform: z.literal("android").default("android")
});

push.post(
  "/device-token",
  asyncHandler(async (req, res) => {
    const parsed = tokenSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Token de dispositivo inválido" });
    }
    await pool.query(
      `INSERT INTO push_devices(user_id, fcm_token, platform)
       VALUES($1, $2, $3)
       ON CONFLICT(fcm_token) DO UPDATE
         SET user_id = EXCLUDED.user_id,
             platform = EXCLUDED.platform,
             updated_at = NOW()`,
      [req.auth!.userId, parsed.data.token, parsed.data.platform]
    );
    return res.status(204).end();
  })
);

push.delete(
  "/device-token",
  asyncHandler(async (req, res) => {
    const parsed = z.object({ token: z.string().trim().min(30).max(4096) }).safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Token inválido" });
    }
    await pool.query("DELETE FROM push_devices WHERE user_id=$1 AND fcm_token=$2", [
      req.auth!.userId,
      parsed.data.token
    ]);
    return res.status(204).end();
  })
);
