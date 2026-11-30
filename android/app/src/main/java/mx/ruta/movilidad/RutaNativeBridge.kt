package mx.ruta.movilidad

import android.content.Context
import android.content.Intent
import android.webkit.JavascriptInterface
import androidx.core.content.ContextCompat
import com.google.firebase.messaging.FirebaseMessaging
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread
import org.json.JSONObject

/** API nativa expuesta únicamente a la web HTTPS de RUTA configurada en MainActivity. */
class RutaNativeBridge(private val context: Context, private val apiBase: String) {
    @JavascriptInterface
    fun startTracking(rideId: String, accessToken: String): Boolean {
        if (!rideId.matches(Regex("[0-9a-fA-F-]{36}")) || accessToken.isBlank() || !apiBase.startsWith("https://")) {
            return false
        }
        return try {
            val intent = Intent(context, RutaLocationService::class.java).apply {
                action = RutaLocationService.ACTION_START
                putExtra(RutaLocationService.EXTRA_RIDE_ID, rideId)
                putExtra(RutaLocationService.EXTRA_TOKEN, accessToken)
                putExtra(RutaLocationService.EXTRA_API_BASE, apiBase)
            }
            ContextCompat.startForegroundService(context, intent)
            true
        } catch (_: Exception) {
            false
        }
    }

    @JavascriptInterface
    fun registerPushToken(accessToken: String): Boolean {
        if (accessToken.isBlank() || !apiBase.startsWith("https://")) return false
        return try {
            FirebaseMessaging.getInstance().token.addOnSuccessListener { fcmToken ->
                thread {
                    var connection: HttpURLConnection? = null
                    try {
                        connection = (URL(apiBase.trimEnd('/') + "/push/device-token").openConnection() as HttpURLConnection).apply {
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
