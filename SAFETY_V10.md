# RUTA v10 · Seguridad y confianza

## Funciones incluidas en el código

- **SOS durante el viaje:** pasajero o conductor participante puede registrar una alerta únicamente cuando el servicio está `accepted` o `in_progress`. Guarda hora, usuario, viaje y coordenadas GPS cuando el dispositivo las entrega. Aplica un enfriamiento de 30 segundos por usuario y viaje para reducir duplicados. Notifica al otro participante y a las cuentas administrativas registradas en `auth_phone_identities`.
- **Compartir viaje:** crea un token criptográficamente aleatorio de 256 bits. La base de datos guarda únicamente SHA-256 del token. El enlace expira a las 12 horas, puede revocarlo quien lo creó y muestra solo origen, destino, estado y última ubicación del conductor durante el viaje activo. No expone nombres ni teléfonos. La página pública se actualiza cada 20 segundos.
- **Reportar incidente:** categorías de seguridad, conducta, vehículo, pago, ruta u otro; texto de 10 a 2000 caracteres; acceso exclusivo a participantes del viaje. Los reportes quedan privados y pueden ser revisados/cambiados de estado por administración.
- **Panel de administración:** lista incidentes y alertas SOS, con vínculo a Maps cuando la alerta incluyó GPS.

## Migración

Ejecutar después de la migración `008_ride_ratings.sql`:

```bash
psql "$DATABASE_URL" -f migrations/009_safety_and_trip_sharing.sql
```

## Rutas API

- `POST /api/rides/:id/sos` `{ "location": { "latitude": 19.0, "longitude": -98.0 } }` (location opcional)
- `POST /api/rides/:id/incidents` `{ "category": "safety", "description": "..." }`
- `POST /api/rides/:id/share`
- `DELETE /api/rides/:id/share/:shareId`
- `GET /api/public/trips/:token` (página pública temporal, sin autenticación)
- `GET /api/admin/security/incidents` (rol admin)
- `PATCH /api/admin/security/incidents/:id` `{ "status": "reviewing", "adminNotes": "..." }` (rol admin)

## Límites y seguridad operativa

- **SOS no llama al 911.** La interfaz lo aclara y recomienda llamar directamente si existe peligro inmediato. La notificación push depende de que Firebase esté configurado y que los dispositivos tengan tokens FCM vigentes. El evento queda en base de datos aunque push no esté configurado.
- La localización GPS es opcional para registrar SOS: si se deniega o falla, la alerta se guarda sin coordenadas. No se inventa ubicación.
- El enlace compartido es un recurso de acceso temporal: debe enviarse solo a una persona de confianza. No debe publicarse en redes. Puede revocarse desde la sesión que lo creó.
- La página de seguimiento usa la URL del servidor API (`req.protocol` y `Host`), por lo que el proxy de producción debe conservar el host público correcto y servir HTTPS. `trust proxy` ya está habilitado en Express; configura el proxy para que no acepte encabezados `Host` arbitrarios.
- El panel administrativo solo muestra alertas/reportes; no es un centro de despacho de emergencias ni sustituye protocolos humanos de atención.
- Antes de producción: ejecutar migraciones, revisar permisos y políticas de retención de datos, configurar FCM, TLS, límites de solicitudes, auditoría, pruebas de integración y pruebas en dispositivos reales.


## Endurecimiento de seguridad (v11)
- Los enlaces de compartir viaje usan `APP_PUBLIC_URL` configurada por el servidor; no confían en `Host` ni `X-Forwarded-Host` del cliente.
- La vista pública añade cabeceras para impedir almacenamiento en caché, indexación y filtración de URL de referencia.
- Las notificaciones SOS/incidentes son best-effort: el guardado de la alerta/reporte no se convierte en error por un fallo posterior de FCM.
