# Notificaciones push de RUTA

## Configuración obligatoria
- Firebase project con Android app `mx.ruta.movilidad`.
- `android/app/google-services.json` descargado de Firebase Console.
- Variable backend `FIREBASE_SERVICE_ACCOUNT_JSON` con el JSON de Firebase Admin SDK.
- Migración `005_push_devices.sql` aplicada.
- Permiso Android `POST_NOTIFICATIONS` concedido por el usuario en Android 13+.

No se incluyen credenciales reales. Sin estas configuraciones, el envío push no se activa.
