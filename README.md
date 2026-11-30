# RUTA — API inicial de administración de conductores

Este paquete es un **andamiaje de desarrollo**, no una plataforma desplegada ni lista para producción.

## Incluye
- Listado y detalle de solicitudes para administración.
- Enlaces temporales (60 segundos) para visualizar documentos privados.
- Carga/reemplazo de frente y reverso de INE por el propio conductor.
- Validación inicial de firma de archivo JPEG/PNG/HEIC y límite de 10 MB.
- Aprobación transaccional con bloqueo de cupo máximo de 30.
- Solicitud de corrección y rechazo con motivo e historial.
- Middleware JWT y rol `admin`.

## Requisitos previos
- Node.js 20+
- PostgreSQL
- Bucket S3 compatible privado con bloqueo de acceso público
- Proveedor de identidad que emita JWT con `sub`, `role`, `iss` y `aud`
- Migraciones propias para `users`, solicitudes, documentos, historial y capacidad de conductores

## Arranque local
1. Copiar `.env.example` a `.env` y completar valores.
2. Instalar dependencias: `npm install`.
3. Ejecutar las migraciones en orden numérico (`000` a `003`) sobre una base vacía. `000` crea la tabla mínima `users`; el alta inicial de cuentas y teléfonos se realiza de forma administrativa.
4. Ejecutar `npm run dev`.

## Rutas principales
- `GET /api/admin/drivers/applications`
- `GET /api/admin/drivers/applications/:id`
- `GET /api/admin/drivers/documents/:documentId/view`
- `POST /api/admin/drivers/documents/:documentId/verify` con `{ "decision": "approved" }` o `{ "decision": "correction_required" }`
- `POST /api/admin/drivers/applications/:id/approve`
- `POST /api/admin/drivers/applications/:id/correction` con `{ "reason": "..." }`
- `POST /api/admin/drivers/applications/:id/reject` con `{ "reason": "..." }`
- `POST /api/driver/applications/:id/documents/front` multipart `file`
- `POST /api/driver/applications/:id/documents/back` multipart `file`

## Antes de producción — obligatorio
- Adaptar y probar las tablas de identidad reales y los roles.
- Añadir verificación de documentos por un administrador (actualización de `verification_status` y bitácora).
- Completar rate limiting también para intentos de verificación OTP, antivirus/escaneo de imágenes, protección CSRF si aplica, logs de auditoría completos y alertas.
- Configurar CORS con orígenes explícitos, TLS, secretos gestionados y copias de seguridad.
- Añadir borrado seguro/retención, consentimiento y aviso de privacidad conforme a la legislación aplicable.
- Añadir pruebas automatizadas y pruebas de concurrencia para la aprobación número 30.
- Añadir transiciones de estado estrictas y bloquear todas las acciones de conductor en el backend si no está autorizado.
- No desplegar con credenciales de ejemplo ni bucket público.

La aprobación requiere que ambas filas de documentos tengan `verification_status='approved'`. Este paquete no incluye OCR ni determina automáticamente la autenticidad de una INE: la revisión es humana.


## Interfaz web integrada (carpeta `web/`)
La interfaz React/Vite consume la API:
- Panel de administración con listado, filtros, detalle, revisión de cada lado de INE, autorización, corrección y rechazo.
- Vista de conductor para cargar/reemplazar frente y reverso.
- Flujo de pasajero: alta por SMS, ubicación GPS obligatoria, búsqueda de destino, selección de ruta, tarifa y solicitud de taxi.
- Panel del conductor autorizado: lista de servicios, aceptación, inicio/finalización y envío de ubicación GPS cada 5 segundos mientras la aplicación web permanezca abierta.
- Seguimiento del pasajero por consulta periódica HTTP cada 5 segundos; solo devuelve la ubicación del conductor al pasajero.
- El token JWT se introduce en la pantalla y se conserva solo en `sessionStorage` para pruebas.
- Configura `web/.env` con `VITE_RUTA_API_URL`.
- Ejecuta `cd web && npm install && npm run dev`.

La interfaz usa el flujo OTP Twilio integrado en el backend y almacena el JWT de sesión en `sessionStorage`. Configura credenciales reales antes de probarlo.


