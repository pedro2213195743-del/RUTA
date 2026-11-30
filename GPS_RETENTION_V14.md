# RUTA v14 — Retención y control de frecuencia GPS

## Cambios
- Se limita la publicación de ubicación a una actualización por conductor/viaje cada 3 segundos.
- El límite se aplica en PostgreSQL bajo bloqueo transaccional por viaje/conductor, para evitar que solicitudes concurrentes lo eludan.
- Se agrega índice para recuperar rápidamente la ubicación más reciente del conductor.
- Se agrega la función `ruta_purge_old_ride_locations()`.

## Política de conservación implementada en la rutina
- Viajes completados o cancelados: borrar coordenadas cuando hayan pasado 24 horas desde `completed_at` o, para cancelados, desde `updated_at`.
- Retención máxima absoluta: borrar cualquier punto con más de 7 días, incluso si el viaje continúa activo y dejó de actualizarse.
- La rutina borra hasta 10,000 puntos por ejecución para evitar una operación masiva prolongada.

## Activación obligatoria
La migración no programa por sí sola la ejecución periódica. Después de aplicar migraciones 000–010, configurar un programador externo para ejecutar cada hora:

```sql
SELECT ruta_purge_old_ride_locations();
```

Puede utilizarse pg_cron si está habilitado por el proveedor PostgreSQL, o un cron/servicio programado externo con credenciales de mínimo privilegio. Verificar métricas y errores del job. No incluir contraseñas en el repositorio.

## Privacidad
La eliminación física de coordenadas históricas es independiente de la restricción de lectura por API añadida en v13. Los enlaces de viaje compartido siguen mostrando ubicación únicamente mientras el viaje esté `accepted` o `in_progress`; al cambiar a estado terminal, dejan de mostrarla.

## Pruebas pendientes
- Aplicar migración en PostgreSQL real.
- Verificar que dos POST simultáneos del mismo conductor/viaje no inserten con menos de 3 segundos de diferencia.
- Verificar que un conductor diferente/viaje distinto no quede bloqueado por la clave de otro viaje.
- Insertar datos de prueba de viajes completados/cancelados y comprobar purga a 24 h.
- Comprobar purga de puntos de más de 7 días en viajes no terminales.
- Confirmar que el programador ejecuta la función cada hora y registra el número de filas eliminadas.
