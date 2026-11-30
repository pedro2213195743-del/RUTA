# RUTA v20 — Inmutabilidad de cotización y marcas de tiempo

## Cambios

- Cierra el hueco que permitía modificar ruta, distancia, precio, tarifa o pasajeros en la misma sentencia que cambiaba `available` a `accepted`.
- Los viajes nuevos solo pueden insertarse en estado `available`, sin conductor ni marcas de tiempo de etapas posteriores.
- La asignación inicial de conductor solo puede ocurrir al aceptar un viaje disponible.
- `accepted_at`, `driver_arrived_at`, `started_at` y `completed_at` solo pueden establecerse en su etapa correspondiente y no pueden reescribirse ni borrarse.
- Conserva la secuencia permitida `available -> accepted -> in_progress -> completed` y `available -> cancelled`.
- Mantiene la bitácora `ride_status_events` creada en la migración 011.

## Aplicación

Ejecutar la migración 012 después de las migraciones 000–011. Es idempotente respecto a la función: puede volver a aplicarse sin duplicar triggers.

## Prueba de integración

En una base PostgreSQL desechable con todas las migraciones aplicadas:

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f tests/ride-lifecycle-v20.integration.sql
```

La prueba crea datos temporales dentro de una transacción y termina con `ROLLBACK`. Verifica saltos de estado inválidos, cambio de tarifa durante aceptación, reasignación de conductor, reescritura de timestamps, cancelación después de completar y auditoría de eventos.

**No ejecutar esta prueba en producción.** La prueba no sustituye las pruebas de concurrencia de dos conductores ni la validación del flujo desde Android.
