# RUTA v8 — Confirmación de llegada del conductor

## Qué incorpora
- El conductor asignado puede pulsar **Ya llegué al punto de recogida** mientras el viaje está en estado `accepted`.
- El servidor registra `driver_arrived_at` una sola vez y envía una notificación FCM al pasajero (`event=driver_arrived`).
- El pasajero ve la hora de llegada en el estado de su viaje al refrescarse la consulta automática.
- El conductor no puede iniciar el viaje hasta que la llegada haya quedado registrada.
- La operación está protegida por autenticación y por la relación conductor-viaje asignado.

## Migración obligatoria
Ejecutar en PostgreSQL, después de las migraciones anteriores:

```bash
psql "$DATABASE_URL" -f migrations/007_driver_arrival.sql
```

## Comportamiento y límites
- La llegada es una declaración explícita del conductor; no se infiere automáticamente por GPS ni se presenta como geocerca verificada.
- El pasajero recibe push solo si Firebase Admin está configurado y tiene un token FCM vigente. Si no, el dato queda guardado y aparece al actualizar la pantalla.
- La marca de llegada no cambia la tarifa ni la ruta cotizada.
- No se ha compilado ni desplegado esta versión; requiere migración y pruebas con dos cuentas/dispositivos.

## Prueba manual recomendada
1. Crear un viaje de pasajero y aceptarlo con un conductor autorizado.
2. Comprobar que el botón de iniciar está deshabilitado antes de registrar llegada.
3. Pulsar **Ya llegué al punto de recogida** desde el conductor.
4. Verificar `rides.driver_arrived_at` en PostgreSQL y la notificación push del pasajero (con Firebase configurado).
5. Confirmar que el pasajero ve el aviso y la hora.
6. Iniciar el viaje y comprobar que cambia a `in_progress`.
7. Intentar llamar al endpoint de llegada con otro conductor o con un viaje no asignado: debe responder 409.
