# RUTA v16 — Endurecimiento del almacenamiento de INE

## Cambio aplicado

- Se añadió `deletePrivateObject()` al adaptador S3 compatible.
- Al reemplazar frente o reverso de INE, la API conserva el objeto anterior mientras prepara la nueva carga y actualiza la referencia dentro de una transacción.
- Después del `COMMIT`, intenta borrar el objeto anterior. Si el proveedor de almacenamiento falla, la sustitución confirmada se mantiene y se registra un error para limpieza posterior.
- Si falla la transacción o la solicitud deja de ser elegible durante el bloqueo, se intenta borrar el objeto nuevo para evitar cargas huérfanas.
- El endpoint administrativo que emite URL temporal añade `Cache-Control: no-store, private, max-age=0` y `Pragma: no-cache` a la respuesta JSON.
- Las URLs firmadas siguen limitadas a 60 segundos y el endpoint permanece detrás de `authenticate` + `requireAdmin`.

## Límites conocidos

- La eliminación de objetos después del `COMMIT` es de mejor esfuerzo. Una indisponibilidad de S3/MinIO puede dejar objetos huérfanos; se requiere un proceso de reconciliación periódico que compare claves del bucket con `driver_documents.storage_key`.
- La cabecera `no-store` protege la respuesta de la API, pero no puede revocar una URL firmada que ya fue emitida; seguirá siendo válida hasta su vencimiento (60 segundos).
- El bucket debe permanecer privado y con bloqueo de acceso público en el proveedor. La configuración del proveedor debe verificarse antes de cargar documentos reales.
- Este cambio no sustituye el aviso de privacidad integral, consentimiento informado, política de conservación ni el procedimiento de derechos ARCO.

## Validación realizada

- Revisión del flujo de carga, reemplazo y acceso administrativo.
- Transpilación sintáctica de archivos TypeScript/TSX con TypeScript global.
- Integridad del ZIP mediante `unzip -t`.

## Validaciones pendientes

- Build completo con dependencias instaladas.
- Pruebas de integración con PostgreSQL y MinIO/S3.
- Verificar borrado de objetos ante reemplazo, rollback, timeout y caída del proveedor.
- Confirmar políticas IAM/bucket y revisar URLs firmadas desde un navegador/dispositivo real.
