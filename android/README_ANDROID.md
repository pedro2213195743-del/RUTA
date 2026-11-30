# RUTA Android — primera integración nativa

Este proyecto agrega una aplicación Android (Kotlin + WebView) para ejecutar la interfaz React de RUTA en un teléfono Android. No es un APK ya compilado ni una aplicación publicada.

## Qué integra
- Contenedor Android nativo con pantalla vertical.
- Permisos Android de ubicación precisa/aproximada conectados a `navigator.geolocation`.
- Selector nativo de imágenes para cargar frente y reverso de INE.
- Navegación interna restringida al host HTTPS configurado; enlaces externos HTTPS/teléfono/correo salen a la aplicación correspondiente.
- JavaScript y almacenamiento DOM habilitados para la sesión web existente.

## Configuración obligatoria
1. Despliega la web React y la API del paquete principal bajo HTTPS.
2. Copia `ruta.properties.example` como `ruta.properties` en esta carpeta.
3. Sustituye `RUTA_WEB_URL` por el dominio HTTPS real de la web (no la URL de la API).
4. En la web configura `VITE_RUTA_API_URL` apuntando a `https://api.tudominio.mx/api` o a la ruta HTTPS de API que despliegues.
5. Abre la carpeta `android/` en Android Studio (JDK 17, Android SDK 35) y ejecuta la sincronización Gradle.
6. Compila `app` > `Build APK(s)` para generar el APK de prueba.

## Limitaciones conocidas
- Esta primera entrega requiere que la web y la API estén desplegadas. No empaqueta un build web local.
- El GPS funciona mientras la aplicación está abierta y la página mantiene activa la solicitud de geolocalización. No implementa seguimiento continuo en segundo plano ni un servicio foreground Android; no debe anunciarse como seguimiento permanente.
- No incluye chat push, FCM, ni publicación en Google Play.
- No contiene claves de Google Maps, Twilio ni secretos. Las claves permanecen en el backend.
- La carga de INE usa el selector de archivos del sistema; el almacenamiento privado y la revisión siguen en el backend.

## Seguridad antes de producción
- Publicar aviso de privacidad integral y validar tratamiento de INE/datos de ubicación.
- Configurar TLS, dominios permitidos, políticas de sesión, protección contra abuso y respaldos.
- Probar permisos GPS denegados, ubicación aproximada, pérdida de red, reanudación de app y archivos grandes.
- Ejecutar pruebas de seguridad y de concurrencia en backend.

## Seguimiento GPS en segundo plano (Android)
La versión actual incorpora `RutaLocationService`, un servicio foreground de tipo `location`:
- Se inicia desde la interfaz web nativa cuando el conductor tiene un viaje aceptado o en curso.
- Mantiene una notificación visible mientras comparte la ubicación.
- Solicita ubicaciones de GPS/red aproximadamente cada 5 segundos y las envía a `POST /api/rides/:id/location` con el token JWT de la sesión.
- Se detiene al finalizar el viaje, cerrar sesión/cambiar de módulo o perder el viaje activo.
- No mantiene una cola local de coordenadas cuando no hay conexión; el siguiente punto válido vuelve a intentar el envío.

La interfaz web invoca `window.RutaNative.startTracking(rideId, accessToken)` solo dentro de Android. En navegador normal sigue usando `navigator.geolocation` mientras la página está activa.

### Permisos y restricciones Android
- El usuario debe conceder ubicación precisa o aproximada y mantener los servicios de ubicación encendidos.
- Android 13+ puede mostrar la notificación de servicio según los ajustes de notificaciones.
- El servicio debe iniciarse desde una pantalla visible, después de que el conductor acepte el viaje; Android restringe iniciar servicios de ubicación desde segundo plano.
- No se solicita `ACCESS_BACKGROUND_LOCATION`: el seguimiento prolongado se realiza con un servicio foreground de ubicación iniciado mientras la app está visible.
- Si el usuario fuerza la detención de RUTA, revoca permisos, desactiva ubicación o el sistema detiene el servicio, el seguimiento cesa.

### Configuración
Copia `ruta.properties.example` como `ruta.properties` y configura ambos dominios HTTPS reales:
`RUTA_WEB_URL=https://app.tudominio.mx`
`RUTA_API_BASE=https://api.tudominio.mx/api`

El backend acepta JWT en `POST /api/rides/:id/location` únicamente si el usuario es el conductor asignado y el viaje está `accepted` o `in_progress`. El pasajero consulta la ubicación mediante `GET /api/rides/:id/location`; la API deja de entregarla al terminar o cancelar el viaje. El token se pasa al servicio solo en memoria y no se escribe en preferencias ni archivos.

### Validación pendiente
Este código requiere compilarse y probarse en dispositivos físicos Android 8–15, incluidos Android 13+ y 14/15, con pantalla apagada, ahorro de batería, GPS denegado, pérdida de red, token vencido y finalización/cancelación. No se debe considerar listo para producción hasta completar esas pruebas y una revisión de privacidad.
