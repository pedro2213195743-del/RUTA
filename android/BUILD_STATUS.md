# Estado de compilación RUTA Android

- Proyecto Kotlin/Android integrado con la web React.
- Servicio foreground de ubicación (`foregroundServiceType=location`) incorporado.
- Permisos de ubicación y servicio foreground declarados.
- Comunicación de ubicación al endpoint autenticado `/api/rides/:id/location` cada ~5 segundos.
- Notificación persistente mientras el servicio comparte ubicación.
- Inicio y parada del servicio enlazados al estado del viaje en la interfaz React.

**No se ha generado APK ni se ha confirmado compilación en este entorno.** No se encontró una instalación local de Gradle/Android SDK al preparar esta entrega. La compilación y pruebas en dispositivos físicos son obligatorias antes de distribuirla.
