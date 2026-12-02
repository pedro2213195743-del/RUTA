package mx.ruta.movilidad

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import android.content.Context
import android.content.Intent
import android.webkit.JavascriptInterface
import androidx.core.content.ContextCompat
import com.google.firebase.messaging.FirebaseMessaging
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread
import org.json.JSONObject

/** API nativa expuesta únicamente al origen HTTPS local del APK o al dominio HTTPS configurado. */
class RutaNativeBridge(private val context: Context, private val defaultApiBase: String) {
    private val prefs = context.getSharedPreferences("ruta_config", Context.MODE_PRIVATE)

    private fun currentApiBase(): String {
        val custom = prefs.getString("custom_api_base", null)?.trim().orEmpty()
        if (custom.startsWith("https://")) return custom.trimEnd('/')
        return defaultApiBase.trimEnd('/')
    }

        @JavascriptInterface
    fun notify(title: String, body: String): Boolean {
        if (title.isBlank() && body.isBlank()) return false
        return try {
            if (
                Build.VERSION.SDK_INT >= 33 &&
                ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
            ) {
                return false
            }
            val channelId = "ruta_live_alerts"
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val channel = NotificationChannel(
                    channelId,
                    "Avisos de Viaje RUTA",
                    NotificationManager.IMPORTANCE_HIGH
                ).apply {
                    description = "Notificaciones en tiempo real para pasajero y conductor"
                    enableVibration(true)
                }
                nm.createNotificationChannel(channel)
            }
            val launchIntent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            }
            val pendingIntent = PendingIntent.getActivity(
                context,
                0,
                launchIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            val notification = NotificationCompat.Builder(context, channelId)
                .setSmallIcon(R.drawable.ic_launcher)
                .setContentTitle(title.take(80))
                .setContentText(body.take(200))
                .setStyle(NotificationCompat.BigTextStyle().bigText(body.take(240)))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setDefaults(NotificationCompat.DEFAULT_ALL)
                .setContentIntent(pendingIntent)
                .setAutoCancel(true)
                .build()
            nm.notify((System.currentTimeMillis() and 0x7FFFFFFF).toInt(), notification)
            true
        } catch (_: Exception) {
            false
        }
    }
@JavascriptInterface
    fun getApiBase(): String = currentApiBase()

    @JavascriptInterface
    fun setApiBase(url: String): Boolean {
        val trimmed = url.trim().trimEnd('/')
        if (trimmed.isEmpty()) {
            prefs.edit().remove("custom_api_base").apply()
            return true
        }
        if (!trimmed.startsWith("https://")) return false
        val normalized = if (trimmed.endsWith("/api")) trimmed else "$trimmed/api"
        prefs.edit().putString("custom_api_base", normalized).apply()
        return true
    }

    @JavascriptInterface
    fun startTracking(rideId: String, accessToken: String): Boolean {
        val resolvedApi = currentApiBase()
        if (
            !rideId.matches(Regex("[0-9a-fA-F-]{36}")) ||
            accessToken.isBlank() ||
            !resolvedApi.startsWith("https://") ||
            resolvedApi.contains(".invalid")
        ) {
            return false
        }
        return try {
            val intent = Intent(context, RutaLocationService::class.java).apply {
                action = RutaLocationService.ACTION_START
                putExtra(RutaLocationService.EXTRA_RIDE_ID, rideId)
                putExtra(RutaLocationService.EXTRA_TOKEN, accessToken)
                putExtra(RutaLocationService.EXTRA_API_BASE, resolvedApi)
            }
            ContextCompat.startForegroundService(context, intent)
            true
        } catch (_: Exception) {
            false
        }
    }

    @JavascriptInterface
    fun registerPushToken(accessToken: String): Boolean {
        val resolvedApi = currentApiBase()
        if (
            accessToken.isBlank() ||
            !resolvedApi.startsWith("https://") ||
            resolvedApi.contains(".invalid")
        ) {
            return false
        }
        return try {
            FirebaseMessaging.getInstance().token.addOnSuccessListener { fcmToken ->
                thread {
                    var connection: HttpURLConnection? = null
                    try {
                        connection = (URL("$resolvedApi/push/device-token").openConnection() as HttpURLConnection).apply {
                            requestMethod = "POST"
                            connectTimeout = 10_000
                            readTimeout = 10_000
                            setRequestProperty("Authorization", "Bearer $accessToken")
                            setRequestProperty("Content-Type", "application/json")
                            doOutput = true
                        }
                        val payload = JSONObject()
                            .put("token", fcmToken)
                            .put("platform", "android")
                            .toString()
                            .toByteArray()
                        connection.outputStream.use { it.write(payload) }
                        if (connection.responseCode >= 400) connection.errorStream?.close()
                        else connection.inputStream.close()
                    } catch (_: Exception) {
                    } finally {
                        connection?.disconnect()
                    }
                }
            }
            true
        } catch (_: Exception) {
            false
        }
    }

    @JavascriptInterface
    fun stopTracking(): Boolean = try {
        context.startService(
            Intent(context, RutaLocationService::class.java).apply {
                action = RutaLocationService.ACTION_STOP
            }
        )
        true
    } catch (_: Exception) {
        false
    }
}
