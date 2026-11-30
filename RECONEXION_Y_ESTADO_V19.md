# RUTA v19 — Sincronización y recuperación de sesión

## Cambios de interfaz

- El panel del conductor consulta cada cinco segundos sus viajes disponibles y el viaje activo.
- Se evita iniciar una nueva consulta si la anterior sigue pendiente, para no acumular solicitudes cuando la API está lenta.
- Al volver a la aplicación o recargar la página, el pasajero recupera el identificador del último viaje guardado en `sessionStorage` y solicita al servidor sus datos actuales.
- La recuperación no confía en el dato local: `GET /rides/:id` vuelve a validar en servidor que el viaje pertenezca al pasajero autenticado. Si no pertenece o ya no existe, se elimina el identificador local.
- Se corrigió el tipo TypeScript de la respuesta GPS para reflejar que el API ya no expone `user_id`.
- El texto de confirmación de llegada ya no asegura que una notificación push fue entregada; solo confirma el registro de llegada.

## Comportamiento y límites

- La sincronización usa HTTP polling cada cinco segundos; no es WebSocket ni garantiza actualización instantánea.
- La recuperación del pasajero depende del mismo almacenamiento de sesión del navegador. Borrar datos de sesión elimina el identificador local, pero no altera el viaje en el servidor.
- Las notificaciones push siguen siendo auxiliares. La fuente de verdad del estado es PostgreSQL consultado por la API.
- No se cambia el estado del viaje desde el navegador ni se acepta un estado enviado por el cliente.

## Pruebas manuales pendientes

1. Conductor A acepta un viaje; conductor B y otros dispositivos no deben verlo como disponible después de su siguiente actualización.
2. El conductor recarga la aplicación y debe recuperar el viaje activo desde `/driver/rides/mine`.
3. El conductor finaliza el viaje en otro dispositivo; el panel abierto debe reflejar el estado en el siguiente ciclo de consulta.
4. El pasajero recarga la página durante un viaje; la app debe recuperar el viaje y su estado desde el servidor.
5. Iniciar sesión con otra cuenta en el mismo navegador no debe revelar el viaje anterior; el servidor debe rechazarlo y limpiar la referencia local.
6. Simular API lenta y confirmar que el polling no se solapa.
7. Desconectar y reconectar la red; al recuperar conexión, ambos paneles deben converger al estado del servidor.

No se han ejecutado pruebas con cuentas reales, PostgreSQL ni red móvil en este entorno.
