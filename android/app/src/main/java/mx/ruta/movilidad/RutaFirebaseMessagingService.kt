package mx.ruta.movilidad

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

class RutaFirebaseMessagingService : FirebaseMessagingService() {
    override fun onNewToken(token: String) {
        getSharedPreferences("ruta_push", Context.MODE_PRIVATE)
            .edit()
            .putString("fcm_token", token)
            .apply()
        RutaPushDispatcher.dispatch("fcm_token_refreshed", null)
    }

    override fun onMessageReceived(message: RemoteMessage) {
        val eventType = message.data["event"]?.take(48) ?: "ride_update"
        val rideId = message.data["rideId"]?.take(48)

        // Despertar inmediatamente la interfaz activa en MainActivity (estado del viaje o chat privado)
        RutaPushDispatcher.dispatch(eventType, rideId)

        if (
            Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            return
        }
        val channelId = "ruta_updates"
        val manager = getSystemService(NotificationManager::class.java)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                channelId,
                "Actualizaciones de RUTA",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Solicitudes, confirmaciones, cambios de estado, cancelaciones y mensajes privados"
                enableVibration(true)
                lockscreenVisibility = NotificationCompat.VISIBILITY_PRIVATE
            }
            manager.createNotificationChannel(channel)
        }
        val launchIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra("extra_push_event", eventType)
            if (!rideId.isNullOrBlank()) {
                putExtra("extra_ride_id", rideId)
            }
        }
        val reqCode = ((rideId ?: eventType).hashCode() and 0x7FFFFFFF)
        val open = PendingIntent.getActivity(
            this,
            reqCode,
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val title = message.notification?.title?.take(80) ?: "RUTA Movilidad"
        val body = message.notification?.body?.take(200) ?: "Tienes una actualización de tu viaje."

        val publicFallback = NotificationCompat.Builder(this, channelId)
            .setSmallIcon(R.drawable.ic_launcher)
            .setContentTitle("RUTA Movilidad")
            .setContentText("Abre la aplicación para ver la actualización de tu servicio.")
            .build()

        val notification = NotificationCompat.Builder(this, channelId)
            .setSmallIcon(R.drawable.ic_launcher)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPublicVersion(publicFallback)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(open)
            .build()
        manager.notify((System.currentTimeMillis() and 0x7FFFFFFF).toInt(), notification)
    }
}
