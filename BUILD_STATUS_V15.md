# Estado de construcción RUTA v15

## Cambio
Se incorporó revocación efectiva de JWT: cada petición autenticada verifica contra PostgreSQL que la identidad telefónica siga activa y conserve el rol con el que se emitió el token.

## Verificación
- Inspección del middleware: la verificación criptográfica ocurre antes de consultar la identidad.
- Identidad inexistente, inactiva o con rol distinto: se rechaza con 401.
- Fallo de base de datos: se propaga al manejador de errores; no hay fallback que permita el acceso.
- Pendiente: pruebas de integración con PostgreSQL y pruebas HTTP con tokens reales.
- Pendiente: build TypeScript completo con dependencias instaladas.

## Consideraciones
El cambio añade una consulta a PostgreSQL por petición autenticada. El índice UNIQUE existente en `auth_phone_identities.user_id` soporta la búsqueda.

## Estado
Paquete de desarrollo. No desplegado ni certificado para producción.
