# RUTA v25 — Centro de reportes e indicadores

Se incorpora un panel de reportes para administradores con rango de fechas, agrupación diaria/semanal/mensual, indicadores de actividad, cancelaciones, tiempos operativos, importe bruto de servicios completados, ranking de conductores y exportación CSV. Se agregan índices para soportar las consultas.

La demanda por municipio no se muestra porque el esquema actual no almacena municipios validados. Los importes son tarifas brutas de viajes completados, no ingresos de plataforma.

## v25.1 — endurecimiento de CSV
- Se neutralizan celdas de texto potencialmente interpretables como fórmulas en Excel.
- Se difiere la revocación de la URL temporal hasta después de iniciar la descarga.
