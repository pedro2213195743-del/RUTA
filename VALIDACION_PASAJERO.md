# RUTA — entrega de interfaz pasajero y seguimiento

## Incluido en esta versión

- Alta de pasajero por SMS con consentimiento.
- Inicio de sesión y selección de pantalla según rol guardado en sesión.
- Solicitud obligatoria de ubicación GPS del pasajero antes de cotizar.
- Mapa de Google centrado en el punto de recogida o destino seleccionado.
- Búsqueda de destinos con Google Places (New); el backend descarta resultados sin coordenadas válidas.
- Cotización con Google Routes, mostrando alternativas disponibles, metros/km, duración y precio.
- Selección explícita de ruta, cantidad de pasajeros (máximo cinco) y solicitud del viaje.
- Seguimiento de estado por polling HTTP cada cinco segundos mientras el pasajero mantiene la pantalla abierta.
- Panel para conductores autorizados: lista de viajes, aceptación, inicio, finalización y envío GPS cada cinco segundos en primer plano.
- Endpoint de estado del viaje para el pasajero y endpoint del viaje activo para el conductor.
- Protección de lectura de ubicación: cada participante recibe la ubicación de la otra parte, no su propia última coordenada.
- Los endpoints de consulta de viajes disponibles/activos verifican que el conductor esté autorizado.

## Regla de tarifa conservada

`precio_mxn = redondear(metros * 0.015, 2)`

La tarifa es $15 MXN/km, calculada sobre metros reales de Google Routes. No se redondean kilómetros al alza. La API toma la cotización almacenada en servidor al crear el viaje; el cliente no puede enviar un precio arbitrario. El precio guardado no cambia cuando el conductor acepta.

## Validación efectuada en este entorno

- ZIP original extraído y estructura revisada.
- Comprobación estática de TypeScript/JSX de la interfaz mediante el compilador TypeScript global y declaraciones temporales de módulos React/Lucide: sin errores de sintaxis ni de tipos de la aplicación detectados en esa comprobación.
- No fue posible instalar dependencias npm: `npm install` agotó el tiempo disponible.
- Por lo anterior no se pudo ejecutar el build real de Vite/React ni el build de Node/Express con las dependencias oficiales instaladas.
- No se ejecutaron pruebas de integración con Twilio, Google Maps, PostgreSQL o MinIO.

## Límites conocidos

- El seguimiento usa consultas HTTP cada cinco segundos; no usa WebSockets.
- El GPS del conductor se comparte únicamente mientras el panel web esté abierto y en primer plano. Para operación móvil confiable en segundo plano se necesita una app Android con servicio foreground, permisos de ubicación y manejo de reconexión.
- El mapa web muestra el punto de recogida/destino, pero no dibuja la polilínea codificada de cada alternativa dentro del mapa. Las alternativas y sus distancias/precios sí se muestran; el enlace de navegación abre Google Maps, que puede elegir una ruta distinta. La tarifa RUTA sigue siendo la de la alternativa cotizada.
- No hay chat, notificaciones push, cambio de destino durante el viaje ni app Android nativa en esta entrega.
- No usar con datos reales ni publicar hasta completar build real, pruebas de seguridad, aviso de privacidad integral, configuración de cuotas/restricciones de Google y Twilio, HTTPS y pruebas operativas.
