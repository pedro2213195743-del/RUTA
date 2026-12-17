package mx.ruta.movilidad

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.content.ContextCompat

class RutaBootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action ?: return
        if (
            action == Intent.ACTION_BOOT_COMPLETED ||
            action == Intent.ACTION_MY_PACKAGE_REPLACED
        ) {
            val saved = context.getSharedPreferences("ruta_profile", Context.MODE_PRIVATE)
                .getString("open_session", "")
                .orEmpty()
            if (saved.isNotBlank()) {
                runCatching {
                    ContextCompat.startForegroundService(
                        context,
                        Intent(context, RutaKeepAliveService::class.java).apply {
                            this.action = RutaKeepAliveService.ACTION_START
                        }
                    )
                }
            }
        }
    }
}
