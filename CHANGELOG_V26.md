# Cambios RUTA v26.0 — Endurecimiento integral, UX sin bloqueos y CI/E2E completo

## Backend (`src/`)
- **Seguridad asíncrona en Express 4 (`src/http.ts`, `src/app.ts`)**: se envuelven todos los controladores asíncronos con `asyncHandler` y validación previa de parámetros UUID (`requireUuidParams`), evitando promesas rechazadas no capturadas o errores `22P02` (`500`) ante identificadores malformados.
- **Protección antifuerza bruta en verificación OTP (`migrations/017_otp_verify_limits_and_housekeeping.sql`, `src/twilio.ts`)**: se añade `otp_verify_events` para limitar intentos fallidos de verificación SMS (máximo 5 fallos por teléfono o 15 por IP cada 15 minutos) tanto en `/api/auth/otp/verify` como en `/api/signup/*/verify`.
- **Timeouts y eficiencia de pool PostgreSQL**: llamadas a Twilio Verify y Google Maps Places/Routes incorporan `AbortSignal.timeout(10_000)`. En registro público (`/signup/*/verify`), la verificación con Twilio ocurre antes de abrir la transacción PostgreSQL para no retener conexiones del pool.
- **Control de viajes activos por pasajero**: `POST /api/rides` serializa por pasajero con `pg_advisory_xact_lock`, impide crear solicitudes duplicadas mientras exista un viaje activo (respondiendo `409` con `activeRideId`), limpia cotizaciones vencidas y habilita `GET /api/passenger/rides/active` para recuperar el viaje activo en cualquier sesión o dispositivo.
- **Consistencia administrativa (`src/routes/adminDrivers.ts`)**:
  - `GET /dashboard/summary` calcula `completed_today` y `cancelled_today` usando el huso `America/Mexico_City`.
  - `GET /applications` y `GET /applications/:id` incluyen `full_name` e historial `driver_approval_history` para cotejar la INE sin exponer teléfonos ni chats.
  - `POST /documents/:documentId/verify` evalúa el conjunto documental de la solicitud para no sobreescribir `correction_required` cuando el otro lado de la INE aún requiere corrección.
- **Salud y apagado limpio**: se exponen `/health`, `/api/health` y `/api/health/ready` (con verificación SQL) y cierre ordenado en `SIGTERM`/`SIGINT`.
- **Mantenimiento operativo (`ruta_purge_expired_operational_data()`)**: rutina PL/pgSQL unificada que depura ubicaciones GPS vencidas, cotizaciones caducadas, eventos OTP de más de 7 días y enlaces compartidos expirados.

## Frontend Web (`web/`) y Despliegue (`netlify.toml`, `web/nginx.conf`)
- **Gestión de sesión y cierre de sesión visible**: barra superior con insignia de rol (`Pasajero`, `Conductor`, `Administrador`), botón permanente **Salir**, limpieza integral de estado en memoria/`sessionStorage` y cierre automático ante respuestas HTTP `401` (revocación inmediata v15).
- **Eliminación total de `window.prompt` y `window.confirm`**: sustituidos por modales accesibles en pantalla para confirmación SOS (con enlace directo `tel:911`), reporte de incidentes, seguimiento administrativo y medidas disciplinarias.
- **Experiencia de pasajero**: entrada telefónica flexible (acepta 10 dígitos mexicanos o `+52`), formato legible de duración (`min` / `h`) y previsualización vectorial SVG de la polilínea real cotizada.
- **Cabeceras y proxy**: `netlify.toml` y `web/nginx.conf` agregan cabeceras de seguridad (`X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`), caché inmutable en `/assets/*` y `client_max_body_size 12m` en Nginx para cargas de INE de hasta 10 MB.

## Android (`android/`)
- **Compatibilidad Android 14/15 (`targetSdk = 35`)**: `RutaLocationService` pasa `ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION` en `startForeground` (API 29+), evitando `MissingForegroundServiceTypeException`.
- **Tema AppCompat y navegación**: se corrige `AndroidManifest.xml` a `Theme.AppCompat.Light.NoActionBar` con icono vectorial `@drawable/ic_launcher` y se migra `MainActivity` a `OnBackPressedDispatcher`.
- **Compilación limpia sin secretos en Git**: el plugin `com.google.gms.google-services` se aplica automáticamente si existe `app/google-services.json`, y `RutaNativeBridge` verifica `FirebaseApp.getApps(context)` antes de registrar tokens FCM.

## Pruebas y CI (`.github/workflows/ci.yml`)
- Pruebas unitarias y de seguridad (`npm test` -> `tests/domain-and-security.test.mjs`).
- Ejecución completa en GitHub Actions de las migraciones `000`–`017`, las 6 suites SQL (`v20`–`v26`), la suite E2E HTTP contra PostgreSQL 16 (`npm run test:api-pg`) y la compilación del APK de depuración Android (`gradle assembleDebug`).
