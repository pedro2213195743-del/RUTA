# RUTA v9 — Calificaciones recíprocas

## Qué incorpora
- Pasajero califica al conductor y conductor califica al pasajero después de completar el viaje.
- Escala de 1 a 5 estrellas y comentario opcional de hasta 500 caracteres.
- Una evaluación por participante y por viaje.
- Solo participantes del viaje pueden consultar o enviar su evaluación.
- El backend calcula promedio y número de evaluaciones recibidas del usuario evaluado.
- El conductor verá su último viaje completado pendiente de calificar; al enviar la evaluación, vuelve a la lista de servicios.

## Instalación
1. Ejecuta la migración `migrations/008_ride_ratings.sql` en PostgreSQL.
2. Despliega backend y frontend.
3. Prueba con dos cuentas reales: completar un viaje, calificar desde ambas cuentas y verificar que un segundo envío devuelve conflicto (HTTP 409).

## Restricciones
No se permite calificar viajes no completados, usuarios ajenos al servicio ni a uno mismo. La restricción única de base de datos evita duplicados incluso con solicitudes simultáneas.

## Estado de validación
Paquete ZIP validado. No se ejecutó una compilación TypeScript/Vite ni una prueba contra PostgreSQL en este entorno. No afirmar que está desplegado o probado en dispositivos.
