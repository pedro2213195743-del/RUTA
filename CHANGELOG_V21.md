# Cambios RUTA v21

- Se incorpora `migrations/013_one_active_ride_per_driver.sql` para garantizar a nivel PostgreSQL que cada conductor tenga como máximo un viaje aceptado/en curso.
- La migración realiza una comprobación previa y falla de forma explícita si los datos históricos ya contienen más de un viaje activo para el mismo conductor.
- El endpoint de aceptación responde HTTP 409 ante la violación de la restricción única, evitando tratarla como un error interno genérico.
- Los endpoints de inicio, finalización y cancelación reconocen reintentos del mismo usuario sobre una transición ya confirmada y devuelven el estado persistido sin repetir notificaciones.
- Se agrega `tests/ride-concurrency-v21.integration.sql` para comprobar el límite de un viaje activo por conductor y la liberación del cupo al completar.
- Se documenta una prueba HTTP concurrente para dos conductores y dos viajes.
