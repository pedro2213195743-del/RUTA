# Estado de validación — RUTA v22

- Revisión de cálculo de tarifa en `src/routes/mobility.ts`: actualizado a centavos enteros y cálculo único por alternativa.
- Migración 014: añadidas restricciones de integridad para cotizaciones y viajes, con preflight que falla ante registros históricos inconsistentes.
- Prueba SQL de integración: añadida; pendiente de ejecución en PostgreSQL real.
- Transpilación sintáctica TypeScript/TSX: pendiente de comprobación en este paquete.
- Compilación integral: no certificada; requiere dependencias instaladas.
- Google Routes, Firebase, Android y despliegue Netlify: no probados.
