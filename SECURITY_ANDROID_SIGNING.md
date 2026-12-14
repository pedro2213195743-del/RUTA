# Seguridad, Firma Permanente Android y Rotación de Credenciales — RUTA v35.0.0

## 1. Incidente Corregido en Fase 2 y Política de Rotación

Durante la auditoría forense de Fase 1 (`HEAD b9132322da84593f5a0f60507b2a22542db3e3af`) se detectaron y corrigieron tres fallas críticas en el flujo de compilación Android:

1. **Contraseña fija expuesta en `.github/workflows/ci.yml`**: Versiones anteriores contenían una contraseña en texto plano para invocar `keytool -genkeypair` dentro del runner de GitHub Actions. Esa contraseña se considera **comprometida permanentemente** y queda prohibido reutilizarla en cualquier entorno.
2. **Llave efímera distinta en cada compilación**: Al ejecutar `keytool -genkeypair -keystore /tmp/ruta-release.p12` en cada push, GitHub destruía la llave privada al finalizar el runner. Esto provocaba `INSTALL_FAILED_UPDATE_INCOMPATIBLE` al intentar actualizar el APK sobre una versión anterior.
3. **Fallback silencioso a llave `debug` y publicación de código fuente**: `android/app/build.gradle.kts` firmaba el build `release` con el certificado `debug` cuando faltaba el keystore, y `ci.yml` adjuntaba un archivo `.zip` con todo el código fuente del repositorio en GitHub Releases.

### Medidas aplicadas en código (v35.0.0 / `versionCode = 18`)
- Se eliminó toda contraseña fija y toda llamada a `keytool -genkeypair` en `.github/workflows/ci.yml`.
- Se eliminó la generación y publicación del `.zip` de código fuente en GitHub Releases; ahora solo se publica el binario firmado `RUTA-Movilidad-v35.0.0.apk` junto con su archivo `.sha256`.
- `android/app/build.gradle.kts` **aborta inmediatamente la compilación Release** (`GradleException`) si faltan `RUTA_KEYSTORE_FILE`, `RUTA_KEYSTORE_PASSWORD`, `RUTA_KEY_ALIAS` o `RUTA_KEY_PASSWORD`, eliminando el fallback al certificado `debug`.
- Se alineó la versión a **`35.0.0`** (`versionCode = 18`, superior al `versionCode = 17` previo) en `package.json`, `web/package.json`, `src/domain.ts`, `src/app.ts`, `web/index.html`, `android/app/build.gradle.kts` y `.github/workflows/ci.yml`.

## 2. Verificación Antes de Fijar la Llave Permanente (No Sobrescribir Llaves Existentes)

Antes de registrar la llave en GitHub Secrets:

- **Caso A — Tienes guardado un archivo `.jks` o `.p12` propio** con el que firmaste un APK ya instalado en teléfonos de conductores o pasajeros:
  1. Comprueba la huella SHA-256 del APK distribuido:
     ```bash
     ./scripts/android-keystore-helper.sh inspect-apk RUTA-Movilidad-anterior.apk
     ```
  2. Comprueba que tu `.p12`/`.jks` coincide exactamente con esa huella:
     ```bash
     ./scripts/android-keystore-helper.sh verify-keystore /ruta/segura/tu-llave.p12 tu_alias
     ```
  3. **Conserva esa misma llave** (cambiando su contraseña de almacén con `keytool -storepasswd` si alguna vez usó una contraseña débil, lo cual mantiene intacto el certificado público X.509 y permite actualizar sin desinstalar) y cárgala en GitHub Secrets.

- **Caso B — Solo se instalaron APKs generados automáticamente por el GitHub Actions anterior**:
  - Como el workflow anterior creaba la llave en `/tmp/ruta-release.p12` dentro de la máquina virtual temporal de GitHub y no la respaldaba, esa llave privada dejó de existir al terminar aquel job.
  - Genera **una única vez** la llave definitiva RSA-4096 fuera del repositorio:
    ```bash
    ./scripts/android-keystore-helper.sh generate-permanent "$HOME/ruta-secrets/ruta-permanent.p12" ruta_production
    ```
  - Respalda `ruta-permanent.p12` y su contraseña aleatoria de 32 caracteres en almacenamiento seguro offline.
  - En los teléfonos que tuvieran un APK efímero antiguo, desinstala esa versión **una sola vez** e instala `RUTA-Movilidad-v35.0.0.apk` (`versionCode = 18`). A partir de ese momento, todas las versiones futuras (`versionCode = 19, 20, 21...`) se actualizarán encima sin perder sesión ni desinstalar.

