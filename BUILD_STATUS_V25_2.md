# Estado de construcción — RUTA v25.2

- [x] Configuración Netlify para compilar `web/` y publicar `dist/`.
- [x] Fallback SPA para navegación del frontend.
- [x] Documentación de separación entre frontend Netlify, API y PostgreSQL.
- [x] Lista de variables y pasos previos a producción.
- [x] Workflow GitHub Actions para build API, build web y migraciones PostgreSQL 16.
- [ ] Ejecutar los builds en un runner con acceso al registro npm.
- [ ] Ejecutar las migraciones en PostgreSQL real de pruebas.
- [ ] Configurar dominio, secretos y proveedores externos.
- [ ] Desplegar y realizar pruebas funcionales de extremo a extremo.

## Validación local

- No fue posible instalar dependencias npm en este entorno: `npm install --ignore-scripts --no-audit --no-fund --prefer-offline` agotó el límite de tiempo.
- No hay PostgreSQL, Docker ni Gradle instalados localmente.
- El workflow queda preparado para ejecutar validaciones reales en GitHub Actions una vez subido el repositorio.
