package mx.ruta.movilidad

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.webkit.JavascriptInterface
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URI
import java.net.URL
import java.nio.charset.StandardCharsets
import kotlin.concurrent.thread

/** API nativa expuesta exclusivamente al origen HTTPS verificado del APK o del dominio oficial RUTA. */
class RutaNativeBridge(
    private val context: Context,
    private val defaultApiBase: String,
    private val isTrustedCaller: () -> Boolean = { true },
    private val onSetPrivacyScreen: (Boolean) -> Unit = {},
private val onEnsureBackground: () -> Unit = {}
) {
    private val prefs = context.getSharedPreferences("ruta_config", Context.MODE_PRIVATE)
    private val pushPrefs = context.getSharedPreferences("ruta_push", Context.MODE_PRIVATE)
private val profilePrefs = context.getSharedPreferences("ruta_profile", Context.MODE_PRIVATE)

    private fun isValidHttpsEndpoint(candidate: String): Boolean {
        return try {
            val parsed = URI(candidate)
            parsed.scheme.equals("https", ignoreCase = true) &&
                !parsed.host.isNullOrBlank() &&
                parsed.userInfo == null &&
                !parsed.host.contains(".invalid", ignoreCase = true)
        } catch (_: Exception) {
            false
        }
    }

    private fun currentApiBase(): String {
        val cleanDefault = defaultApiBase.trim().trimEnd('/')
        // En compilaciones Release con API oficial configurada, jamás permitir desvío del endpoint a otro host
        if (!BuildConfig.DEBUG && isValidHttpsEndpoint(cleanDefault)) {
            return cleanDefault
        }
        val custom = prefs.getString("custom_api_base", null)?.trim().orEmpty().trimEnd('/')
        if (isValidHttpsEndpoint(custom)) {
            return custom
        }
        return cleanDefault
    }

    @JavascriptInterface
    fun getAppVersion(): String = BuildConfig.VERSION_NAME

    @JavascriptInterface
    fun setPrivacyScreen(enabled: Boolean): Boolean {
        if (!isTrustedCaller()) return false
        onSetPrivacyScreen(enabled)
        return true
    }

  @JavascriptInterface
fun savePersistentProfile(valStr: String): Boolean {
if (!isTrustedCaller()) return false
val clean = valStr.trim()
if (clean.isEmpty()) {
profilePrefs.edit().remove("open_session").apply()
} else {
profilePrefs.edit().putString("open_session", clean).apply()
onEnsureBackground()
}
return true
}

@JavascriptInterface
fun readPersistentProfile(): String {
if (!isTrustedCaller()) return ""
return profilePrefs.getString("open_session", "")?.trim().orEmpty()
}

@JavascriptInterface
fun ensureBackgroundActive(): Boolean {
if (!isTrustedCaller()) return false
onEnsureBackground()
return true
}

@JavascriptInterface
fun clearSensitiveSession(): Boolean {
if (!isTrustedCaller()) return false
stopTracking()
runCatching {
context.startService(
Intent(context, RutaKeepAliveService::class.java).apply {
action = RutaKeepAliveService.ACTION_STOP
}
)
}
onSetPrivacyScreen(false)
profilePrefs.edit().clear().apply()
pushPrefs.edit().clear().apply()
return true
}

    @JavascriptInterface
    fun notify(title: String, body: String): Boolean {
        if (!isTrustedCaller()) return false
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
                    description = "Notificaciones operativas de viajes RUTA"
                    enableVibration(true)
                    lockscreenVisibility = NotificationCompat.VISIBILITY_PRIVATE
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
            val publicFallback = NotificationCompat.Builder(context, channelId)
                .setSmallIcon(R.drawable.ic_launcher)
                .setContentTitle("RUTA Movilidad")
                .setContentText("Tienes una actualización en tu viaje activo.")
                .build()

            val notification = NotificationCompat.Builder(context, channelId)
                .setSmallIcon(R.drawable.ic_launcher)
                .setContentTitle(title.take(80))
                .setContentText(body.take(200))
                .setStyle(NotificationCompat.BigTextStyle().bigText(body.take(240)))
                .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
                .setPublicVersion(publicFallback)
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
    fun getApiBase(): String {
        if (!isTrustedCaller()) return ""
        return currentApiBase()
    }

    @JavascriptInterface
    fun setApiBase(url: String): Boolean {
        if (!isTrustedCaller()) return false
        val cleanDefault = defaultApiBase.trim().trimEnd('/')
        if (!BuildConfig.DEBUG && isValidHttpsEndpoint(cleanDefault)) {
            // Bloquear reescritura del servidor API cuando el APK Release ya tiene dominio productivo fijo
            return false
        }
        val trimmed = url.trim().trimEnd('/')
        if (trimmed.isEmpty()) {
            prefs.edit().remove("custom_api_base").apply()
            return true
        }
        if (!isValidHttpsEndpoint(trimmed)) return false
        val normalized = if (trimmed.endsWith("/api")) trimmed else "$trimmed/api"
        prefs.edit().putString("custom_api_base", normalized).apply()
        return true
    }

    @JavascriptInterface
    fun startTracking(rideId: String, accessToken: String): Boolean {
        if (!isTrustedCaller()) return false
        val resolvedApi = currentApiBase()
        val hasLocPerm =
            ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
                ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
        if (
            !hasLocPerm ||
            !rideId.matches(Regex("[0-9a-fA-F-]{36}")) ||
            accessToken.isBlank() ||
            !isValidHttpsEndpoint(resolvedApi)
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

    private fun postPushTokenToBackend(resolvedApi: String, accessToken: String, fcmToken: String) {
        if (fcmToken.isBlank()) return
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
                    .toByteArray(StandardCharsets.UTF_8)
                connection.outputStream.use { it.write(payload) }
                if (connection.responseCode >= 400) connection.errorStream?.close()
                else connection.inputStream.close()
            } catch (_: Exception) {
            } finally {
                connection?.disconnect()
            }
        }
    }

    @JavascriptInterface
    fun registerPushToken(accessToken: String): Boolean {
        if (!isTrustedCaller()) return false
        val resolvedApi = currentApiBase()
        if (accessToken.isBlank() || !isValidHttpsEndpoint(resolvedApi)) {
            return false
        }
        if (FirebaseApp.getApps(context).isEmpty()) {
            return false
        }
        return try {
            val cachedToken = pushPrefs.getString("fcm_token", null)?.trim().orEmpty()
            if (cachedToken.isNotEmpty()) {
                postPushTokenToBackend(resolvedApi, accessToken, cachedToken)
            }
            FirebaseMessaging.getInstance().token.addOnSuccessListener { fcmToken ->
                if (!fcmToken.isNullOrBlank() && fcmToken != cachedToken) {
                    pushPrefs.edit().putString("fcm_token", fcmToken).apply()
                    postPushTokenToBackend(resolvedApi, accessToken, fcmToken)
                }
            }
            true
        } catch (_: Exception) {
            false
        }
    }

    @JavascriptInterface
    fun stopTracking(): Boolean {
        if (!isTrustedCaller()) return false
        return try {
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
}