## Inicio de sesión por SMS (OTP)
- Se integra Twilio Verify para enviar y verificar códigos SMS.
- Endpoints públicos: `POST /api/auth/otp/start` y `POST /api/auth/otp/verify`.
- El acceso de inicio de sesión se permite a números vinculados a `auth_phone_identities`; los nuevos registros de pasajero/conductor se procesan mediante `/api/signup`.
- El rol `passenger`, `driver` o `admin` se asigna en base de datos; nunca se acepta desde el formulario.
- Los JWT de acceso duran 2 horas y se firman con `AUTH_JWT_SECRET`.
- Ejecutar `migrations/002_phone_otp_auth.sql` después de `001_driver_admin.sql`.
- Configurar credenciales reales de Twilio Verify y un secreto JWT aleatorio robusto.
- La interfaz web ahora solicita número mexicano `+52` y código SMS.

Antes de producción: complementar los límites locales de envío SMS con límites de intentos de verificación por teléfono, IP y dispositivo, protección contra abuso, monitoreo de costos SMS, revocación/rotación de sesiones y pruebas de seguridad. El registro público puede crear únicamente cuentas `passenger` y `driver`; jamás debe existir una ruta pública que asigne `admin`.


## Seguridad adicional para OTP y frontend
- Migración `003_otp_rate_limits.sql`: límite inicial de 1 SMS/minuto, 5 SMS/24 horas por teléfono y 20 solicitudes/hora por IP.
- CORS permite únicamente los orígenes declarados en `CORS_ORIGINS`.
- Configura `CORS_ORIGINS` con el dominio real de la aplicación web. Configura `APP_PUBLIC_URL` con la URL pública HTTPS de la API (por ejemplo, `https://api.tudominio.com`); los enlaces temporales de seguimiento se generan con esta URL fija y no con el encabezado `Host` de cada petición.
- Las cuotas de OTP también deben configurarse en Twilio Verify; las cuotas locales no sustituyen controles antifraude del proveedor.
- El secreto JWT debe generarse con un generador criptográfico y mantenerse fuera del repositorio.


## Entorno local con Docker Compose
Se agregan `Dockerfile`, `docker-compose.yml` y una imagen Nginx para servir la web y enrutar `/api`.
La base PostgreSQL crea sus tablas al iniciar por primera vez, ejecutando las migraciones ordenadas desde `000_core_identity.sql`.
MinIO crea un bucket privado `ruta-private-documents` para las imágenes de INE.

1. Copia `.env.docker.example` a `.env` y cambia todas las contraseñas/secretos.
2. Completa las credenciales de Twilio Verify (SID `AC...`, Auth Token y Verify Service `VA...`).
3. Instala Docker Engine + Docker Compose.
4. Ejecuta `docker compose up --build -d`.
5. Comprueba `http://localhost:8080` y `http://localhost:8080/health`. La API no publica el puerto 3000 al exterior; Nginx la alcanza por la red interna de Docker.

**Importante:** el SQL inicial crea una tabla de usuarios vacía. No crea administradores automáticamente. El alta inicial del administrador y la vinculación de su teléfono deben realizarse por un procedimiento seguro de operación en la base de datos; jamás se debe permitir que el público se asigne el rol `admin`. El primer arranque de PostgreSQL aplica scripts solo si el volumen está vacío. Para un cambio de esquema posterior, usa migraciones controladas y respaldos.

### Variables para Docker
Usa `.env.docker.example` como plantilla. No subas el `.env` real al repositorio.

### Endpoints de autoservicio del conductor
- `POST /api/driver/applications` crea o devuelve la solicitud del conductor autenticado.
- `GET /api/driver/applications/mine` devuelve el estado y documentos de su solicitud.

Con la migración 004 aplicada, el registro público de conductor se habilita mediante verificación SMS y consentimiento registrado. La interfaz incluye el formulario de alta y el flujo de carga de ambos lados de la INE. La autorización sigue siendo manual y obligatoria.

**No se ejecutó un build de Docker ni una prueba real de Twilio/MinIO/PostgreSQL en este entorno.** El comando de instalación de dependencias agotó el tiempo disponible; ejecuta las comprobaciones en una máquina con acceso a npm y Docker antes de usar datos reales.

## Nueva capa de registro y movilidad (migración 004)

La migración `004_public_signup_and_rides.sql` agrega registro público por SMS para pasajeros y conductores, consentimiento y versión del aviso de privacidad, cotizaciones de ruta temporales y tablas de viajes/ubicación.

### Registro público

- `POST /api/signup/driver/start` y `POST /api/signup/driver/verify`
- `POST /api/signup/passenger/start` y `POST /api/signup/passenger/verify`
- Cuerpo de inicio/verificación: `phone` en formato `+52` + 10 dígitos, `fullName`, `privacyAccepted: true`; verificación agrega `code`.
- La verificación Twilio crea la cuenta con rol asignado por servidor. El cliente no puede elegir rol.
- El conductor se crea con solicitud `documentation_incomplete`; debe subir INE frente y reverso y esperar autorización administrativa. El límite operativo continúa en 30 autorizados.
- El pasajero recibe rol `passenger` y puede usar los endpoints de cotización y solicitud.

