# Vía B · Explorador de Hermosillo

Datos reales de MODIS sobre sectores analíticos construidos con AGEB urbanas de INEGI (ver "Qué es real y qué es de prueba").
HTML, CSS y módulos ES sin build.

## Qué es real y qué es de prueba

`config.js` elige la carpeta: `datos/reales/` (por defecto) o `datos/prueba/`.

| Parte | Con `datos/reales/` |
|---|---|
| Vista "Una semana" de la escena, lectura de cada celda y sección "Una semana" del expediente | Real, solo visual: MODIS Terra MOD11A2 desde NASA GIBS |
| Vista "Cambio por década" de la escena (la inicial) | Real: la variante primaria de `resultados.csv` |
| Serie 2001-2025, pendiente, intervalo, p, FDR, semáforo y curva de variantes | Real: MOD11A2, MYD11A2, MOD21A2 y MYD21A2 v061 originales con filtro QC (Planetary Computer, D25), procesado con `procesamiento/procesar.py` |
| Ciclo diario y nivel | Real, MOD11 y MOD21 (D26) |
| Polígonos de los ocho sectores | Sectores analíticos de SunCity (D22): 585 AGEB urbanas de INEGI agrupadas por rumbo, con el Río Sonora como barrera. No son divisiones oficiales. Método en [docs/SECTORIZACION.md](../docs/SECTORIZACION.md) |
| Paso de píxeles de MODIS a sectores | Media ponderada por el área exacta de cada píxel nativo de 926 m dentro del polígono (D25); el mapa del navegador usa la misma idea sobre la rejilla de GIBS (D23) |
| Referencias de desierto | Bloques de píxeles de matorral abierto, pastizal o suelo desnudo elegidos con criterios fijos de NDVI, cobertura, elevación, distancia y disponibilidad (D27, **pendiente de aprobación** de Navarrete y Mario). La diferencia se mide contra su media; `ref_b` usa el bloque más cercano |
| Población y NDVI | Población del Censo 2020 por AGEB; NDVI de temporada de MOD13Q1 v061 |
| Cotejo de Yale y zoom de ECOSTRESS | Sin dato: Yale llega con el export de Earth Engine y ECOSTRESS con AppEEARS (D10) |
| Línea base anterior (GIBS y RA) | Conservada en `datos/linea_base/2026-12-11_gibs_ra/`; la interfaz no la lee |

Para regenerar: `sectorizacion/referencias.py`, `sectorizacion/sectorizar.py`, `exportar_pc.py` y `procesar.py`, todos en `via-b/procesamiento/` (detalle en su README).

Para abrirla, desde la raíz del repositorio:

```sh
python servir.py
```

Los datos de prueba se rehacen con `python -m pip install -r requirements.txt` y
`python via-b/datos/prueba/generar_prueba.py`.

Abrir <http://localhost:8000/via-b/>. Si el puerto está ocupado, usar
`python servir.py 8001` y abrir <http://localhost:8001/via-b/>.
El servidor fija los tipos MIME para Windows y desactiva la caché.
Sirve siempre la raíz del repositorio, incluso al ejecutarlo desde otra carpeta
con la ruta al script (por ejemplo, `python C:\dev\suncity\servir.py 8001`).
Detenerlo con `Ctrl+C`.

MapLibre, las fuentes, el fondo y los trazos se sirven desde el propio sitio. Solo la vista "Una semana" y la
sección del mismo nombre necesitan conexión, a NASA GIBS; sin ella, la página lo dice y ofrece reintentar, y el cambio
por década sigue disponible.
No abrir como `file://`. Sin WebGL, la lista, la tabla y el selector siguen abriendo cada sector.
Tocar un sector en la escena o en la lista, o elegirlo en el selector, abre el expediente; Cerrar o Escape
lo cierra. En pantallas anchas es un panel junto a la escena y en las angostas, una hoja modal.

## Archivos

- `index.html`, `estilos.css`: página y lo propio de Hermosillo. La maqueta común viene de
  `../compartido/termico.css`, y la barra, el pie, los avisos, los campos y los botones, de `../compartido/componentes.*`.
- `app.js`: une los módulos, los nombres y la dirección de la página.
- `datos.js`: lee y valida los archivos; `formato.js`: cifras y fechas.
- `escenario.js`: cámara, fondo nocturno, bloques de cada sector y rótulos. El motor 3D es `../compartido/escena.js`.
- `consola.js`: qué muestra la escena (cambio por década o una semana), el año, la semana y la escala.
- `expediente.js`: el panel de un sector.
- `../compartido/regla.js`: cada sector con su intervalo sobre un eje común; el cero es el desierto.
- `../compartido/lst-noche.js`: lee la capa de MODIS de NASA GIBS y traduce cada píxel a °C.
- `datos/escena/`: fotografía de fondo (Sentinel-2) y trazos de calles, hechos con `procesamiento/escena/revelar.py`. No son datos.
- `config.js`: único lugar donde cambiar `RUTA_DATOS` (por defecto `datos/reales/`).
- `datos/esquema.js`: único lugar donde se definen las columnas de los CSV
  y variantes admitidas. Cambiar los valores del mapa al recibir v4; conservar
  las claves internas. Mantener el objeto como JSON válido: también lo lee Python.
