package mx.ruta.movilidad

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.IBinder
import android.os.Looper
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import java.net.HttpURLConnection
import java.net.URI
import java.net.URL
import java.nio.charset.StandardCharsets
import java.util.concurrent.Executors

/** Seguimiento explícito de un viaje activo. No persiste coordenadas ni tokens JWT en disco. */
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

    private fun hasLocationPermission(): Boolean {
        val fine = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        val coarse = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
        return fine || coarse
    }

    private fun isValidHttpsApi(url: String): Boolean {
        return try {
            val uri = URI(url)
            uri.scheme.equals("https", ignoreCase = true) &&
                !uri.host.isNullOrBlank() &&
                uri.userInfo == null &&
                !uri.host.contains(".invalid", ignoreCase = true)
        } catch (_: Exception) {
            false
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopTracking()
            stopSelf()
            return START_NOT_STICKY
        }
        val nextRideId = intent?.getStringExtra(EXTRA_RIDE_ID).orEmpty()
        val nextToken = intent?.getStringExtra(EXTRA_TOKEN).orEmpty()
        val nextApiBase = intent?.getStringExtra(EXTRA_API_BASE).orEmpty().trimEnd('/')

        if (
            !hasLocationPermission() ||
            !nextRideId.matches(Regex("[0-9a-fA-F-]{36}")) ||
            nextToken.isBlank() ||
            !isValidHttpsApi(nextApiBase)
        ) {
            stopTracking()
            stopSelf()
            return START_NOT_STICKY
        }

        rideId = nextRideId
        token = nextToken
        apiBase = nextApiBase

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
            stopTracking()
            stopSelf()
            return START_NOT_STICKY
        }

        try {
            locationManager.removeUpdates(this)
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
        // START_NOT_STICKY evita que el sistema operativo conserve el Intent con el JWT en caché tras cerrar el viaje
        return START_NOT_STICKY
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
                // La siguiente lectura GPS reintentará sin almacenar cola local de ubicaciones.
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
        } catch (_: Exception) {
        }
        token = ""
        rideId = ""
        apiBase = ""
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE)
        } else {
            @Suppress("DEPRECATION")
            stopForeground(true)
        }
    }

    private fun createChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Seguimiento de viaje RUTA",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                lockscreenVisibility = NotificationCompat.VISIBILITY_PRIVATE
            }
            getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
        }
    }

    private fun notification(): Notification {
        val openIntent = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_launcher)
            .setContentTitle("RUTA · Viaje activo")
            .setContentText("Compartiendo ubicación en tiempo real durante el servicio.")
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setContentIntent(openIntent)
            .setOngoing(true)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .build()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onTaskRemoved(rootIntent: Intent?) {
        stopTracking()
        stopSelf()
        super.onTaskRemoved(rootIntent)
    }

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
