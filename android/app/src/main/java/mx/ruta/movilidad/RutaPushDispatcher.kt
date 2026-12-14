package mx.ruta.movilidad

import java.util.concurrent.CopyOnWriteArraySet

/** Bus interno en memoria de proceso para despertar inmediatamente al WebView cuando llega un evento FCM. */
object RutaPushDispatcher {
    fun interface Listener {
        fun onPushEvent(event: String, rideId: String?)
    }

    private val listeners = CopyOnWriteArraySet<Listener>()

    fun register(listener: Listener) {
        listeners.add(listener)
    }

    fun unregister(listener: Listener) {
        listeners.remove(listener)
    }

    fun dispatch(event: String, rideId: String?) {
        for (listener in listeners) {
            runCatching { listener.onPushEvent(event, rideId) }
        }
    }
}