- `semaforo.js`: regla D16; p FDR < 0.05, signo de la pendiente primaria e IC 95 % del mismo lado de cero.
- `variantes.js`: las seis variantes de un sector sobre la misma regla del desierto.
- `datos/prueba/sectores.geojson`: seis polígonos urbanos y dos referencias esquemáticas.
- `datos/prueba/generar_prueba.py`: semilla fija, cálculo compartido y FDR entre
  sectores para cada variante; genera `serie.csv`, `resultados.csv`,
  `ciclo_diario.csv`, `nivel.csv` y `ecostress_zoom.json`.
- `datos/validar.py`: valida los CSV contra `datos/esquema.js`:
  `python via-b/datos/validar.py via-b/datos/prueba/`.
- `zoom-ecostress.js`: rejilla del sector definido en `config.js`; solo sale con datos de prueba, hasta que lleguen los de AppEEARS (D28).
- `ciclo-diario.js`: los cuatro pasos del satélite sobre un reloj de 24 horas, y el cotejo del signo diurno de Yale cuando haya datos.
- `datos/prueba/README.md`: recetas exactas de las variantes inventadas.
- `nombres.js`: nombre único para mapa, selector y expediente. Prioridad:
  personalizado en `localStorage`, oficial en `nombres.json` de la carpeta de datos,
  automático por rumbo del centroide. El botón del lápiz permite editar;
  Restaurar quita el nombre personal. Exportar nombres descarga un JSON para el equipo.
- `../compartido/serie-anual.js`: gráfica de la serie anual, compartida con la Vía A. Se recorre con
  las flechas y trae "Ver datos en tabla".

## Componente compartido

```js
import {dibujarSerieAnual} from '../compartido/serie-anual.js';
dibujarSerieAnual(contenedor, {anios, valores, resultado, unidad: '°C', aniosPunteados});
```

El resultado sigue el contrato compartido. Debe calcularse antes de dibujar,
excluyendo los años punteados. La gráfica excluye esos años del ancla mediana y
del dominio de la tendencia; no calcula estadística. La banda usa las pendientes
inferior y superior del IC 95 %, ambas ancladas en (mediana de años, mediana de
valores). No es una banda de predicción. Incluye línea horizontal en cero.

## Estado actual

El expediente incluye la serie año por año, el reloj de día y noche, las seis variantes, la semana
elegida, el nivel medio MOD11–MOD21 y la ficha del sector. La página abre con datos reales.
Esperan visto bueno los sectores (D22), MOD21 de 8 días (D26), las referencias de desierto (D27) y el
diseño (D29); D16 (semáforo) está cerrada. Para rehacer los datos, sigue
[la guía de procesamiento](procesamiento/README.md).
El umbral de 15 años y la regla de Aqua están registrados en D08 y D04.
Solo `con_deriva` incorpora 2020–2025; esos años quedan fuera del cálculo primario.
Las recetas sintéticas no establecen decisiones para los datos reales.

## Enlace directo a un sector

`/via-b/?sector=HMO-C` abre el expediente del sector con ese ID (`HMO-C`, `HMO-N`, `HMO-NE`, `HMO-SE`,
`HMO-S`, `HMO-SO`, `HMO-O` y `HMO-NO`; con datos de prueba, `S01` a `S06`). Si el ID no existe, se abre la escena.
El enlace usa el ID, no el nombre editable del sector. También admite:

- `variante=mod21`: la variante destacada en el expediente.
- `anio=2019&periodo=2019-06-02`: esa semana en la escena; con `vista=tendencia`, el cambio por década.

## Pruebas de aceptación

Desde la raíz del repositorio, con las dependencias de `requirements.txt` instaladas:

```sh
python via-b/pruebas/aceptacion.py
```

Por defecto usa `RUTA_DATOS` de `via-b/config.js`. Para elegir otra carpeta:

```sh
python via-b/pruebas/aceptacion.py via-b/datos/prueba/
```

Cada prueba muestra `PASA` o `FALLA` con el motivo; el resumen final y el código
de salida 1 indican si hay fallos. Las coincidencias de texto se señalan para
revisión manual.
