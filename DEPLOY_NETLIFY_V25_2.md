# RUTA v25.2 — publicación web y validación continua

## Netlify (solo frontend)

El archivo `netlify.toml` configura:
- Directorio base: `web/`.
- Comando: `npm install --no-audit --no-fund && npm run build`.
- Publicación: `web/dist/`.
- Fallback SPA para que las rutas de React no devuelvan 404 al recargar.

En Netlify, configura la variable de entorno de compilación:

`VITE_RUTA_API_URL=https://TU-DOMINIO-API/api`

Sustituye el valor por la URL HTTPS real de la API. No uses `localhost` en producción. Después de cambiar esta variable, vuelve a desplegar para que Vite la incorpore al bundle.

## API y servicios externos

Netlify no aloja la API Express ni PostgreSQL. Despliega la API por separado en un servicio compatible con Node.js 22 y configura, como mínimo:
- `DATABASE_URL`
- `AUTH_JWT_SECRET` (secreto aleatorio de al menos 32 bytes)
- `AUTH_JWT_ISSUER`
- `AUTH_JWT_AUDIENCE`
- `CORS_ORIGINS` con el dominio exacto de Netlify y cualquier dominio propio
- `APP_PUBLIC_URL` con la URL pública HTTPS de la aplicación/API según el uso de enlaces compartidos
- Credenciales reales de Twilio Verify, Google Maps, almacenamiento privado S3 y Firebase si se habilitan esas funciones

No guardes secretos en el repositorio, en `VITE_*` ni dentro del ZIP del frontend. Las variables `VITE_*` quedan expuestas en el JavaScript público.

## Migraciones

Aplica `migrations/000_*.sql` hasta `migrations/016_*.sql` en orden sobre una base PostgreSQL nueva. Antes de una base existente, crea respaldo y revisa especialmente las migraciones de integridad de tarifas y ciclo de vida; algunas pueden detenerse si los datos históricos no cumplen las reglas.

## Integración continua

`.github/workflows/ci.yml` agrega tres validaciones en GitHub Actions:
1. Build TypeScript de la API.
2. Build TypeScript + Vite del frontend.
3. Aplicación de migraciones 000–016 en PostgreSQL 16 y comprobaciones estructurales de reportes.

Estas pruebas se ejecutarán cuando el proyecto se suba a GitHub y se habiliten Actions. No equivalen a un despliegue ni prueban credenciales de proveedores externos.

## Lista previa a producción

- [ ] Configurar `VITE_RUTA_API_URL` en Netlify.
- [ ] Desplegar la API con HTTPS y variables privadas.
- [ ] Crear PostgreSQL administrado y respaldos automáticos.
- [ ] Aplicar migraciones en orden y validar con datos de prueba.
- [ ] Añadir el dominio de Netlify a `CORS_ORIGINS` de la API.
- [ ] Probar login OTP, permisos admin/conductor/pasajero, cotización Google Routes, aceptación concurrente, GPS, chat, notificaciones y reportes.
- [ ] Confirmar política de privacidad, retención y acceso a imágenes INE antes de abrir el registro.

**Estado:** configuración de despliegue y CI preparada en código. No se ha publicado en Netlify ni desplegado la API, porque no se proporcionaron repositorio, dominio, hosting ni credenciales de producción.
