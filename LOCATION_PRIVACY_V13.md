# RUTA v13 — Privacidad del seguimiento GPS

## Hallazgo corregido
El endpoint anterior permitía que cualquiera de los participantes publicara coordenadas. La lectura devolvía la ubicación del otro participante y no limitaba la consulta a viajes activos.

## Comportamiento nuevo
- Solo una sesión con rol `driver` puede publicar coordenadas.
- El conductor debe coincidir con el `driver_id` asignado al viaje.
- El viaje debe estar en estado `accepted` o `in_progress`.
- Solo el pasajero propietario puede consultar la ubicación de la unidad.
- La consulta devuelve exclusivamente coordenadas del conductor asignado.
- Al completar o cancelar el viaje, la API deja de exponer la ubicación.

## Pendiente de privacidad y operación
Este cambio restringe el acceso por API, pero no elimina físicamente las coordenadas históricas de PostgreSQL. Antes de producción debe definirse e implementarse un periodo de retención y borrado, reflejado en el aviso de privacidad y validado legalmente. Se requieren pruebas con cuentas distintas de pasajero y conductor.
