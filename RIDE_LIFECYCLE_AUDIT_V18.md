# RUTA v18 — Auditoría del ciclo de vida de viajes

## Reglas reforzadas

- Transiciones válidas: `available -> accepted -> in_progress -> completed`; desde `available` también se permite `cancelled`.
- No se permite reabrir, cancelar después de aceptar, completar antes de iniciar ni cambiar de conductor una vez asignado.
- Para iniciar se exige llegada registrada; para completar se exigen asignación, aceptación, llegada e inicio.
- La ruta, coordenadas, distancia, tarifa y cantidad de pasajeros quedan protegidas contra cambios después de la aceptación.
- Cada cambio de estado queda registrado en `ride_status_events`, con estado anterior, nuevo y hora de base de datos.
- Fallos en FCM o en la consulta del destinatario ya no convierten una transición confirmada en una respuesta HTTP de error.
- La respuesta GPS del pasajero deja de exponer el UUID interno del conductor.

## Aplicación

Ejecutar la migración `011_ride_lifecycle_audit.sql` después de las migraciones `000` a `010`. La migración crea el trigger de integridad y rellena el historial inicial de estados de viajes existentes.

## Pruebas pendientes en entorno real

1. Dos conductores intentan aceptar el mismo viaje: solo uno debe obtener éxito.
2. El pasajero cancela al mismo tiempo que un conductor acepta: solo una transición debe ganar.
3. Un conductor intenta iniciar sin registrar llegada: debe recibir conflicto.
4. Un conductor intenta completar antes de iniciar: debe recibir conflicto.
5. Intentar modificar tarifa, ruta o conductor después de aceptar: PostgreSQL debe rechazarlo.
6. Intentar reabrir un viaje completado o cancelado: PostgreSQL debe rechazarlo.
7. Simular FCM no disponible tras aceptar/iniciar/finalizar: el endpoint debe reflejar el estado ya persistido.
8. Confirmar que cada transición válida genera una fila en `ride_status_events`.

No se ha aplicado esta migración a una base PostgreSQL real en este entorno; las pruebas de concurrencia e integración quedan pendientes.
