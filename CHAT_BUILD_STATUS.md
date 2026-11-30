# RUTA Chat privado — v7

Incluye migración `006_ride_chat.sql`, endpoints autenticados de lectura y envío, interfaz para pasajero y conductor y notificación push genérica al participante contrario.

## Reglas
- Solo las dos cuentas vinculadas al viaje pueden consultar o escribir.
- El envío requiere un viaje aceptado o en curso.
- Mensajes de texto de 1 a 1,000 caracteres; máximo 5 mensajes por usuario cada 10 segundos.
- Historial persistido en PostgreSQL; la interfaz actualiza cada 3 segundos.
- El contenido del chat no se expone en el texto de notificación push.
- No admite archivos ni imágenes.

## Puesta en marcha
1. Ejecutar las migraciones `001` a `006` en orden en una base de datos nueva (o `006` sobre la base v6 ya migrada).
2. Desplegar backend y frontend.
3. Configurar Firebase según `PUSH_NOTIFICATIONS_SETUP.md` para notificaciones push.
4. Probar con dos cuentas distintas, un pasajero y un conductor autorizado, en un viaje de prueba.

## Limitación de verificación
No se ha ejecutado una compilación TypeScript/React ni pruebas de integración contra PostgreSQL/Firebase en este entorno. El refresco es periódico (polling), no WebSocket; los mensajes se actualizan normalmente dentro de 3 segundos mientras la app está abierta.
