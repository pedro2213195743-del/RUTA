# Estado de construcción RUTA v16

## Alcance
Endurecimiento del almacenamiento privado de fotografías de INE y de la respuesta que entrega enlaces temporales al administrador.

## Archivos modificados
- `src/storage.ts`: operación de borrado de objetos privados.
- `src/routes/adminDrivers.ts`: limpieza de archivo anterior/nuevo en reemplazos y cabeceras anti-cache en visualización administrativa.
- `INE_STORAGE_HARDENING_V16.md`: comportamiento, límites y pruebas pendientes.

## Estado
Paquete de desarrollo. No desplegado ni certificado para producción.

## Pruebas
Pendiente build integral, PostgreSQL real, MinIO/S3 real, pruebas HTTP con roles de conductor y administrador y pruebas de fallos del almacenamiento.
