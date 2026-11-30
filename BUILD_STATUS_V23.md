# Estado de construcción — RUTA v23

- [x] Endpoints administrativos bajo autenticación y rol `admin`.
- [x] Resumen agregado de operación (conductores, viajes, cupo e incidentes abiertos).
- [x] Directorio operativo de conductores con campos mínimos.
- [x] Historial de medidas administrativas.
- [x] Registro transaccional de advertencia/suspensión.
- [x] Levantamiento transaccional de suspensión; si el cupo está lleno, se rechaza y la medida permanece activa.
- [x] Consulta limitada de viajes sin PII del pasajero ni chat.
- [x] Panel web con resumen, directorio y acciones administrativas.
- [x] Migración 015 e índices.
- [x] Guion de escenarios de integración.
- [ ] Aplicar migraciones 000–015 en PostgreSQL real.
- [ ] Pruebas de integración con roles y concurrencia.
- [ ] Build TypeScript/Vite completo con dependencias instaladas.
- [ ] Revisión visual y pruebas Android.

No declarar listo para producción hasta completar los pendientes.
