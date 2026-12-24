# Recorrido de accesibilidad (A15)

Fecha: 15 de noviembre de 2026. Navegador: Chromium del panel de vista previa, 1366 px y 800 px.
Norma de referencia: ISO/IEC 40500 (WCAG 2.2 AA). Esto es evidencia de revisión, no una certificación.

## Cómo se hizo

1. **Revisión automática de cada ruta**: nombres accesibles, encabezados, regiones, ids repetidos,
   referencias ARIA rotas, imágenes sin texto alternativo, tamaño de objetivos y contraste de cada texto
   visible. El script vive en `.claude/auditar.js` (no se publica).
2. **Recorrido con teclado** de la Vía A de principio a fin, solo con Tab, flechas, Inicio, Fin, Enter
   y Escape, anotando el orden del foco y si el foco se ve.
3. **Lector de pantalla**: se revisó qué se anuncia (regiones `aria-live`, `role="status"` y
   `role="alert"`) leyendo el árbol de accesibilidad. No se usó un lector de pantalla real (NVDA o
   VoiceOver); queda pendiente para C7 o para una revisión manual.

## Resultados por ruta

| Ruta | Encabezados | Salto al contenido | Sin nombre | Contraste bajo | Estado |
|---|---|---|---|---|---|
| `/` | h1, h2 sin saltos | Sí, a `#contenido` | 0 | 0 | Pasa |
| `/via-a/` | h1, h2, h3 sin saltos | Sí, a `#resultado` | 0 de 42 enfocables | 0 | Pasa tras las correcciones |
| `/via-b/` | h1, h2, h3 sin saltos | Sí, a `#contenido` (desde B1) | 0 | 0 | Pasa tras B1 |
| `/metodo/` | h1, h2, h3 sin saltos | Sí, a `#contenido` | 0 de 25 enfocables | 0 | Pasa |
| `/404.html` | h1 | Sí, a `#contenido` | 0 | 0 | Pasa |

## Orden del foco en la Vía A

Saltar al contenido → marca → Región → Hermosillo → Método → globo → Acercar → Alejar → créditos del
mapa → ciudades → Usar mi ubicación → latitud → longitud → Usar este punto → variable (flechas entre
opciones) → temporada (flechas, Inicio y Fin) → gráfica (flechas, Inicio y Fin anuncian cada año) →
Ver datos en tabla → Descargar datos → Copiar enlace → Imprimir resultado → Ver dentro de Hermosillo →
glosario → fuentes del pie. El foco se ve en todos.

## Correcciones hechas

| Hallazgo | Corrección |
|---|---|
| Toda la sección del resultado estaba en `aria-live`: un lector leería tarjeta, cifras y gráfica en cada cambio | Un solo `role="status"` con el veredicto en una frase ("Significativo. Sube 0.38 °C por década, Hermosillo, Sonora, la temperatura mínima de julio.") |
| El lector anunciaba el globo como "Map", en inglés | Nombre en español que explica cómo moverlo con teclado, en la Vía A y en la Vía B |
| Los botones Acercar y Alejar del globo no mostraban el foco de la plataforma | Contorno de `--foco` en los controles y en el lienzo del mapa |
| Los fondos oscuros de la portada, el escenario y el 404 eran solo un degradado | Color de respaldo `--superficie` debajo del degradado |

## Segundo recorrido: la interfaz de D29 (24 de diciembre de 2026)

Todo lo anterior describe la interfaz previa a D29. Este recorrido es de la actual, solo con teclado, en Microsoft Edge a
1366 y 390 px. Un guion pulsa Tab hasta salir de la página y en cada parada comprueba que el elemento tenga nombre, que el
foco se vea (compara los píxeles con y sin él), que esté dentro de la ventana y que nada lo tape. Una versión de este
recorrido corre en cada PR, a tres tamaños: las pruebas "teclado" de `pruebas/e2e/accesibilidad.spec.js`.

| Ruta | Paradas a 1366 px | Paradas a 390 px | Estado |
|---|---:|---:|---|
| `/` | 11 | 11 | Pasa |
| `/via-a/` | 53 | 49 | Pasa |
| `/via-b/` | 43 | 38 | Pasa tras las correcciones |
| `/via-b/` con un expediente abierto | 33 | 15 | Pasa tras las correcciones |
| `/metodo/` | 31 | 31 | Pasa |
| `/404.html` | 8 | 8 | Pasa |

**Orden en Región:** saltar al contenido → marca → Región → Hermosillo → Método → mapa (en celular, "Explorar en 3D") →
variable y temporada (flechas entre opciones) → selector de ciudades → Usar mi ubicación → controles de la escena →
latitud → longitud → Usar este punto → gráfica (flechas) → Ver datos en tabla → Descargar datos → Copiar enlace → Imprimir
resultado → Ver dentro de Hermosillo → créditos del fondo → las 22 ciudades de la tabla → Hermosillo, sector por sector →
glosario → pie.

**Orden en Hermosillo:** los mismos cinco primeros → escena (en celular, "Explorar en 3D") → qué muestra la escena (flechas)
→ selector de sector → Usar mi ubicación → controles de la escena → los ocho sectores de la lista → Ver todos los datos en
tabla → créditos → Exportar nombres → los siete botones de ordenar → los ocho sectores de la tabla → pie.

| Hallazgo | Corrección |
|---|---|
| En celular la tabla de sectores escondía su encabezado, pero sus siete botones seguían recibiendo el foco | Quedan a la vista en una fila que se desliza; sirven también con el dedo |
| En las filas que se deslizan (índice del expediente, variables y meses en celular), lo enfocado podía asomar apenas | `componentes.js` lo trae completo a la vista |
| Lo que se tocaba antes de que llegaran los datos ("Una semana", "Explorar en 3D", ordenar la tabla) se perdía | Se respeta en cuanto llegan, o el botón sale cuando ya responde |

## Pendiente

- **Lector de pantalla real**: NVDA en Windows y VoiceOver en iPhone (C7 automatiza axe; lo manual
  queda para quien tenga los dispositivos).
