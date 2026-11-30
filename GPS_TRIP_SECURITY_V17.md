# RUTA v17 — Integridad del viaje y frescura GPS

## Cambios
- La publicación GPS ahora bloquea la fila del viaje (`SELECT ... FOR UPDATE`) dentro de una transacción antes de insertar. El cierre del viaje actualiza esa misma fila, por lo que ambas operaciones se serializan en PostgreSQL: si el cierre gana, la publicación se rechaza; si la publicación gana, queda registrada antes del cierre.
- Se conserva el límite de una escritura cada 3 segundos mediante advisory lock transaccional.
- La consulta del pasajero verifica propietario, estado activo y última posición dentro de los últimos 15 segundos en una sola consulta SQL. Si no hay posición fresca, devuelve `location: null`.
- El enlace temporal de seguimiento público también oculta posiciones con más de 15 segundos.

## Pruebas de aceptación pendientes con PostgreSQL real
1. Con dos sesiones, competir `POST /rides/:id/location` y completar el mismo viaje. Confirmar que ninguna ubicación se inserte después del cierre confirmado.
2. Publicar un punto y esperar más de 15 segundos: pasajero y enlace compartido deben recibir ubicación nula/no mostrar mapa.
3. Pasajero ajeno y conductor no asignado: deben recibir 404/403 sin coordenadas.
4. Dos POST simultáneos del mismo conductor/viaje: como máximo uno dentro de la ventana de 3 segundos.
5. Repetir con dos instancias de API conectadas a la misma base de datos.

## Alcance y limitaciones
La corrección depende de que todas las instancias utilicen la misma base PostgreSQL y que los cierres de viaje se hagan mediante actualización de la fila `rides` (como en el endpoint actual). No se ejecutaron pruebas de integración porque este entorno no dispone de PostgreSQL ni de dependencias instaladas. No declarar producción aprobada hasta ejecutar la matriz anterior.
