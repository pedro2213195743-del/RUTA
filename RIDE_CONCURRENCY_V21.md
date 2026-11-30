# RUTA v21 — concurrencia y reintentos seguros

## Cambios

- La migración `013_one_active_ride_per_driver.sql` agrega una restricción única parcial en PostgreSQL: un conductor no puede tener dos viajes `accepted` o `in_progress`, incluso si dos peticiones llegan desde instancias distintas de la API.
- La migración se detiene con un error descriptivo si encuentra datos históricos que ya violan esa regla. No elimina ni reasigna viajes automáticamente.
- El endpoint de aceptación traduce la violación `uq_rides_one_active_per_driver` a HTTP 409 en lugar de responder un error genérico.
- Los reintentos de iniciar, finalizar o cancelar el mismo viaje devuelven el estado ya persistido cuando la operación previa sí se confirmó. No vuelven a disparar la notificación de transición.
- La llegada ya tenía comportamiento idempotente y se conserva.

## Pruebas SQL

Ejecutar en una base de pruebas desechable, después de todas las migraciones:

```sh
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f tests/ride-concurrency-v21.integration.sql
```

El script verifica que el índice impida asignar un segundo viaje activo al mismo conductor y que los reintentos no creen transiciones adicionales. Los datos de prueba se revierten al terminar.

## Prueba concurrente de API

Con dos sesiones autenticadas del mismo conductor y dos viajes disponibles, enviar en paralelo `POST /driver/rides/:id/accept` para ambos IDs. El resultado esperado es exactamente una respuesta 200 y una respuesta 409. Repetir con dos conductores distintos intentando aceptar el mismo viaje: exactamente una respuesta 200 y una 409.

Esta prueba requiere PostgreSQL real, dos sesiones HTTP autenticadas y datos de conductor autorizados. No se declara ejecutada por la mera inclusión de este procedimiento.
