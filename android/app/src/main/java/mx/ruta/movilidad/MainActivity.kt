package mx.ruta.movilidad

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Color
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import android.webkit.CookieManager
import android.provider.MediaStore
import android.util.Base64
import android.view.WindowManager
import android.webkit.GeolocationPermissions
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject
import java.io.ByteArrayOutputStream

class MainActivity : AppCompatActivity() {
    private lateinit var webView: WebView
    private var fileCallback: ValueCallback<Array<Uri>>? = null
    private var pendingGeoOrigin: String? = null
    private var pendingGeoCallback: GeolocationPermissions.Callback? = null
    private var pendingWebCameraReq: PermissionRequest? = null
    private var pendingNativeCameraFront: Boolean? = null
    private var locationManager: LocationManager? = null

    @Volatile
    private var currentMainFrameTrusted: Boolean = true

    private val nativeLocationListener = LocationListener { location ->
        pushLocationToWeb(location)
    }

    private val pushEventListener = RutaPushDispatcher.Listener { event, rideId ->
        if (!::webView.isInitialized || !currentMainFrameTrusted) return@Listener
        val evArg = JSONObject.quote(event)
        val rideArg = if (rideId != null) JSONObject.quote(rideId) else "null"
        val js = "window.__onRutaPushEvent && window.__onRutaPushEvent($evArg, $rideArg);"
        webView.post { webView.evaluateJavascript(js, null) }
    }

    private val startupPermissions = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { result ->
        val granted = result[Manifest.permission.ACCESS_FINE_LOCATION] == true ||
            result[Manifest.permission.ACCESS_COARSE_LOCATION] == true
        pendingGeoCallback?.invoke(pendingGeoOrigin, granted, false)
        pendingGeoCallback = null
        pendingGeoOrigin = null
        if (granted) {
            startNativeLocationUpdates()
        }
    }

