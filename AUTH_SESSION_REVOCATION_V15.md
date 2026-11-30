# RUTA v15 — Revocación inmediata de sesiones

## Hallazgo
Los JWT tenían una vigencia de dos horas y el middleware validaba firma, emisor y audiencia, pero no volvía a consultar si la identidad telefónica seguía activa ni si conservaba el mismo rol. Una cuenta desactivada o cuyo rol cambiara podía conservar acceso hasta que venciera el token.

## Corrección
- Cada petición autenticada vuelve a consultar `auth_phone_identities` por `user_id`.
- Se exige `is_active = true`.
- El rol vigente en la base debe coincidir con el rol firmado en el JWT.
- Si la identidad fue desactivada, eliminada o cambió de rol, la petición se rechaza con HTTP 401 sin esperar las dos horas.
- Si PostgreSQL falla, el middleware falla de forma cerrada y pasa el error al manejador de Express; no concede acceso.

## Impacto y operación
Esta validación añade una consulta indexada a cada petición autenticada. `user_id` ya es UNIQUE en `auth_phone_identities`, por lo que la búsqueda debe resolver una sola fila. En producción conviene medir latencia y pool de conexiones.

## Pruebas pendientes
1. JWT válido + identidad activa + mismo rol: permitir.
2. Identidad `is_active=false`: 401.
3. Rol cambiado después de emitir JWT: 401.
4. Identidad eliminada: 401.
5. PostgreSQL no disponible: no conceder acceso; devolver error de servidor.
6. Verificar que una cuenta de conductor no autorizado sigue bloqueada por los controles de expediente en endpoints de viajes.
