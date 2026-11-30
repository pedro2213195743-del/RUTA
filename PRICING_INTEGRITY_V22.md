# RUTA v22 — Integridad de tarifas

## Regla comercial

La tarifa se mantiene en **$15.00 MXN por kilómetro**, calculada sobre los metros reales devueltos por Google Routes:

`precio = ROUND(metros_reales * 0.015, 2)`

No se redondean kilómetros al alza. Solo se redondea el importe final a dos decimales. El tráfico no modifica el precio. La cotización seleccionada se copia al viaje y queda congelada al aceptar el conductor.

## Cambios

- El cálculo de TypeScript usa centavos enteros (`Math.round(metros * 1.5) / 100`) para evitar diferencias de coma flotante binaria.
- Se calcula el precio una sola vez por alternativa y se reutiliza para persistencia y respuesta.
- La migración `014_pricing_integrity.sql` añade restricciones en PostgreSQL para `route_quotes` y `rides`: importe consistente con los metros y tarifa fija de $15/km.
- La migración se detiene si encuentra datos históricos incompatibles; no corrige importes automáticamente.
- La prueba `tests/pricing-integrity-v22.integration.sql` cubre redondeo de medio centavo, precio incorrecto, tarifa alterada y distancia/precio discordantes.

## Aplicación

Ejecutar las migraciones en orden, hasta la 014, en una base de datos de pruebas primero. Después ejecutar:

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f tests/pricing-integrity-v22.integration.sql
```

La prueba usa transacción y revierte sus datos. No se ejecutó contra una instancia PostgreSQL en este entorno.

## Limitaciones de validación

No se certifica aquí la compilación completa, la conexión real a Google Routes, las migraciones sobre datos de producción ni el despliegue. La cotización sigue dependiendo de que `GOOGLE_MAPS_API_KEY` esté configurada y de que Google Routes devuelva una ruta válida.