    private val cameraPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        val req = pendingWebCameraReq
        pendingWebCameraReq = null
        val nativeFront = pendingNativeCameraFront
        pendingNativeCameraFront = null
        if (granted) {
            req?.grant(arrayOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE))
            if (nativeFront != null) {
                launchHardwareCameraOnly(nativeFront)
            }
        } else {
            req?.deny()
            if (nativeFront != null) {
                pushNativeCameraResult(null, "Permiso de cámara denegado")
            }
        }
    }

    private val hardwareCameraLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode != Activity.RESULT_OK) {
            pushNativeCameraResult(null, "Captura cancelada")
            return@registerForActivityResult
        }
        val bmp = if (Build.VERSION.SDK_INT >= 33) {
            result.data?.extras?.getParcelable("data", Bitmap::class.java)
        } else {
            @Suppress("DEPRECATION")
            result.data?.extras?.get("data") as? Bitmap
        }
        if (bmp == null) {
            pushNativeCameraResult(null, "No se recibió imagen de la cámara")
            return@registerForActivityResult
        }
        val out = ByteArrayOutputStream()
        bmp.compress(Bitmap.CompressFormat.JPEG, 86, out)
        val b64 = "data:image/jpeg;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
        pushNativeCameraResult(b64, null)
    }

    private fun saveBitmapToContentUri(bmp: Bitmap): Uri? {
        return try {
            val values = ContentValues().apply {
                put(MediaStore.Images.Media.DISPLAY_NAME, "chofi_capture_${System.currentTimeMillis()}.jpg")
                put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg")
            }
            val uri = contentResolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values)
            if (uri != null) {
                contentResolver.openOutputStream(uri)?.use { os ->
                    bmp.compress(Bitmap.CompressFormat.JPEG, 88, os)
                }
            }
            uri
        } catch (_: Exception) {
            null
        }
    }

    private val filePicker = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode != Activity.RESULT_OK) {
            fileCallback?.onReceiveValue(null)
            fileCallback = null
            return@registerForActivityResult
        }
        val data = result.data
        val bmp = if (Build.VERSION.SDK_INT >= 33) {
            data?.extras?.getParcelable("data", Bitmap::class.java)
        } else {
            @Suppress("DEPRECATION")
            data?.extras?.get("data") as? Bitmap
        }
        val uris = when {
            data?.clipData != null -> Array(data.clipData!!.itemCount) { i ->
                data.clipData!!.getItemAt(i).uri
            }
            data?.data != null -> arrayOf(data.data!!)
            bmp != null -> {
                val saved = saveBitmapToContentUri(bmp)
                if (saved != null) arrayOf(saved) else null
            }
            else -> null
        }
        fileCallback?.onReceiveValue(uris)
        fileCallback = null
    }

    internal fun isTrustedWebOrigin(rawUrl: String?): Boolean {
        if (rawUrl.isNullOrBlank()) return false
        val uri = runCatching { Uri.parse(rawUrl) }.getOrNull() ?: return false
        if (uri.scheme?.lowercase() != "https") return false
        if (uri.host == WebViewAssetLoader.DEFAULT_DOMAIN) return true
        val configuredWeb = BuildConfig.RUTA_WEB_URL
        if (!configuredWeb.contains(".invalid")) {
            val baseHost = runCatching { Uri.parse(configuredWeb).host }.getOrNull()
            if (!baseHost.isNullOrBlank() && uri.host.equals(baseHost, ignoreCase = true)) {
                return true
            }
        }
        return false
    }

    private fun applyPrivacyScreen(enabled: Boolean) {
        runOnUiThread {
            if (enabled) {
                window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
            } else {
                window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
            }
        }
    }

    private fun launchHardwareCameraOnly(front: Boolean) {
        try {
            val intent = Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
                if (front) {
                    putExtra("android.intent.extras.CAMERA_FACING", 1)
                    putExtra("android.intent.extras.LENS_FACING_FRONT", 1)
                    putExtra("android.intent.extra.USE_FRONT_CAMERA", true)
                }
            }
            hardwareCameraLauncher.launch(intent)
        } catch (_: Exception) {
            pushNativeCameraResult(null, "Cámara no disponible en este dispositivo")
        }
    }

    private fun pushNativeCameraResult(dataUrl: String?, error: String?) {
        if (!::webView.isInitialized) return
        val dArg = if (dataUrl != null) JSONObject.quote(dataUrl) else "null"
        val eArg = if (error != null) JSONObject.quote(error) else "null"
        val js = "window.__onRutaNativeCamera && window.__onRutaNativeCamera($dArg, $eArg);"
        webView.post { webView.evaluateJavascript(js, null) }
    }

    inner class RutaCameraBridge {
        @JavascriptInterface
        fun captureLiveOnly(front: Boolean): Boolean {
            if (!currentMainFrameTrusted) return false
            runOnUiThread {
                if (!isTrustedWebOrigin(webView.url)) return@runOnUiThread
                if (ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                    launchHardwareCameraOnly(front)
                } else {
                    pendingNativeCameraFront = front
                    cameraPermissionLauncher.launch(Manifest.permission.CAMERA)
                }
            }
            return true
        }
    }

    private fun hasLocationPermission(): Boolean {
        val fine = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        val coarse = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
        return fine || coarse
    }

    @SuppressLint("MissingPermission")
    private fun startNativeLocationUpdates() {
        if (!hasLocationPermission()) return
        try {
            val lm = getSystemService(Context.LOCATION_SERVICE) as LocationManager
            locationManager = lm
            val lastGps = runCatching { lm.getLastKnownLocation(LocationManager.GPS_PROVIDER) }.getOrNull()
            val lastNet = runCatching { lm.getLastKnownLocation(LocationManager.NETWORK_PROVIDER) }.getOrNull()
            val best = when {
                lastGps != null && lastNet != null -> if (lastGps.time >= lastNet.time) lastGps else lastNet
                lastGps != null -> lastGps
                else -> lastNet
            }
            if (best != null) pushLocationToWeb(best)
            if (lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                lm.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 3000L, 5f, nativeLocationListener)
            }
            if (lm.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                lm.requestLocationUpdates(LocationManager.GPS_PROVIDER, 3000L, 5f, nativeLocationListener)
            }
        } catch (_: Exception) {
        }
    }

    private fun pushLocationToWeb(loc: Location) {
        if (!::webView.isInitialized || !currentMainFrameTrusted) return
        val accuracy = if (loc.hasAccuracy()) loc.accuracy else -1f
        val js = "window.__onRutaNativeLocation && window.__onRutaNativeLocation(${loc.latitude}, ${loc.longitude}, $accuracy);"
        webView.post { webView.evaluateJavascript(js, null) }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Bloquear inspección remota USB de WebView (tokens/INE) en compilaciones Release
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)

        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        val rootContainer = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#0F172A"))
        }

        webView = WebView(this)
        rootContainer.addView(
            webView,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        )
        setContentView(rootContainer)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        rootContainer.keepScreenOn = true
        webView.keepScreenOn = true

        window.statusBarColor = Color.parseColor("#0F172A")
        window.navigationBarColor = Color.parseColor("#FFFFFF")
        WindowInsetsControllerCompat(window, rootContainer).apply {
            isAppearanceLightStatusBars = false
            isAppearanceLightNavigationBars = true
        }

        // Compatibilidad completa con Android 15 (SDK 35) incluyendo barras del sistema, notch y teclado (IME)
        ViewCompat.setOnApplyWindowInsetsListener(rootContainer) { view, windowInsets ->
            val insets = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() or
                    WindowInsetsCompat.Type.displayCutout() or
                    WindowInsetsCompat.Type.ime()
            )
            view.setPadding(insets.left, insets.top, insets.right, insets.bottom)
            WindowInsetsCompat.CONSUMED
        }

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            setGeolocationEnabled(true)
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = true
            javaScriptCanOpenWindowsAutomatically = false
            setSupportMultipleWindows(false)
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            saveFormData = false
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                safeBrowsingEnabled = true
            }
        }

        val apiBase = BuildConfig.RUTA_API_BASE
        webView.addJavascriptInterface(
            RutaNativeBridge(
                context = this,
                defaultApiBase = apiBase,
                isTrustedCaller = { currentMainFrameTrusted },
                onSetPrivacyScreen = { enabled -> applyPrivacyScreen(enabled) },
                onEnsureBackground = { runOnUiThread { ensureUnrestrictedBackgroundExecution() } },
                onEvalJs = { jsCode ->
                    if (::webView.isInitialized && currentMainFrameTrusted) {
                        webView.post { webView.evaluateJavascript(jsCode, null) }
                    }
                }
            ),
            "RutaNative"
        )
        webView.addJavascriptInterface(RutaCameraBridge(), "RutaCamera")

        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest
            ): WebResourceResponse? {
                return assetLoader.shouldInterceptRequest(request.url)
            }

            override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                currentMainFrameTrusted = isTrustedWebOrigin(url)
                super.onPageStarted(view, url, favicon)
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                currentMainFrameTrusted = isTrustedWebOrigin(url)
                super.onPageFinished(view, url)
                if (currentMainFrameTrusted && hasLocationPermission()) {
                    startNativeLocationUpdates()
                }
            }

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val uri = request.url
                val scheme = uri.scheme?.lowercase().orEmpty()
                if (isTrustedWebOrigin(uri.toString())) {
                    if (request.isForMainFrame) {
                        currentMainFrameTrusted = true
                    }
                    return false
                }
                // Evitar que iframes/subframes carguen orígenes externos con acceso a JavascriptInterface
                if (!request.isForMainFrame) {
                    return true
                }
                if (
                    scheme == "https" ||
                    scheme == "tel" ||
                    scheme == "mailto" ||
                    scheme == "waze" ||
                    scheme == "geo" ||
                    scheme == "google.navigation"
                ) {
                    runCatching { startActivity(Intent(Intent.ACTION_VIEW, uri)) }
                    return true
                }
                return true
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) {
                runOnUiThread {
                    val reqOrigin = request.origin?.toString()
                    val wantsVideo = request.resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)
                    if (!wantsVideo || !isTrustedWebOrigin(reqOrigin)) {
                        request.deny()
                        return@runOnUiThread
                    }
                    if (ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                        request.grant(arrayOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE))
                    } else {
                        pendingWebCameraReq = request
                        cameraPermissionLauncher.launch(Manifest.permission.CAMERA)
                    }
                }
            }

            override fun onGeolocationPermissionsShowPrompt(
                origin: String,
                callback: GeolocationPermissions.Callback
            ) {
                if (!isTrustedWebOrigin(origin)) {
                    callback.invoke(origin, false, false)
                    return
                }
                if (hasLocationPermission()) {
                    callback.invoke(origin, true, false)
                    startNativeLocationUpdates()
                } else {
                    pendingGeoOrigin = origin
                    pendingGeoCallback = callback
                    requestNeededPermissions()
                }
            }

            override fun onShowFileChooser(
                view: WebView,
                callback: ValueCallback<Array<Uri>>,
                params: FileChooserParams
            ): Boolean {
                if (!currentMainFrameTrusted) {
                    callback.onReceiveValue(null)
                    return false
                }
                fileCallback?.onReceiveValue(null)
                fileCallback = callback
                val galleryIntent = Intent(Intent.ACTION_GET_CONTENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "image/*"
                    putExtra(Intent.EXTRA_ALLOW_MULTIPLE, false)
                }
                val chooser = Intent.createChooser(galleryIntent, "Tomar foto o elegir de galería")
                if (ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                    val camIntent = Intent(MediaStore.ACTION_IMAGE_CAPTURE)
                    chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS, arrayOf(camIntent))
                }
                return try {
                    filePicker.launch(chooser)
                    true
                } catch (_: Exception) {
                    fileCallback?.onReceiveValue(null)
                    fileCallback = null
                    false
                }
            }
        }

        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    if (::webView.isInitialized && webView.canGoBack()) {
                        webView.goBack()
                    } else {
                        isEnabled = false
                        onBackPressedDispatcher.onBackPressed()
                    }
                }
            }
        )

        val localEntryUrl = "https://${WebViewAssetLoader.DEFAULT_DOMAIN}/assets/www/index.html"
        if (BuildConfig.RUTA_WEB_URL.contains(".invalid")) {
            currentMainFrameTrusted = true
            webView.loadUrl(localEntryUrl)
        } else {
            currentMainFrameTrusted = isTrustedWebOrigin(BuildConfig.RUTA_WEB_URL)
            webView.loadUrl(BuildConfig.RUTA_WEB_URL)
        }

        RutaPushDispatcher.register(pushEventListener)
        requestNeededPermissions()
