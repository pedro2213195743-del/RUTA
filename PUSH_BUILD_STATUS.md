# Estado de integración push v6

Implementado en código:
- Registro y baja de tokens FCM asociados a la cuenta autenticada.
- Envío backend mediante Firebase Admin SDK, con limpieza de tokens inválidos.
- Eventos: nuevo viaje, aceptación, inicio, finalización y cancelación.
- Servicio Android FirebaseMessagingService y canal de notificaciones.
- Solicitud de permiso POST_NOTIFICATIONS en Android 13+.
- Registro del token desde la sesión web embebida en la app nativa.

Pendiente de configuración externa:
- `android/app/google-services.json` del proyecto Firebase.
- `FIREBASE_SERVICE_ACCOUNT_JSON` en el servidor.
- Ejecutar migración `005_push_devices.sql`.
- Probar envío real en dispositivos Android.

Validación de este paquete:
- JSON de package y XML Android Manifest: válidos.
- ZIP: se verificará al empaquetar.
- `npm install` agotó el tiempo disponible; por tanto no se certifica build TypeScript.
- No se encontró Gradle instalado; no se generó APK.
