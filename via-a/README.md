# Vía A: herramienta a escala

El usuario elige lugar, variable y temporada; ve la serie 1981-2025, el cambio por década con su rango del 95 % y si es significativo. Corre entera en el navegador contra NASA POWER, sin servidor ni clave.

La escena abre con las 22 ciudades del norte de México que tienen 250 mil habitantes o más (D30). Cada una se muestra completa, con su silueta real y sin sectores. El dato no es de la ciudad: es de la celda de MERRA-2 que la contiene (unos 60 km), y por eso los textos dicen "en la región de".

## Abrirla

Desde la raíz del repositorio, con el servidor de Mario:

```bash
python servir.py
```

Luego abrir <http://localhost:8000/via-a/>. Así cargan el diseño y la escena de `compartido/` y funciona el enlace a la Vía B. Un enlace con `#lat=29.07&lon=-110.97&var=T2M_MIN&mes=7` abre directo en ese caso (sirve para las demos grabadas).

Si se sirve solo la carpeta `via-a/`, faltan los tokens, los componentes y la escena: la página no funciona. Siempre se sirve desde la raíz.

Sin WebGL o sin mapa, el selector de ciudad, las coordenadas, la tabla y el resultado siguen funcionando.

## Archivos

| Archivo | Qué hace |
|---|---|
| `index.html`, `css/estilos.css` | Página y lo propio de Región; la maqueta común viene de `compartido/termico.css` |
| `js/tendencia.js` | Theil-Sen + intervalo del 95 % y Mann-Kendall. Réplica de scipy 1.18 y pymannkendall |
| `js/power.js` | Llamada a POWER, definiciones de las cinco variables y armado de la serie anual. Si NASA tarda más de 8 segundos y hay copia de la ciudad, usa la copia y lo avisa |
| `js/app.js` | Une todo: lugar, variable y temporada, "Usar mi ubicación", veredicto, estados de carga y error, CSV, enlace e impresión |
| `js/escenario.js` | La escena: el planeta de noche, el norte y sus ciudades, la cámara y el contorno de la celda de MERRA-2 |
| `js/ciudades3d.js` | Las ciudades como piezas completas con su silueta real. También las usa la portada |
| `js/consola.js`, `js/escala.js` | Variable, temporada y escala del cambio por década |
| `js/norte.js` | Tabla de las 22 ciudades con las cinco variables |
| `datos/<ciudad>.json` | Copia de POWER de cada ciudad |
| `datos/ciudades.json`, `datos/siluetas.geojson` | Punto, población, superficie y contorno de cada ciudad (INEGI, Censo 2020) |
| `datos/norte.json` | Cambio por década de las 22 ciudades, cinco variables y 13 temporadas, con el mismo cálculo de la página |
| `datos/escena/` | Fotografías de fondo (Blue Marble, Black Marble y Sentinel-2) con el tono cambiado. No son datos |
| `procesamiento/`, `datos/descargar.py` | Los programas que hacen lo anterior |
| `pruebas/` | Prueba de igualdad JavaScript contra Python |

## Cómo decide el veredicto

- **Significativo:** p de Mann-Kendall menor que 0.05.
- **Sin evidencia suficiente todavía:** p de 0.05 o más. Se muestran igual la pendiente y su rango.
- El p no está ajustado y la tarjeta lo dice ("exploratorio").
- Año completo usa el valor anual que publica POWER (llave 13). Para `T2M_MIN` y `T2M_MAX` ese valor es el extremo del año, no un promedio. Ver `docs/DECISIONES.md`, D06.

## Pruebas

```bash
pip install -r requirements.txt          # desde la raíz del repo
python via-a/pruebas/generar_casos.py    # casos de referencia con Python
node via-a/pruebas/probar_tendencia.cjs  # compara JavaScript contra Python a tres decimales
```

Último resultado: 119 casos (15 series reales de Hermosillo y 104 sintéticas), 0 fallos. Además, probado en un navegador real con POWER en vivo (Hermosillo, Mexicali, Phoenix y un punto del Pacífico) y con el mapa cargando.

## Rehacer los datos

```bash
python via-a/procesamiento/ciudades.py        # qué ciudades entran y su silueta (INEGI)
python via-a/datos/descargar.py --todas       # copias de NASA POWER
node via-a/procesamiento/resumir.cjs          # norte.json, con el cálculo de la página
python via-b/procesamiento/metadatos.py       # procedencia
python via-a/procesamiento/revelar.py         # fotografías de fondo
```

La lista de ciudades sale de la población, sin mirar ninguna tendencia. Si cambian los datos o la escena, también se rehacen las capturas de la portada con `python compartido/portada/capturar.py`.

## Pendiente

- [x] Respaldos guardados de las 22 ciudades.
- [ ] Visto bueno de Navarrete a D29 (diseño) y D30 (ciudades).
- [x] Segunda ciudad: Mexicali (D12, cerrada).
- [x] Usa el componente compartido `compartido/serie-anual.js`, sin forzar el cero en el eje porque grafica valores absolutos.
- [x] D07 cerrada: p sin ajuste, umbral 0.05.
- [x] El enlace "Ver dentro de Hermosillo" abre `via-b/index.html`.