### Google Places y Routes

Configura `GOOGLE_MAPS_API_KEY` con Places API (New) y Routes API habilitadas y restricciones de API/cuota en Google Cloud. La clave permanece únicamente en el backend; no la publiques en variables `VITE_`.

- `POST /api/places/search` `{ "query": "Bodega Aurrera Los Pinos" }` — requiere token.
- `POST /api/routes/quote` recibe `origin`, `destination` (latitud/longitud) y etiquetas. Devuelve las rutas reales disponibles de Google, metros, duración, polilínea y precio.
- Tarifa: `round(metros * 0.015, 2)` MXN. No se redondean kilómetros. No se produce cotización si Google no devuelve ruta.
- Cada alternativa genera `quoteId` privado de la cuenta, válido 10 minutos. `POST /api/rides` recibe `{ "quoteId": "...", "passengerCount": 1 }`; el servidor toma precio, distancia y geometría guardados, no confía en cifras enviadas por el navegador. Máximo 5 pasajeros.

### Viajes y ubicación

- `GET /api/driver/rides/available` lista viajes disponibles únicamente a conductores autenticados y autorizados por administración.
- `POST /api/driver/rides/:id/accept` usa una actualización condicional atómica: solo un conductor puede ganar el viaje. Requiere expediente `authorized`.
- `POST /api/rides/:id/location` recibe `{ "latitude": 19.0, "longitude": -98.0 }` y registra ubicación solo para participantes del viaje activo.
- La cotización guardada en `rides` conserva distancia, polilínea y precio original. Si el pasajero cambia el destino, debe volver a cotizar y aprobar explícitamente la nueva tarifa. El cambio de destino durante un viaje, chat y notificaciones push todavía no están implementados.

### Migraciones y puesta en marcha

En una base nueva, Docker ejecuta las migraciones en orden. En una instalación existente, ejecuta manualmente `004_public_signup_and_rides.sql` con el usuario de migraciones. Las variables de Google Maps y Twilio deben configurarse antes de probar los endpoints. Nunca uses claves de producción en el frontend.

**Privacidad:** el checkbox de consentimiento y su versión quedan registrados, pero el texto de aviso aquí es una base de producto, no un aviso legal completo. Antes de recopilar INE o datos reales, publica y valida el aviso de privacidad integral y el proceso de atención de derechos ARCO.
- `POST /api/driver/rides/:id/start` inicia un viaje aceptado por ese conductor.
- `POST /api/driver/rides/:id/complete` finaliza el viaje en curso y libera al conductor.
- `POST /api/rides/:id/cancel` permite al pasajero cancelar mientras el viaje siga disponible (antes de aceptación).
- Un conductor no puede aceptar otro viaje mientras tenga uno aceptado o en curso.
- `GET /api/rides/:id` permite al pasajero consultar el estado de su propio viaje.
- `GET /api/driver/rides/mine` devuelve el servicio activo del conductor.
- `GET /api/rides/:id/location` devuelve al participante únicamente la última ubicación de la otra parte; el pasajero no recibe su propia ubicación como si fuera la del conductor.
- El seguimiento es por llamadas HTTP cada 5 segundos mientras las pantallas web estén abiertas. No es seguimiento nativo en segundo plano ni WebSocket; para producción móvil se requiere app Android con servicio foreground, permisos de ubicación y reconexión robusta.


## Notificaciones push Android (Firebase Cloud Messaging)

1. Crea un proyecto en Firebase Console y registra la app Android con el package `mx.ruta.movilidad`.
2. Descarga `google-services.json` y colócalo en `android/app/google-services.json` (no se incluye en el repositorio).
3. En el backend, configura `FIREBASE_SERVICE_ACCOUNT_JSON` con el JSON de una cuenta de servicio de Firebase Admin SDK. No publiques este secreto ni lo guardes en Git.
4. Ejecuta la migración `migrations/005_push_devices.sql`.
5. Compila Android con Gradle. Al iniciar sesión, la app registra su token FCM en `POST /api/push/device-token`.
6. Para revocar el dispositivo, usa `DELETE /api/push/device-token` con `{ "token": "..." }`.

