# RUTA v23 — Operación administrativa y medidas disciplinarias

## Incluido
- Resumen operativo agregado de conductores, viajes, capacidad y reportes abiertos.
- Directorio de conductores con datos mínimos y filtro por estado.
- Consulta de medidas administrativas por expediente.
- Registro de advertencias y suspensiones con motivo y administrador responsable.
- Levantamiento de medidas con nota obligatoria; la reactivación respeta el cupo máximo de 30.
- Consulta de los últimos 100 viajes sin exponer nombres de pasajeros, teléfonos ni conversaciones.
- Migración `015_admin_operations_and_sanctions.sql`.

## Privacidad y control
- Los endpoints están montados bajo `/api/admin/drivers` y requieren autenticación y rol admin.
- No se exponen contenidos de chat, números telefónicos ni enlaces de documentos en los listados operativos.
- Las fotografías de INE siguen disponibles únicamente mediante el flujo de URL firmada temporal ya existente.
- Una suspensión cambia el estado de la solicitud a `suspended`; los controles existentes que exigen estado `authorized` bloquean la operación del conductor.
- Levantar una suspensión no garantiza reactivación: si el cupo de 30 está lleno, la medida se levanta pero el expediente permanece suspendido hasta una reautorización administrativa segura.

## Pendiente de entorno
Aplicar migraciones 000–015 en una base PostgreSQL de pruebas y ejecutar pruebas HTTP con cuentas admin y driver. No se declara despliegue ni validación contra datos reales.
