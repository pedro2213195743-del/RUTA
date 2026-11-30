# RUTA v25.1 — endurecimiento de exportación CSV

## Cambio
- La exportación CSV antepone un apóstrofo a valores de texto que comienzan (incluidos espacios o caracteres de control iniciales) con `=`, `+`, `-` o `@`. Esto reduce el riesgo de que nombres manipulados sean interpretados como fórmulas al abrir el archivo en Excel u otra hoja de cálculo.
- Los valores numéricos permanecen numéricos.
- La URL temporal del archivo se revoca después de iniciar la descarga, evitando revocarla en la misma instrucción del clic.

## Validación
- Transpilación sintáctica de 15 archivos TypeScript/TSX: 0 diagnósticos.
- No se pudo completar `npm install` dentro del tiempo disponible; no hay `node_modules`, por lo que no se declara un build completo de TypeScript/Vite.
- No hay PostgreSQL, Docker ni Gradle disponibles en este entorno. La migración 016 y las pruebas de integración requieren un entorno con PostgreSQL.

## Prueba manual de exportación
1. En una base de pruebas, usar un nombre de conductor que comience con `=`, por ejemplo `=1+1`.
2. Generar el reporte y exportar CSV.
3. Abrir el CSV en Excel; el nombre debe aparecer como texto literal y no ejecutar una fórmula.
4. Confirmar que cantidades y tarifas se conservan como valores numéricos.
