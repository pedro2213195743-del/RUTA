# Estado de compilación y validación — RUTA v21

- Cambio de API: reintentos idempotentes para inicio, finalización y cancelación del mismo viaje.
- Migración SQL 013: índice único parcial para máximo un viaje activo por conductor; incluye preflight para datos históricos duplicados.
- Prueba SQL de integración: incluida; pendiente de ejecución en PostgreSQL real.
- Prueba HTTP concurrente con dos conductores / dos viajes: procedimiento documentado; pendiente.
- Transpilación sintáctica TypeScript/TSX: pendiente de ejecutar en esta entrega.
- Compilación integral: no certificada; requiere dependencias instaladas.
- Android, Firebase, Google Routes y despliegue: no probados en esta entrega.
- Netlify: no desplegado.
