# RUTA v19

- Sincronización periódica del panel de conductor: viajes disponibles y viaje activo cada 5 segundos.
- Evita solapamiento de solicitudes periódicas.
- Recuperación del viaje del pasajero después de recargar, con autorización comprobada por la API.
- Corrige el tipo de la respuesta GPS para no esperar `user_id`.
- Ajusta el mensaje de confirmación de llegada para no afirmar que la notificación push fue entregada.
- Documenta pruebas pendientes de reconexión y recuperación.
