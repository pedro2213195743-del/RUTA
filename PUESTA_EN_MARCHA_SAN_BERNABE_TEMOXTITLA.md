# Guía Oficial de Puesta en Marcha — RUTA v35.0.0 (`versionCode = 18`)
## Operación inicial: San Bernabé Temoxtitla, Ocoyucan, Puebla (`21106`) · Cobertura: 217 municipios de Puebla y 60 de Tlaxcala

Esta guía resume el procedimiento exacto, seguro y verificable para llevar los cambios auditados y probados (`v35.0.0`) a operación real en **San Bernabé Temoxtitla, Ocoyucan, Puebla**, incluyendo pasos diseñados para ejecutarse desde un teléfono **Samsung Galaxy** con Google Chrome.

## 1. Secretos Requeridos en GitHub Actions (`pedro2213195743-del/RUTA`)

En tu Samsung Galaxy, abre Chrome e ingresa a:
`https://github.com/pedro2213195743-del/RUTA/settings/secrets/actions`

Registra los siguientes **Repository secrets**:

1. `RUTA_KEYSTORE_BASE64`: contenido en Base64 de tu archivo permanente `ruta-release.jks` (generado una sola vez con `bash scripts/android-keystore-helper.sh generate ruta-release.jks` y respaldado fuera de GitHub).
2. `RUTA_KEYSTORE_PASSWORD`: contraseña del almacén `.jks`.
3. `RUTA_KEY_ALIAS`: alias de la llave permanente (por defecto `ruta_release`).
4. `RUTA_KEY_PASSWORD`: contraseña de la llave privada.
5. `RUTA_API_BASE`: URL HTTPS de tu backend productivo terminada en `/api` (ejemplo: `https://api.tu-dominio-ruta.mx/api`).
6. `RUTA_WEB_URL` *(opcional)*: URL HTTPS de Netlify si deseas carga remota verificada; si lo dejas vacío, el APK carga los assets firmados empaquetados localmente dentro del APK (`https://appassets.androidplatform.net`).
7. `GOOGLE_SERVICES_JSON_BASE64`: archivo `google-services.json` de Firebase (`mx.ruta.movilidad`) codificado en Base64.

## 2. Despliegue de Base de Datos PostgreSQL y Backend API Express

1. Crea una instancia PostgreSQL 15 o 16 con conexión cifrada TLS (`sslmode=require`).
2. Configura en tu servidor HTTPS todas las variables de `env.production.example` (verificando que `GOOGLE_MAPS_API_KEY` tenga activas **Places API (New)**, **Routes API** y **Geocoding API**, restringida por IP del servidor).
3. Ejecuta las 22 migraciones oficiales (`000` a `021`) y la verificación automática de invariantes:
   ```bash
   npm ci --omit=dev
   npm run migrate
   npm run build
   npm start
   ```
4. Comprueba salud de base de datos y versión alineada:
   ```bash
   curl -sS https://api.tu-dominio-ruta.mx/api/health/ready
   ```
   Debe responder `"status":"ok"`, `"version":"35.0.0"` y `"database":"connected"`.

## 3. Despliegue Opcional del Frontend Web en Netlify

1. El archivo `netlify.toml` ya apunta a `base = "web"` y `publish = "dist"` con cabeceras de seguridad HSTS y CSP.
2. En Netlify (**Site configuration → Environment variables**), define únicamente:
   - `VITE_RUTA_API_URL` = `https://api.tu-dominio-ruta.mx/api`
   *(Nunca coloques `GOOGLE_MAPS_API_KEY`, `TWILIO_AUTH_TOKEN` ni secretos de S3/JWT en Netlify).*

## 4. Compilación, Instalación y Actualización del APK Oficial en Samsung Galaxy

1. En Chrome desde tu Samsung Galaxy, abre `https://github.com/pedro2213195743-del/RUTA/actions`.
2. Selecciona el flujo **CI & Signed Android Release** y verifica que los 4 trabajos pasen en verde, incluyendo `android-signed-release`.
3. Descarga el artefacto **`ruta-android-v35.0.0-vc18-signed`** y extrae `RUTA-v35.0.0-vc18-release.apk` (su suma `SHA256SUMS.txt` acompaña al archivo).
4. En tu Samsung Galaxy abre **Mis Archivos → Descargas**, toca `RUTA-v35.0.0-vc18-release.apk`, autoriza instalación si One UI lo solicita y concede permisos de **Ubicación precisa («Mientras la app está en uso»)**, **Notificaciones** y **Cámara**.
5. Para conductores en turno activo, entra en **Ajustes de Samsung → Aplicaciones → RUTA → Batería → No restringido**, asegurando recepción push FCM inmediata y seguimiento GPS continuo durante viajes activos.
6. Para comprobar actualización limpia sin perder datos: en la siguiente versión (`versionCode = 19`) compilada con el mismo secreto `RUTA_KEYSTORE_BASE64`, instala el nuevo APK directamente encima del actual; Android lo actualizará sin desinstalar porque conserva exactamente el mismo certificado SHA-256.

## 5. Protocolo de Prueba Física Final en San Bernabé Temoxtitla (1 Pasajero + 2 Conductores)

Con 3 teléfonos físicos conectados a datos móviles en **San Bernabé Temoxtitla, Ocoyucan, Puebla**:
1. **Conductores 1 y 2**: registrarse con SMS real, fotografiar INE frente y reverso en vivo, autorizar ambos desde el panel de Administrador y verificar que ambos aparezcan **Disponibles en línea** en el municipio base `Ocoyucan, Puebla (San Bernabé Temoxtitla)`.
2. **Pasajero**: verificar fijación GPS en San Bernabé Temoxtitla (revisando etiqueta de precisión en metros `±m`), buscar un destino real con autocompletado de calle y número o establecimiento, elegir número de pasajeros (`1..5`), revisar distancia real por carretera y tarifa exacta a `$15.00 MXN/km` sin redondeo de kilómetros hacia arriba, y tocar **Solicitar unidad**.
3. **Concurrencia y notificaciones físicas**: confirmar que **ambos conductores reciben notificación push FCM**, pulsar **Aceptar viaje** al mismo tiempo en ambos teléfonos y comprobar que **solo uno obtiene el viaje**, desaparece de inmediato en el otro teléfono y el pasajero recibe confirmación inmediata con tarifa congelada.
4. **Chat, GPS, Navegación y Cierre**: intercambiar mensajes privados en el chat del viaje, compartir ubicación GPS en vivo, abrir **Waze** y **Google Maps** comprobando coordenadas exactas, iniciar y finalizar el servicio, y registrar calificaciones recíprocas verificándolas en **Historial de viajes**.
