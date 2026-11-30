# Estado de construcción RUTA v13

## Cambio principal
Se endureció el control de acceso del seguimiento GPS:
- Publicación exclusiva por el conductor asignado.
- Lectura exclusiva por el pasajero dueño del viaje activo.
- Lectura limitada a coordenadas del conductor asignado.
- Sin exposición por API después de completar o cancelar el viaje.

Se actualizó la guía de integración Android y se agregó `LOCATION_PRIVACY_V13.md`.

## Verificaciones realizadas
- Inspección estática: POST exige rol `driver` y `driver_id` coincidente.
- Inspección estática: GET exige rol `passenger`, `passenger_id` coincidente y estado activo.
- La consulta de lectura filtra por `driver_id`.
- Transpilación sintáctica TypeScript/TSX: verificada para los archivos de código fuente del proyecto.
- Integridad del ZIP: verificada con `unzip -t`.

## Validación pendiente
- Compilación TypeScript completa con dependencias instaladas.
- Pruebas de integración PostgreSQL con pasajero y conductor separados, incluyendo estados `accepted`, `in_progress`, `completed` y `cancelled`.
- Pruebas en Android físico con permisos foreground/background, pantalla apagada, pérdida de red y finalización del viaje.
- Definir e implementar retención/borrado de coordenadas históricas.

## Estado
Paquete de desarrollo. No se ha desplegado ni validado en una base de datos real; no debe considerarse listo para producción.