Eventos contemplados: nuevo viaje disponible (conductores autorizados), conductor asignado, viaje iniciado y viaje finalizado (pasajero), y viaje cancelado (conductores autorizados). Si Firebase no está configurado, el resto de la API sigue funcionando y las notificaciones quedan desactivadas. Android 13 o posterior requiere que el usuario conceda permiso de notificaciones.


## Chat privado por viaje

Ejecuta `migrations/006_ride_chat.sql` después de `005_push_devices.sql`. El chat está disponible únicamente para el pasajero y el conductor asignado mientras el viaje está aceptado o en curso. Los mensajes se almacenan en PostgreSQL, se consultan mediante polling cada 3 segundos y generan una notificación push genérica si Firebase está configurado. El contenido del mensaje no se incluye en la notificación para evitar mostrar conversaciones en la pantalla bloqueada. Cada mensaje admite hasta 1,000 caracteres y se limita a 5 envíos por usuario cada 10 segundos.

## Seguridad y confianza (v10)

Se incorpora SOS, compartir viaje mediante enlace temporal y revocable, reportes privados de incidentes y una bandeja de revisión administrativa. Consulta `SAFETY_V10.md` y ejecuta `migrations/009_safety_and_trip_sharing.sql` después de la migración 008. El SOS registra alertas y puede notificar por FCM si está configurado, pero **no contacta automáticamente al 911**.


### Ajustes de seguridad y entrega (v11)
- Los enlaces de seguimiento se construyen desde `APP_PUBLIC_URL`, una URL configurada por el operador, y no desde el encabezado `Host` recibido en cada petición. En producción debe ser la URL HTTPS pública de la API.
- La página pública de seguimiento envía `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow, noarchive` y `Referrer-Policy: no-referrer`.
- Las notificaciones FCM de SOS e incidentes son de mejor esfuerzo: si Firebase o un dispositivo falla, la API conserva la respuesta de éxito cuando el registro en PostgreSQL ya se guardó. Los fallos se registran en el log del servidor.
- `APP_PUBLIC_URL` debe definirse también en `.env.docker` y en el entorno del proveedor de hosting. No uses `http://localhost` en producción.


## Estado v12
Consultar `SAFETY_V12.md` y `BUILD_STATUS_V12.md` para el endurecimiento SOS y las validaciones pendientes.


## RUTA v13 — privacidad GPS
La API limita la publicación de ubicación al conductor asignado y la consulta al pasajero dueño del viaje activo. Ver `LOCATION_PRIVACY_V13.md` y `BUILD_STATUS_V13.md`.


## RUTA v14 — GPS
Consulta `GPS_RETENTION_V14.md` y `BUILD_STATUS_V14.md`. La migración nueva es `migrations/010_gps_retention_and_rate_limits.sql`; requiere programar externamente `ruta_purge_old_ride_locations()` cada hora.


## Seguridad de sesiones v15
Cada solicitud autenticada vuelve a comprobar en PostgreSQL que la identidad telefónica siga activa y mantenga el rol firmado en el JWT. Consulta `AUTH_SESSION_REVOCATION_V15.md` y `BUILD_STATUS_V15.md`.

## Seguridad GPS v17
La publicación y consulta de ubicación se endurecieron en `GPS_TRIP_SECURITY_V17.md`. Revisar también `BUILD_STATUS_V17.md`; las pruebas concurrentes en PostgreSQL siguen pendientes.

## Sincronización y recuperación de viajes (v19)
- El panel del conductor actualiza la lista de viajes disponibles y su viaje activo cada cinco segundos, con protección para no solapar consultas.
- El pasajero puede recuperar el último viaje al recargar la página. El navegador conserva solo el ID en `sessionStorage`; los datos y permisos siempre se vuelven a consultar y validar en la API.
- La ubicación GPS expone únicamente coordenadas y fecha de registro, no el identificador interno del usuario.
- Esta sincronización usa HTTP polling. No equivale a WebSocket ni sustituye las pruebas de reconexión con dispositivos reales.
- Detalles y pruebas manuales: `RECONEXION_Y_ESTADO_V19.md`.

## RUTA v21 — concurrencia de viajes

Consulta `RIDE_CONCURRENCY_V21.md` para la migración 013, las reglas de reintento y los procedimientos de prueba concurrente. La migración debe aplicarse después de la 012 y requiere resolver cualquier conductor que ya tenga más de un viaje activo.

## Integridad de tarifas RUTA v22

