package mx.ruta.movilidad

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.IBinder
import android.os.Looper
import androidx.core.app.NotificationCompat
import java.net.HttpURLConnection
import java.net.URL
import java.nio.charset.StandardCharsets
import java.util.concurrent.Executors

/** Seguimiento explícito de un viaje activo. No almacena coordenadas localmente. */
class RutaLocationService : Service(), LocationListener {
    private lateinit var locationManager: LocationManager
    private val network = Executors.newSingleThreadExecutor()
    private var rideId: String = ""
    private var token: String = ""
    private var apiBase: String = ""

    override fun onCreate() {
        super.onCreate()
        createChannel()
        locationManager = getSystemService(Context.LOCATION_SERVICE) as LocationManager
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopTracking()
            stopSelf()
            return START_NOT_STICKY
        }
        rideId = intent?.getStringExtra(EXTRA_RIDE_ID).orEmpty()
        token = intent?.getStringExtra(EXTRA_TOKEN).orEmpty()
        apiBase = intent?.getStringExtra(EXTRA_API_BASE).orEmpty().trimEnd('/')
        if (!rideId.matches(Regex("[0-9a-fA-F-]{36}")) || token.isBlank() || !apiBase.startsWith("https://")) {
            stopSelf()
            return START_NOT_STICKY
        }

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(
                    NOTIFICATION_ID,
                    notification(),
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION
                )
            } else {
                startForeground(NOTIFICATION_ID, notification())
            }
        } catch (_: Exception) {
            stopSelf()
            return START_NOT_STICKY
        }

        try {
            val providers = listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)
                .filter { locationManager.isProviderEnabled(it) }
            if (providers.isEmpty()) {
                stopTracking()
                stopSelf()
                return START_NOT_STICKY
            }
            providers.forEach { provider ->
                try {
                    locationManager.requestLocationUpdates(
                        provider,
                        5_000L,
                        5f,
                        this,
                        Looper.getMainLooper()
                    )
                } catch (_: SecurityException) {
                    stopTracking()
                    stopSelf()
                }
            }
        } catch (_: Exception) {
            stopTracking()
            stopSelf()
            return START_NOT_STICKY
        }
        return START_STICKY
    }

    override fun onLocationChanged(location: Location) {
        val lat = location.latitude
        val lng = location.longitude
        if (!lat.isFinite() || !lng.isFinite()) return
        val currentRide = rideId
        val bearer = token
        val base = apiBase
        if (currentRide.isBlank() || bearer.isBlank() || base.isBlank()) return
        val endpoint = "$base/rides/$currentRide/location"
        network.execute {
            var connection: HttpURLConnection? = null
            try {
                connection = (URL(endpoint).openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    connectTimeout = 10_000
                    readTimeout = 10_000
                    doOutput = true
                    setRequestProperty("Authorization", "Bearer $bearer")
                    setRequestProperty("Content-Type", "application/json")
                }
                val body = "{\"latitude\":$lat,\"longitude\":$lng}"
                connection.outputStream.use { it.write(body.toByteArray(StandardCharsets.UTF_8)) }
                if (connection.responseCode >= 400) connection.errorStream?.close()
                else connection.inputStream.close()
            } catch (_: Exception) {
                // La siguiente ubicación reintentará; no se guarda cola local de coordenadas.
            } finally {
                connection?.disconnect()
            }
        }
    }

    override fun onProviderDisabled(provider: String) = Unit
    override fun onProviderEnabled(provider: String) = Unit
    @Deprecated("Deprecated by Android")
    override fun onStatusChanged(provider: String?, status: Int, extras: android.os.Bundle?) = Unit

    private fun stopTracking() {
        try {
            locationManager.removeUpdates(this)
        } catch (_: Exception) { }
        token = ""
        rideId = ""
        apiBase = ""
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) stopForeground(STOP_FOREGROUND_REMOVE)
        else @Suppress("DEPRECATION") stopForeground(true)
    }

    private fun createChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Seguimiento de viaje RUTA",
                NotificationManager.IMPORTANCE_LOW
            )
            getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
        }
    }

    private fun notification(): Notification = NotificationCompat.Builder(this, CHANNEL_ID)
        .setSmallIcon(android.R.drawable.ic_menu_mylocation)
        .setContentTitle("RUTA está compartiendo tu ubicación")
        .setContentText("Seguimiento activo durante tu viaje. Puedes detenerlo desde la aplicación.")
        .setOngoing(true)
        .setCategory(NotificationCompat.CATEGORY_SERVICE)
        .build()

    override fun onBind(intent: Intent?): IBinder? = null
    override fun onDestroy() {
        stopTracking()
        network.shutdownNow()
        super.onDestroy()
    }

    companion object {
        const val ACTION_START = "mx.ruta.movilidad.START_TRACKING"
        const val ACTION_STOP = "mx.ruta.movilidad.STOP_TRACKING"
        const val EXTRA_RIDE_ID = "ride_id"
        const val EXTRA_TOKEN = "access_token"
        const val EXTRA_API_BASE = "api_base"
        private const val CHANNEL_ID = "ruta_location"
        private const val NOTIFICATION_ID = 4107
    }
}
