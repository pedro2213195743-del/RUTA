# Estado de construcción — RUTA v26.0

- [x] Endurecimiento asíncrono Express 4 (`asyncHandler`), validación UUID y apagado limpio.
- [x] Límite antifuerza bruta en verificación OTP (`migrations/017_otp_verify_limits_and_housekeeping.sql`).
- [x] Recuperación de viaje activo de pasajero desde servidor y bloqueo de solicitudes duplicadas.
- [x] Interfaz React v26 sin `window.prompt`/`window.confirm`, con barra de sesión/salida, teléfono `+52` flexible, trazo SVG de polilínea y bitácora en expediente administrativo.
- [x] Correcciones críticas Android SDK 35 (`Theme.AppCompat`, `FOREGROUND_SERVICE_TYPE_LOCATION`, `OnBackPressedDispatcher` y `google-services` condicional).
- [x] Cabeceras de seguridad y caché en `netlify.toml` y `web/nginx.conf` (`client_max_body_size 12m`).
- [x] Suite automatizada `npm test`, `npm run test:api-pg`, migraciones `000`–`017` y pipeline GitHub Actions CI de 4 jobs (API, Web, PostgreSQL 16 E2E y Android APK).