La tarifa se mantiene en $15 MXN por kilómetro, calculada con los metros reales de Google Routes y redondeando únicamente el importe final a dos decimales. Consulta `PRICING_INTEGRITY_V22.md`. Ejecuta `migrations/014_pricing_integrity.sql` después de la migración 013. La migración se detiene si encuentra cotizaciones o viajes históricos cuyo importe no corresponda a la regla; revisa esos datos antes de volver a ejecutarla. La prueba reproducible está en `tests/pricing-integrity-v22.integration.sql`.


## Migraciones administrativas RUTA v23

Ejecuta también `migrations/015_admin_operations_and_sanctions.sql` después de las migraciones 000–014. La migración agrega el registro auditable de medidas administrativas para conductores. Consulta `CHANGELOG_V23.md` y `BUILD_STATUS_V23.md` antes de habilitar el panel administrativo.


## RUTA v25 — Reportes e indicadores administrativos
- Endpoint protegido: `GET /api/admin/drivers/reports?from=AAAA-MM-DD&to=AAAA-MM-DD&groupBy=day|week|month`.
- Panel con filtros de periodo, solicitudes, estados, cancelaciones, tarifa bruta de viajes completados, promedios operativos, ranking de conductores y exportación CSV.
- Los periodos usan `America/Mexico_City`; máximo 367 días naturales.
- Aplica `migrations/016_admin_reporting_indexes.sql` después de `015_admin_operations_and_sanctions.sql`.
- Consulta `REPORTES_ADMIN_V25.md` y `tests/admin-reports-v25.integration.sql` antes de validar.
- La demanda por municipio no se calcula: el esquema todavía no almacena municipio validado. El importe bruto de viajes completados no es ingreso de RUTA ni utilidad.

## Publicación web en Netlify y CI (v25.2)

El repositorio incluye `netlify.toml` para compilar únicamente `web/` y publicar `web/dist/`, con fallback SPA. Configura `VITE_RUTA_API_URL` en Netlify con la URL HTTPS de la API terminada en `/api`; agrega el dominio publicado a `CORS_ORIGINS` en el servidor API. Netlify no aloja Express ni PostgreSQL. Consulta `DEPLOY_NETLIFY_V25_2.md` para el procedimiento y las variables necesarias.

También se incorpora `.github/workflows/ci.yml`, que prepara builds de API y web y aplica las migraciones 000–016 en PostgreSQL 16 para verificar la estructura del módulo de reportes. Los resultados reales aparecerán al subir el código a GitHub y ejecutar Actions.


## RUTA v26.0 — Endurecimiento integral, experiencia sin bloqueos y suite E2E

- **Seguridad asíncrona y validación UUID (`src/http.ts`, `src/app.ts`)**: todos los endpoints Express 4 están protegidos con `asyncHandler`, validación de formato UUID previa a PostgreSQL (`400`), rechazo explícito de orígenes no autorizados (`403`) y apagado ordenado (`SIGTERM`/`SIGINT`), además de `/health`, `/api/health` y `/api/health/ready`.
- **Protección antifuerza bruta en verificación OTP (`migrations/017_otp_verify_limits_and_housekeeping.sql`)**: registra intentos en `otp_verify_events` y bloquea ráfagas de códigos fallidos por teléfono e IP, complementando los límites de envío SMS. Incluye `ruta_purge_expired_operational_data()` para depurar ubicaciones GPS, cotizaciones caducadas, eventos OTP antiguos y enlaces vencidos.
- **Control y recuperación de viajes del pasajero**: `POST /api/rides` evita solicitudes activas duplicadas por pasajero y `GET /api/passenger/rides/active` permite recuperar el viaje activo en cualquier dispositivo.
- **Interfaz web v26 (`web/`)**: barra superior con rol activo y botón permanente de cierre de sesión, limpieza automática ante `401`, modales accesibles en pantalla (sustituyendo `window.prompt`/`window.confirm`), captura flexible de celular mexicano a 10 dígitos y vista vectorial SVG de la polilínea cotizada.
- **Android SDK 35 (`android/`)**: `Theme.AppCompat.Light.NoActionBar`, icono vectorial, `ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION` en Android 14/15, `OnBackPressedDispatcher` y aplicación condicional de `google-services`.
- **CI/CD completo (`.github/workflows/ci.yml`)**: compila y prueba la API (`npm test`), compila el frontend Vite, aplica las migraciones `000`–`017` con las 6 suites SQL (`v20`–`v26`) más pruebas E2E HTTP reales sobre PostgreSQL 16 (`npm run test:api-pg`), y compila el APK de depuración de Android. Consulta `CHANGELOG_V26.md` y `BUILD_STATUS_V26.md`.