## 3. Paso a Paso desde tu Samsung Galaxy (Configuración de GitHub Secrets)

1. Abre **Google Chrome** en tu Samsung Galaxy e ingresa a `https://github.com/pedro2213195743-del/RUTA`.
2. Toca la pestaña **Settings** (Configuración, ícono de engrane; si no aparece en la barra superior, toca los tres puntos o desplaza la barra horizontal de pestañas hacia la derecha).
3. En el menú lateral izquierdo, baja a la sección **Security**, toca **Secrets and variables** y selecciona **Actions**.
4. Toca el botón verde **New repository secret** para registrar cada uno de los siguientes secretos:
   - `RUTA_KEYSTORE_BASE64`: contenido en una sola línea Base64 de tu archivo `ruta-permanent.p12`.
   - `RUTA_KEYSTORE_PASSWORD`: contraseña de 32 caracteres del almacén `.p12`.
   - `RUTA_KEY_ALIAS`: alias de la llave (por defecto `ruta_production`).
   - `RUTA_KEY_PASSWORD`: contraseña de la llave (igual a `RUTA_KEYSTORE_PASSWORD` en PKCS12 estándar).
   - `RUTA_API_BASE`: URL HTTPS real de tu backend terminada en `/api` (ejemplo: `https://api.tudominio.mx/api`).
   - `RUTA_WEB_URL`: *(opcional)* déjalo vacío para que el APK cargue los assets locales verificados por `https://appassets.androidplatform.net`, o coloca tu dominio HTTPS de Netlify si deseas carga remota.
   - `GOOGLE_SERVICES_JSON_BASE64`: *(requerido en Fase 8 para FCM)* contenido en Base64 de `google-services.json` de Firebase para el paquete `mx.ruta.movilidad`.
5. Verifica en la pestaña **Actions** que el job `Android Signed Release APK` muestre en su resumen (`Summary`) la **Huella pública SHA-256 del certificado de firma**; esa huella permanecerá idéntica en todas las compilaciones oficiales futuras.

## 4. Procedimiento de Rotación Segura Ante Compromiso Futuro

Si en el futuro alguna credencial llegara a filtrarse:

1. **Secretos de Backend (`AUTH_JWT_SECRET`, `TWILIO_AUTH_TOKEN`, `GOOGLE_MAPS_API_KEY`, `AWS_SECRET_ACCESS_KEY`, `FIREBASE_SERVICE_ACCOUNT_JSON`)**:
   - Genera una nueva credencial en la consola del proveedor correspondiente.
   - Actualiza la variable de entorno en el servidor de producción y reinicia el servicio (`SIGTERM` ordenado soportado en `src/server.ts`). Al rotar `AUTH_JWT_SECRET`, todos los tokens previos quedan invalidados de inmediato y los usuarios reingresan por OTP SMS.
   - Revoca/elimina la credencial anterior en el proveedor.
2. **Certificado de Firma Android (`RUTA_KEYSTORE_BASE64`)**:
   - Si distribuyes por **Google Play**, habilita **Play App Signing** y solicita **Upgrade app signing key** en Play Console para rotar la llave de subida (*upload key*) sin afectar actualizaciones de usuarios existentes.
   - Si distribuyes mediante **APK directo**, en Android 9+ (`minSdk = 26` / Android 8.0+) puedes generar un linaje de rotación con `apksigner rotate --out ruta-lineage.bin --old-signer ... --new-signer ...` siempre que conserves la llave anterior para firmar la prueba de linaje; si la llave anterior se perdió, publica una transición anunciada requiriendo reinstalación única.