ensureUnrestrictedBackgroundExecution()
    }

private fun ensureUnrestrictedBackgroundExecution() {
runCatching {
val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
if (!pm.isIgnoringBatteryOptimizations(packageName)) {
val intent = Intent(
Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
Uri.parse("package:$packageName")
)
startActivity(intent)
}
}
runCatching {
val hasOpenProfile =
                !getSharedPreferences("ruta_profile", Context.MODE_PRIVATE)
                    .getString("open_session", "")
                    .isNullOrBlank() ||
                    !getSharedPreferences("ruta_permanent_vault", Context.MODE_PRIVATE)
                        .getString("saved_vault_v1", "")
                        .isNullOrBlank()
if (hasOpenProfile) {
ContextCompat.startForegroundService(
this,
Intent(this, RutaKeepAliveService::class.java).apply {
action = RutaKeepAliveService.ACTION_START
}
)
}
}
}

override fun onResume() {
super.onResume()
window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
if (::webView.isInitialized) {
    webView.keepScreenOn = true
webView.resumeTimers()
}
}

override fun onPause() {
super.onPause()
if (::webView.isInitialized) {
webView.resumeTimers()
}
runCatching { CookieManager.getInstance().flush() }
}

    private fun requestNeededPermissions() {
        val perms = mutableListOf<String>()
        if (!hasLocationPermission()) {
            perms.add(Manifest.permission.ACCESS_FINE_LOCATION)
            perms.add(Manifest.permission.ACCESS_COARSE_LOCATION)
        }
        if (
            Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            perms.add(Manifest.permission.POST_NOTIFICATIONS)
        }
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            perms.add(Manifest.permission.CAMERA)
        }
        if (perms.isNotEmpty()) {
            startupPermissions.launch(perms.toTypedArray())
        } else {
            startNativeLocationUpdates()
        }
    }

    override fun onDestroy() {
        RutaPushDispatcher.unregister(pushEventListener)
        runCatching { locationManager?.removeUpdates(nativeLocationListener) }
        if (::webView.isInitialized) {
            webView.destroy()
        }
        super.onDestroy()
    }
}
