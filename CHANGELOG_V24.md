# RUTA v24 — Supervisión operativa de viajes

## Incorporado
- Endpoint administrativo `GET /api/admin/drivers/monitor/rides`, protegido por autenticación y rol admin al montarse bajo `/api/admin/drivers`.
- Lista viajes aceptados/en curso y cancelaciones de las últimas 24 horas.
- Devuelve estados, trayecto, distancia, tarifa congelada, hora de aceptación/llegada/inicio y duración transcurrida.
- Consulta la última ubicación publicada por el conductor asignado mediante `LEFT JOIN LATERAL`.
- Clasifica GPS como `current` (hasta 30 s), `stale` (más de 30 s) o `no_location`.
- La interfaz administrativa actualiza el tablero cada 10 segundos.
- Las coordenadas solo se exponen al administrador para viajes activos y cuando la señal tiene 30 segundos o menos.
- Se excluyen identidad/teléfono del pasajero, contenido del chat, geometría completa de ruta y documentos personales.

## Decisiones de privacidad
- El endpoint no devuelve coordenadas para viajes cancelados ni otros estados terminales.
- Solo se toma ubicación cuyo `user_id` coincide con `rides.driver_id`.
- Respuesta marcada `Cache-Control: no-store`.
- La edad de señal se muestra explícitamente; no se presenta una ubicación antigua como actual.
- Los minutos transcurridos son métricas descriptivas, no una declaración automática de retraso: RUTA aún no tiene un SLA de llegada aprobado.

## Pendiente de validación externa
- Aplicar migraciones 000–015 en PostgreSQL real.
- Ejecutar consultas con datos de prueba y verificar permisos de admin frente a pasajero/conductor.
- Prueba de integración de GPS reciente, vencido, ausente y ubicación de otro usuario.
- Build completo API y web con dependencias instaladas.
- Pruebas visuales en Android y escritorio.
