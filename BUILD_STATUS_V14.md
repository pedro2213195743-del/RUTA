# Estado de construcción RUTA v14

## Entregado en código
- Limitación transaccional de frecuencia GPS: una actualización por conductor/viaje cada 3 segundos.
- Migración 010 con índices y función de retención/borrado de coordenadas.
- Documentación de política, activación del job y pruebas de aceptación.

## No verificado todavía
- Migración 010 no se ha ejecutado contra PostgreSQL real.
- No se ha configurado un scheduler; la purga no ocurrirá automáticamente hasta programar la función.
- No se han ejecutado pruebas de concurrencia con varias instancias API.
- No se ha completado build TypeScript integral ni pruebas Android.

## Estado
Paquete de desarrollo, no producción. Aplicar migración 010 y configurar el job horario antes de considerar activa la política de borrado.
