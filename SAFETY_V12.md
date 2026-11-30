# RUTA v12 — endurecimiento de alertas de seguridad

## Cambio aplicado

- Las alertas SOS del mismo viaje y participante se serializan con un bloqueo transaccional de PostgreSQL (`pg_advisory_xact_lock`). Esto evita que dos solicitudes simultáneas superen juntas la ventana anti-rebote de 30 segundos.
- La alerta se confirma en PostgreSQL antes de intentar notificar a los demás participantes y a administración.
- Si falla la consulta de destinatarios o el envío push, el incidente ya registrado no se presenta al usuario como si hubiera fallado. El error queda en el log del servidor.
- Se aplicó el mismo principio al registro de incidentes: un fallo al localizar administradores o enviar push no revierte ni oculta un reporte ya guardado.

## Límites conocidos

- La alerta SOS no llama automáticamente al 911. La interfaz debe indicar al usuario que llame al 911 si existe peligro inmediato.
- La entrega push depende de Firebase correctamente configurado y de dispositivos registrados.
- El bloqueo transaccional requiere PostgreSQL y no puede validarse por completo sin una base de pruebas.

## Pruebas pendientes en entorno integrado

1. Enviar dos SOS simultáneos con el mismo usuario y viaje: una debe guardarse y la otra responder 429 dentro de 30 segundos.
2. Enviar SOS desde pasajero y conductor: cada participante debe poder generar su propia alerta.
3. Simular Firebase no disponible: la API debe seguir respondiendo éxito después de guardar la alerta.
4. Simular fallo de consulta de destinatarios: la alerta guardada debe seguir visible en la bandeja administrativa.
5. Repetir con dos instancias de API conectadas a la misma base de datos para confirmar que el bloqueo es compartido.
