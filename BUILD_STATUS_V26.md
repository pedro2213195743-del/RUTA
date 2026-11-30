# Estado de construcción — RUTA v26.0

- [x] Endurecimiento asíncrono Express 4 (`asyncHandler`), validación UUID y apagado limpio.
- [x] Límite antifuerza bruta en verificación OTP (`migrations/017_otp_verify_limits_and_housekeeping.sql`).
- [x] Recuperación de viaje activo de pasajero desde servidor y bloqueo de solicitudes duplicadas.
- [x] Interfaz React v26 sin `window.prompt`/`window.confirm`, con barra de sesión/salida, teléfono `+52` flexible, trazo SVG de polilínea y bitácora en expediente administrativo.
- [x] Correcciones críticas Android SDK 35 (`Theme.AppCompat`, `setGeolocationEnabled(true)`, `FOREGROUND_SERVICE_TYPE_LOCATION`, `OnBackPressedDispatcher` y `google-services` condicional).
- [x] Cabeceras de seguridad y caché en `netlify.toml` y `web/nginx.conf` (`client_max_body_size 12m`).
- [x] Validación real ejecutada y aprobada al 100 % en GitHub Actions (`RUTA CI #5`):
  - `API TypeScript build & unit tests`: Exitoso (`28s`)
  - `Web TypeScript and Vite build`: Exitoso (`23s`)
  - `PostgreSQL 16 migrations, SQL invariants & API E2E`: Exitoso (`55s`, migraciones `000`–`017`, suites `v20`–`v26` y prueba HTTP E2E completa)
  - `Android Kotlin & Gradle debug APK build`: Exitoso (`1m 21s`, artefacto `RUTA-Android-v26-debug-apk` de `3.67 MB`)
