# Estado de construcción RUTA v12

## Cambios sobre v11
- Se eliminó la condición de carrera en la protección anti-duplicados SOS: el chequeo de 30 segundos y la inserción ahora están protegidos por un bloqueo transaccional PostgreSQL por viaje y usuario.
- El registro de SOS e incidentes queda separado de la búsqueda de destinatarios y de la entrega push. Un fallo de notificaciones no debe hacer creer al usuario que el reporte no se guardó.
- Se agregó `SAFETY_V12.md` con el cambio, límites y matriz de pruebas pendientes.

## Validaciones ejecutadas en este entorno
- El ZIP v11 de entrada se extrajo correctamente.
- Se revisó el flujo de cotización: Google Routes devuelve metros reales; el importe usa `Math.round(metros * 0.015 * 100) / 100`; no se genera precio si no hay ruta válida.
- Se transpilaron los 16 archivos `.ts` y `.tsx` con el compilador TypeScript disponible: cero diagnósticos sintácticos.
- `unzip -t` se ejecutará sobre el paquete final para comprobar integridad.

## Validaciones que no pudieron ejecutarse
- `npm install --no-audit --no-fund` agotó 120 segundos; no se instalaron dependencias.
- El chequeo completo `tsc --noEmit -p tsconfig.json` no pudo resolver módulos (`express`, `zod`, `pg`, `jose`, Firebase, AWS SDK) ni tipos de Node porque las dependencias no están instaladas. Por tanto, esto no es un build aprobado.
- No hay PostgreSQL/`psql` ni Docker disponibles en este entorno; no se ejecutaron migraciones ni pruebas transaccionales.
- No se probaron Twilio, Google Maps Platform, Firebase, almacenamiento S3 ni dispositivos Android reales.

## Bloqueadores antes de producción
1. Instalar dependencias en un entorno con acceso a npm y ejecutar los builds de API y frontend.
2. Ejecutar migraciones 000–009 en PostgreSQL de pruebas y la matriz de `SAFETY_V12.md`.
3. Probar flujos completos con cuentas pasajero/conductor/admin y dos dispositivos.
4. Configurar y verificar HTTPS, `APP_PUBLIC_URL`, `CORS_ORIGINS`, Twilio, Firebase, Google Maps y almacenamiento privado.
5. Revisar privacidad, conservación y borrado de imágenes INE, permisos de ubicación y protocolo de emergencias.

**Conclusión:** v12 es un paquete de desarrollo con endurecimiento adicional del flujo SOS. No está compilado integralmente, probado contra PostgreSQL, desplegado ni autorizado para operación con usuarios reales.
