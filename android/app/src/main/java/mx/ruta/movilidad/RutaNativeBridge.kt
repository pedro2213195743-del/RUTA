package mx.ruta.movilidad

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.location.Address
import android.location.Geocoder
import android.os.Build
import android.webkit.JavascriptInterface
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URI
import java.net.URL
import java.nio.charset.StandardCharsets
import java.util.Locale
import java.util.concurrent.Callable
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread
import kotlin.math.abs

/** API nativa expuesta exclusivamente al origen HTTPS verificado del APK o del dominio oficial RUTA. */
class RutaNativeBridge(
    private val context: Context,
    private val defaultApiBase: String,
    private val isTrustedCaller: () -> Boolean = { true },
    private val onSetPrivacyScreen: (Boolean) -> Unit = {},
    private val onEnsureBackground: () -> Unit = {},
    private val onEvalJs: (String) -> Unit = {}
) {
    private val prefs = context.getSharedPreferences("ruta_config", Context.MODE_PRIVATE)
    private val pushPrefs = context.getSharedPreferences("ruta_push", Context.MODE_PRIVATE)
    private val profilePrefs = context.getSharedPreferences("ruta_profile", Context.MODE_PRIVATE)
    private val vaultPrefs = context.getSharedPreferences("ruta_permanent_vault", Context.MODE_PRIVATE)
    private val mapsLocale = Locale("es", "MX")
    private val geoPool = Executors.newFixedThreadPool(4)
    private val geoCache = ConcurrentHashMap<String, JSONObject>()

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

    private fun isMexicoCoord(lat: Double, lng: Double): Boolean {
        return !lat.isNaN() && !lng.isNaN() &&
            lat in 14.0..33.5 &&
            lng in -118.6..-86.0
    }

    private fun cleanCityName(raw: String?): String {
        val c = raw?.trim().orEmpty()
        if (c.isEmpty()) return ""
        return c
            .replace(Regex("^Heroica Puebla de Zaragoza$", RegexOption.IGNORE_CASE), "Puebla")
            .replace(Regex("^Puebla de Zaragoza$", RegexOption.IGNORE_CASE), "Puebla")
            .replace(Regex("^Municipio de\\s+", RegexOption.IGNORE_CASE), "")
            .trim()
    }

    private fun formatColoniaLabel(raw: String?): String {
        val c = raw?.trim().orEmpty()
        if (c.isEmpty()) return ""
        val hasPrefix = Regex(
            "^(col\\.?|colonia|fracc\\.?|fraccionamiento|unidad|u\\.?\\s*h\\.?|barrio|residencial|parque|lomas|geovillas|jardines|bosques|villas|rinconada|infonavit|fovissste)\\b",
            RegexOption.IGNORE_CASE
        ).containsMatchIn(c)
        return if (hasPrefix) c else "Col. $c"
    }

    private fun isPlusCodeOrCoord(text: String): Boolean {
        val t = text.trim()
        if (t.isEmpty()) return true
        if (Regex("^[23456789CFGHJMPQRVWX]{4,8}\\+[23456789CFGHJMPQRVWX]{2,4}\\b", RegexOption.IGNORE_CASE).containsMatchIn(t)) {
            return true
        }
        return Regex("^-?\\d+\\.\\d+\\s*,\\s*-?\\d+\\.\\d+$").matches(t)
    }

    private fun parseAddressFields(addresses: List<Address>, fallbackLat: Double, fallbackLng: Double): JSONObject {
        var street = ""
        var colonia = ""
        var city = ""
        var state = ""
        var postalCode = ""
        var featureTitle = ""
        val lines = mutableListOf<String>()

        for (addr in addresses) {
            val line0 = runCatching { addr.getAddressLine(0)?.trim().orEmpty() }.getOrDefault("")
            if (line0.isNotEmpty()) lines.add(line0)

            if (colonia.isEmpty()) {
                val subLoc = addr.subLocality?.trim().orEmpty()
                if (subLoc.isNotEmpty() && !subLoc.equals("México", ignoreCase = true) && !isPlusCodeOrCoord(subLoc)) {
                    colonia = subLoc
                }
            }
            if (street.isEmpty()) {
                val road = addr.thoroughfare?.trim().orEmpty()
                val num = addr.subThoroughfare?.trim().orEmpty()
                if (
                    road.isNotEmpty() &&
                    !road.equals("Unnamed Road", ignoreCase = true) &&
                    !road.contains("sin nombre", ignoreCase = true) &&
                    !isPlusCodeOrCoord(road)
                ) {
                    street = if (num.isNotEmpty() && !road.contains(num)) "$road $num" else road
                }
            }
            if (city.isEmpty()) {
                val loc = cleanCityName(addr.locality ?: addr.subAdminArea)
                if (loc.isNotEmpty()) city = loc
            }
            if (state.isEmpty()) {
                val adm = addr.adminArea?.trim().orEmpty()
                if (adm.isNotEmpty()) state = adm
            }
            if (postalCode.isEmpty()) {
                val cp = addr.postalCode?.trim().orEmpty()
                if (cp.matches(Regex("\\d{5}"))) postalCode = cp
            }
            if (featureTitle.isEmpty()) {
                val feat = addr.featureName?.trim().orEmpty()
                if (
                    feat.isNotEmpty() &&
                    !feat.matches(Regex("^\\d+[A-Za-z-]*$")) &&
                    !isPlusCodeOrCoord(feat) &&
                    !feat.equals(addr.postalCode, ignoreCase = true)
                ) {
                    featureTitle = feat
                }
            }
        }

        for (line in lines) {
            if (postalCode.isEmpty()) {
                val m = Regex("\\b(\\d{5})\\b").find(line)
                if (m != null) postalCode = m.groupValues[1]
            }
            if (colonia.isEmpty()) {
                val parts = line.split(",").map { it.trim() }.filter { it.isNotEmpty() }
                val cpIdx = parts.indexOfFirst { Regex("\\b\\d{5}\\b").containsMatchIn(it) }
                if (cpIdx >= 1) {
                    val candidate = parts[cpIdx - 1]
                    if (
                        candidate.isNotEmpty() &&
                        !isPlusCodeOrCoord(candidate) &&
                        !candidate.equals(street, ignoreCase = true) &&
                        !candidate.equals(city, ignoreCase = true) &&
                        !candidate.matches(Regex("^\\d+$"))
                    ) {
                        colonia = candidate
                    }
                }
                if (street.isEmpty() && cpIdx >= 2) {
                    val stCand = parts[0]
                    if (!isPlusCodeOrCoord(stCand) && !stCand.equals(colonia, ignoreCase = true)) {
                        street = stCand
                    }
                }
            }
        }

        val colFormatted = formatColoniaLabel(colonia)
        val parts = mutableListOf<String>()
        if (street.isNotEmpty()) parts.add(street)
        if (colFormatted.isNotEmpty() && (street.isEmpty() || !street.lowercase().contains(colonia.lowercase()))) {
            parts.add(colFormatted)
        }
        if (city.isNotEmpty()) parts.add(city)
        if (state.isNotEmpty() && !state.equals(city, ignoreCase = true)) parts.add(state)
        if (postalCode.isNotEmpty()) parts.add("C.P. $postalCode")

        val formattedLabel = if (parts.isNotEmpty()) {
            parts.joinToString(", ")
        } else {
            lines.firstOrNull().orEmpty()
        }

        return JSONObject()
            .put("ok", formattedLabel.isNotEmpty())
            .put("feature", featureTitle)
            .put("street", street)
            .put("colonia", colonia)
            .put("coloniaLabel", colFormatted)
            .put("city", city)
            .put("state", state)
            .put("postalCode", postalCode)
            .put("label", formattedLabel)
            .put("lat", fallbackLat)
            .put("lng", fallbackLng)
    }

    @Suppress("DEPRECATION")
    private fun resolveGoogleMapsPoint(lat: Double, lng: Double): JSONObject? {
        if (!isMexicoCoord(lat, lng) || !Geocoder.isPresent()) return null
        val key = String.format(Locale.US, "%.4f,%.4f", lat, lng)
        geoCache[key]?.let { return it }

        return try {
            val geocoder = Geocoder(context, mapsLocale)
            val list = geocoder.getFromLocation(lat, lng, 5).orEmpty()
            if (list.isEmpty()) return null
            val parsed = parseAddressFields(list, lat, lng)
            if (parsed.optBoolean("ok", false)) {
                if (geoCache.size > 2500) geoCache.clear()
                geoCache[key] = parsed
                parsed
            } else {
                null
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun buildPlaceAddress(
        mainName: String,
        street: String,
        colonia: String,
        city: String,
        state: String,
        postalCode: String
    ): Pair<String, String> {
        val cleanMain = mainName.trim().ifEmpty { "Ubicación" }
        val mainLow = cleanMain.lowercase(mapsLocale)
        val colLabel = formatColoniaLabel(colonia)
        val secParts = mutableListOf<String>()

        if (street.isNotBlank() && !mainLow.contains(street.lowercase(mapsLocale))) {
            secParts.add(street.trim())
        }
        if (colLabel.isNotBlank() && !mainLow.contains(colonia.trim().lowercase(mapsLocale))) {
            secParts.add(colLabel)
        }
        if (city.isNotBlank() && !mainLow.contains(city.lowercase(mapsLocale))) {
            secParts.add(city)
        }
        if (state.isNotBlank() && !state.equals(city, ignoreCase = true) && !mainLow.contains(state.lowercase(mapsLocale))) {
            secParts.add(state)
        }
        if (postalCode.isNotBlank()) {
            secParts.add("C.P. $postalCode")
        }

        val secondary = secParts.joinToString(", ")
        val full = if (secondary.isNotEmpty()) "$cleanMain, $secondary" else cleanMain
        return Pair(secondary.ifEmpty { full }, full)
    }

    private fun deliverMapsCallback(reqId: String, payload: JSONObject) {
        val idArg = JSONObject.quote(reqId)
        val jsonArg = JSONObject.quote(payload.toString())
        onEvalJs("window.__onRutaMapsCallback && window.__onRutaMapsCallback($idArg, $jsonArg);")
    }

    @JavascriptInterface
    fun mapsReverseAsync(reqId: String, lat: Double, lng: Double): Boolean {
        if (!isTrustedCaller() || reqId.isBlank() || !isMexicoCoord(lat, lng)) return false
        geoPool.execute {
            val resolved = resolveGoogleMapsPoint(lat, lng)
            deliverMapsCallback(reqId, resolved ?: JSONObject().put("ok", false))
        }
        return true
    }

    @Suppress("DEPRECATION")
    @JavascriptInterface
    fun mapsSearchAsync(reqId: String, query: String, biasLat: Double, biasLng: Double): Boolean {
        if (!isTrustedCaller() || reqId.isBlank()) return false
        val q = query.trim()
        if (q.length < 2 || !Geocoder.isPresent()) return false

        val cLat = if (isMexicoCoord(biasLat, biasLng)) biasLat else 18.9692
        val cLng = if (isMexicoCoord(biasLat, biasLng)) biasLng else -98.2481

        geoPool.execute {
            try {
                val nearFuture = geoPool.submit(
                    Callable {
                        runCatching {
                            Geocoder(context, mapsLocale).getFromLocationName(
                                q,
                                8,
                                (cLat - 0.08).coerceAtLeast(14.0),
                                (cLng - 0.08).coerceAtLeast(-118.6),
                                (cLat + 0.08).coerceAtMost(33.5),
                                (cLng + 0.08).coerceAtMost(-86.0)
                            ).orEmpty()
                        }.getOrDefault(emptyList())
                    }
                )
                val localFuture = geoPool.submit(
                    Callable {
                        runCatching {
                            Geocoder(context, mapsLocale).getFromLocationName(
                                q,
                                8,
                                (cLat - 0.32).coerceAtLeast(14.0),
                                (cLng - 0.32).coerceAtLeast(-118.6),
                                (cLat + 0.32).coerceAtMost(33.5),
                                (cLng + 0.32).coerceAtMost(-86.0)
                            ).orEmpty()
                        }.getOrDefault(emptyList())
                    }
                )
                val nationalFuture = geoPool.submit(
                    Callable {
                        runCatching {
                            Geocoder(context, mapsLocale).getFromLocationName(
                                "$q, México",
                                6,
                                14.0,
                                -118.6,
                                33.5,
                                -86.0
                            ).orEmpty()
                        }.getOrDefault(emptyList())
                    }
                )

                val localHits = runCatching { localFuture.get(1900, TimeUnit.MILLISECONDS) }.getOrDefault(emptyList())
                val nationalHits = runCatching { nationalFuture.get(1900, TimeUnit.MILLISECONDS) }.getOrDefault(emptyList())

                val mergedRaw = mutableListOf<Address>()
                val nearHits = runCatching { nearFuture.get(1900, TimeUnit.MILLISECONDS) }.getOrDefault(emptyList())
                val sortedCandidates = (nearHits + localHits + nationalHits)
                    .filter { it.hasLatitude() && it.hasLongitude() && isMexicoCoord(it.latitude, it.longitude) }
                    .sortedBy { (it.latitude - cLat) * (it.latitude - cLat) + (it.longitude - cLng) * (it.longitude - cLng) }

                for (cand in sortedCandidates) {
                    if (!cand.hasLatitude() || !cand.hasLongitude()) continue
                    val y = cand.latitude
                    val x = cand.longitude
                    if (!isMexicoCoord(y, x)) continue
                    val dup = mergedRaw.any { prev ->
                        abs(prev.latitude - y) < 0.00025 && abs(prev.longitude - x) < 0.00025
                    }
                    if (!dup) {
                        mergedRaw.add(cand)
                        if (mergedRaw.size >= 8) break
                    }
                }

                val placesArr = JSONArray()
                val enrichTasks = mergedRaw.map { addr ->
                    Callable {
                        val y = addr.latitude
                        val x = addr.longitude
                        val initial = parseAddressFields(listOf(addr), y, x)
                        val enriched = if (
                            initial.optString("colonia").isBlank() ||
                            initial.optString("postalCode").isBlank()
                        ) {
                            resolveGoogleMapsPoint(y, x)
                        } else {
                            null
                        }
                        val street = initial.optString("street").ifBlank { enriched?.optString("street").orEmpty() }
                        val colonia = initial.optString("colonia").ifBlank { enriched?.optString("colonia").orEmpty() }
                        val city = initial.optString("city").ifBlank { enriched?.optString("city").orEmpty() }
                        val state = initial.optString("state").ifBlank { enriched?.optString("state").orEmpty() }
                        val cp = initial.optString("postalCode").ifBlank { enriched?.optString("postalCode").orEmpty() }
                        val feat = initial.optString("feature")

                        val mainName = when {
                            feat.isNotBlank() && !feat.equals(street, ignoreCase = true) -> feat
                            street.isNotBlank() -> street
                            colonia.isNotBlank() -> formatColoniaLabel(colonia)
                            else -> q
                        }
                        val (secondary, fullAddr) = buildPlaceAddress(mainName, street, colonia, city, state, cp)
                        JSONObject()
                            .put("placeId", String.format(Locale.US, "gmaps_%.6f_%.6f", y, x))
                            .put("name", mainName)
                            .put("street", street)
                            .put("colonia", colonia)
                            .put("secondaryText", secondary)
                            .put("address", fullAddr)
                            .put("lat", y)
                            .put("lng", x)
                    }
                }

                val futures = enrichTasks.map { geoPool.submit(it) }
                futures.forEach { fut ->
                    val obj = runCatching { fut.get(1600, TimeUnit.MILLISECONDS) }.getOrNull()
                    if (obj != null) placesArr.put(obj)
                }

                deliverMapsCallback(reqId, JSONObject().put("ok", true).put("places", placesArr))
            } catch (_: Exception) {
                deliverMapsCallback(reqId, JSONObject().put("ok", false).put("places", JSONArray()))
            }
        }
        return true
    }

    @JavascriptInterface
    fun mapsEnrichAsync(reqId: String, itemsJson: String): Boolean {
        if (!isTrustedCaller() || reqId.isBlank() || itemsJson.isBlank()) return false
        if (!Geocoder.isPresent()) return false

        geoPool.execute {
            try {
                val inputArr = JSONArray(itemsJson)
                val count = inputArr.length().coerceAtMost(8)
                val tasks = (0 until count).map { idx ->
                    val item = inputArr.getJSONObject(idx)
                    Callable {
                        val y = item.optDouble("lat", Double.NaN)
                        val x = item.optDouble("lng", Double.NaN)
                        val rev = if (isMexicoCoord(y, x)) resolveGoogleMapsPoint(y, x) else null
                        if (rev != null && rev.optString("colonia").isNotBlank()) {
                            val name = item.optString("name", "Ubicación")
                            val gStreet = rev.optString("street")
                            val gCol = rev.optString("colonia")
                            val gCity = rev.optString("city")
                            val gState = rev.optString("state")
                            val gCp = rev.optString("postalCode")
                            val (secondary, fullAddr) = buildPlaceAddress(name, gStreet, gCol, gCity, gState, gCp)
                            JSONObject(item.toString())
                                .put("colonia", gCol)
                                .put("street", gStreet)
                                .put("postalCode", gCp)
                                .put("secondaryText", secondary)
                                .put("address", fullAddr)
                        } else {
                            item
                        }
                    }
                }
                val outArr = JSONArray()
                val futs = tasks.map { geoPool.submit(it) }
                for (i in 0 until count) {
                    val enriched = runCatching { futs[i].get(1600, TimeUnit.MILLISECONDS) }
                        .getOrDefault(inputArr.getJSONObject(i))
                    outArr.put(enriched)
                }
                deliverMapsCallback(reqId, JSONObject().put("ok", true).put("items", outArr))
            } catch (_: Exception) {
                deliverMapsCallback(reqId, JSONObject().put("ok", false))
            }
        }
        return true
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
    fun savePermanentVault(valStr: String): Boolean {
        if (!isTrustedCaller()) return false
        val clean = valStr.trim()
        if (clean.isEmpty()) {
            vaultPrefs.edit().remove("saved_vault_v1").apply()
        } else {
            vaultPrefs.edit().putString("saved_vault_v1", clean).apply()
            onEnsureBackground()
        }
        return true
    }

    @JavascriptInterface
    fun readPermanentVault(): String {
        if (!isTrustedCaller()) return ""
        return vaultPrefs.getString("saved_vault_v1", "")?.trim().orEmpty()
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
