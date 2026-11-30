# Cambios RUTA v22

- Refuerza el cálculo de $15 MXN/km mediante centavos enteros en el backend.
- Añade restricciones PostgreSQL para impedir precios inconsistentes con metros reales en `route_quotes` y `rides`.
- Fija `tariff_mxn_per_km` en 15 MXN.
- Añade prueba SQL de integración y documentación de aplicación/limitaciones.
