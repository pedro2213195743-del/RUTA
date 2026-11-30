# RUTA v20

- Endurece la migración de ciclo de vida para congelar cotización desde la misma operación de aceptación.
- Impide insertar viajes directamente en estados posteriores a `available`.
- Restringe la asignación inicial del conductor a la transición `available -> accepted`.
- Hace inmutables las marcas de tiempo de aceptación, llegada, inicio y finalización una vez establecidas.
- Añade una prueba de integración PostgreSQL reproducible para transiciones, inmutabilidad y bitácora.
- Añade documentación de aplicación y alcance de las pruebas.
