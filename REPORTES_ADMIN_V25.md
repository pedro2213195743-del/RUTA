# RUTA v25 — Centro de reportes e indicadores

## Incluye
- Endpoint protegido `GET /api/admin/drivers/reports?from=AAAA-MM-DD&to=AAAA-MM-DD&groupBy=day|week|month`.
- Resumen de solicitudes, estados, cancelaciones y tasa de cancelación.
- Importe bruto de viajes completados y ranking de conductores. No se presenta como ingreso de RUTA: no hay comisión configurada.
- Promedios de aceptación, llegada e inicio-fin, solo con timestamps disponibles.
- Serie temporal y exportación CSV desde el panel administrativo.
- Zona horaria explícita `America/Mexico_City`, periodo máximo de 367 días naturales.
- Índices para consultas por fecha y eventos de cancelación.

## Límites de datos
- La tabla `rides` no almacena un municipio de origen/destino validado. El reporte no adivina municipios a partir de etiquetas o coordenadas. La demanda municipal queda pendiente hasta incorporar una captura validada o una resolución geográfica confiable.
- Los tiempos son promedios de los registros que tienen ambas marcas de tiempo; no se imputan valores faltantes.
- Los viajes se agrupan por fecha de creación; importes y métricas de completados corresponden a viajes de esa cohorte que están completados al consultar.
- El importe bruto es la suma de tarifas congeladas de viajes completados; no es ingreso neto ni utilidad.

## Aplicación
1. Respaldar la base de datos.
2. Aplicar `migrations/016_admin_reporting_indexes.sql` después de la migración 015.
3. Desplegar API y web.
4. Entrar con rol administrador, elegir periodo y generar reporte.

## Pendiente de validación
- Ejecutar migración e índices en PostgreSQL real.
- Verificar agregaciones con datos de prueba que cubran todos los estados y límites de fecha/huso horario.
- Probar acceso denegado para pasajero y conductor, y acceso permitido para administrador.
- Build TypeScript/Vite y pruebas HTTP end-to-end.
- Validar descarga CSV y visualización en móvil/Android.

No declarar listo para producción hasta completar esas pruebas.
