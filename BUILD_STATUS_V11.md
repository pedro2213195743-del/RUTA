# Estado de construcción RUTA v11

## Cambios sobre v10
- Se agregó `APP_PUBLIC_URL` a la configuración. Los enlaces públicos de seguimiento ya no se construyen con el encabezado `Host` de la petición, que puede ser manipulado.
- La vista pública de seguimiento envía `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow, noarchive` y `Referrer-Policy: no-referrer`.
- Los avisos push de SOS e incidentes ahora se ejecutan como mejor esfuerzo. Un error de FCM no debe hacer que el cliente reciba un fallo después de que la alerta ya se guardó en PostgreSQL.
- Se actualizó la documentación y las plantillas de entorno.

## Validación de este paquete
- Se recuperó v10 de la biblioteca y `unzip -t` confirmó integridad antes de modificarlo.
- La instalación de dependencias del frontend se intentó, pero `npm install --no-audit --no-fund` agotó 120 segundos. No se pudo ejecutar el build real de Vite ni el build de API.
- No se ejecutaron migraciones contra PostgreSQL ni pruebas de integración con Twilio, Firebase, Google Maps, S3 o dos dispositivos.
- La revisión estática del código fuente no sustituye la compilación ni las pruebas de seguridad.

## Pendientes antes de producción
1. Instalar dependencias y ejecutar `npm run build` en `web/` y `npm run build` en la raíz de API.
2. Ejecutar migraciones 000 a 009 en PostgreSQL de prueba y correr pruebas de flujos de viaje, calificaciones y seguridad.
3. Configurar `APP_PUBLIC_URL` con HTTPS, `CORS_ORIGINS` con el dominio Netlify y la URL pública de API.
4. Probar SOS con FCM habilitado y deshabilitado, compartir/revocar enlaces y expiración real de 12 horas.
5. Revisar aviso de privacidad, retención/borrado de INE, permisos de ubicación y procedimientos de atención de emergencias antes de usar datos reales.

**Conclusión:** v11 contiene mejoras de seguridad y resiliencia en el código, pero sigue siendo un paquete de desarrollo. No está compilado, desplegado ni aprobado para operación real.
