# Preservar puentes JavascriptInterface expuestos de forma controlada al WebView HTTPS de RUTA
-keepattributes JavascriptInterface
-keepclassmembers class mx.ruta.movilidad.** {
    @android.webkit.JavascriptInterface <methods>;
}
-keep class mx.ruta.movilidad.RutaNativeBridge { *; }
-keep class mx.ruta.movilidad.MainActivity$RutaCameraBridge { *; }
-keep class mx.ruta.movilidad.RutaFirebaseMessagingService { *; }
-keep class mx.ruta.movilidad.RutaLocationService { *; }

# Evitar filtración de trazas de depuración o verbosas en compilaciones Release
-assumenosideeffects class android.util.Log {
    public static int v(...);
    public static int d(...);
}
