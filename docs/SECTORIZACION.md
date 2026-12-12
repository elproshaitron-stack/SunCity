# Sectorización de Hermosillo

Escrito el 11 de diciembre de 2026. Decisiones: D22 (sectores), D23 (celdas a polígonos) y D24 (dependencias) en [DECISIONES.md](DECISIONES.md). D15 sigue abierta para las referencias de desierto.

## 1. Diagnóstico de lo que había

| Tema | Estado anterior |
|---|---|
| Origen de las geometrías | `via-b/datos/prueba/sectores.geojson`: seis cuadros de 0.032° × 0.028° (unos 3.1 × 3.1 km, 9.7 km² cada uno) y dos cuadros de desierto, escritos a mano como datos de prueba. `procesar.py` y `exportar_gibs.py` los usaban por omisión también para los datos reales |
| Sistema de referencia | WGS84 geográficas (EPSG:4326). Áreas con la fórmula esférica (`exportar_gibs.py`) o autálica (`revisar_poligonos.py`) |
| Cobertura | 58 km² juntos, en el oeste y el centro. Dejaban fuera unos 147 km² de la mancha urbana (el norte, el noreste, todo el sur y el oriente) |
| Asignación térmica | Cada celda de la rejilla de GIBS entraba completa si su centro caía dentro del cuadro; 9 celdas por sector |
| Resolución | MODIS MOD11A2 y MYD11A2, compuestos de 8 días, leídos de NASA GIBS en Web Mercator nivel 7: celdas de unos 1.07 km a la latitud de Hermosillo, valores cuantizados a 0.6 K por la paleta (D18). Temporada junio a agosto (D14), 2001-2025 |
| Estadística | Diferencia nocturna sector − RA por año; Theil-Sen con IC 95 %, Mann-Kendall y Hamed-Rao, FDR de Benjamini-Hochberg entre sectores, semáforo D16, mínimo de 15 años (D08) y pendiente mínima detectable (C14). Todo esto depende de los polígonos y se recalculó; el método temporal no cambia |
| Mapa | MapLibre con relleno claro de 30 % sobre la capa de temperatura, borde blanco de 5 px, etiqueta en el centroide del primer anillo. Varias funciones (`centroide`, caja del mapa, `contiene`) leían solo `coordinates[0]` y fallaban con MultiPolygon |

## 2. Fuentes

| Fuente | Qué se usó | Versión | Licencia | Archivo |
|---|---|---|---|---|
| INEGI, Marco Geoestadístico, servicio `wscatgeo` v2 | 585 AGEB urbanas de la localidad 26-030-0001 (Hermosillo), con población del Censo 2020 | Marco Geoestadístico, diciembre de 2025 | Términos de libre uso de la información del INEGI | `via-b/datos/fuentes/hermosillo/inegi_agebu.geojson` |
| INEGI, mismo servicio | Límite del municipio 26-030, solo para distinguir territorios | Igual | Igual | `inegi_municipio.geojson` |
| OpenStreetMap (Overpass) | Cauce del Río Sonora; autopistas, troncales y primarias; nombres de colonias y fraccionamientos como referencia | Base del 12 dic 2026 01:05 UTC | ODbL 1.0 | `osm_barreras.geojson`, `osm_lugares.geojson` |
| NASA GIBS | MOD11A2 y MYD11A2, sin cambios respecto a D18 | Colección 6.1 | Uso libre de NASA | `via-b/datos/reales/export/` |

Huella SHA-256, dirección y fecha de cada descarga: `via-b/datos/fuentes/hermosillo/procedencia.json`.

**Lo que no estuvo disponible** (revisado el 11 dic 2026):

- **IMPLAN Hermosillo**: no se encontró una descarga vectorial pública de sectores o distritos de planeación. Los programas de desarrollo urbano se publican en PDF en el Boletín Oficial de Sonora. No se digitalizaron a mano para no inventar límites.
- **INEGI, Delimitación de Colonias (DCAH)**: no tiene un servicio por localidad como el de las AGEB. Las colonias del expediente son nombres de OpenStreetMap: 79 en toda la ciudad, una lista incompleta y marcada como tal.
- **Centro de población**: su polígono no está en un formato vectorial abierto.

Tres territorios que no se confunden:

| Territorio | Superficie | Uso |
|---|---|---|
| Municipio de Hermosillo | 16,936 km² | Ninguno en el cálculo |
| Centro de población (programa de desarrollo urbano) | Sin polígono abierto | Ninguno |
| Mancha urbana analizada: unión de las 585 AGEB urbanas de la localidad 0001 | 205.0 km², 855,503 habitantes, 11 partes | Es lo que se divide en sectores |

## 3. Método de sectorización (D22)

Los sectores son **sectores analíticos de SunCity**. No son divisiones administrativas oficiales y la interfaz lo dice en el expediente y al pie del mapa.

1. **Validación.** Cada AGEB debe ser Polygon o MultiPolygon válido (ninguna necesitó reparación). Entre AGEB: 0 m² de traslape y ningún hueco interior.
2. **Normalización.** De EPSG:4326 a UTM 12 N (EPSG:32612) para distancias, rumbos, adyacencias y simplificación. Las áreas que se reportan son geodésicas en el elipsoide WGS84 (`pyproj.Geod`).
3. **Filtrado territorial.** Solo las AGEB urbanas de la localidad 0001.
4. **Asignación inicial.** Con el punto interior de cada AGEB: a menos de 2.5 km del centro (29.0729, −110.9559, el que el proyecto ya usaba para nombrar sectores) y al norte del río, Centro; si no, uno de ocho rumbos. El cauce del Río Sonora es barrera: al norte solo hay Noroeste, Norte, Noreste, Este y Oeste; al sur solo Suroeste, Sur y Sureste.
5. **Contigüidad.** Un pedazo de sector separado del resto pasa al vecino con el que comparte más borde (6 AGEB). Las AGEB sin ningún vecino (partes aisladas de la mancha) se quedan con su rumbo; por eso algunos sectores son MultiPolygon.
6. **Ajuste a vialidades.** Una AGEB del borde pasa al sector vecino solo si su rumbo cae a menos de 12° de esa dirección (o del anillo del Centro), si no rompe la contigüidad y si acorta el borde entre sectores que no corre sobre una vialidad estructurante o el río (a menos de 40 m). Movió 22 AGEB y bajó el borde fuera de vialidades de 52.7 a 36.9 km, de un total de 71.7 km.
7. **Representatividad.** Una región con menos de 9 km² (D15) o menos de 9 celdas de MODIS se une al vecino con el que comparte más borde. El Este tenía 0.24 km² al norte del río (lo ocupan la presa Abelardo L. Rodríguez y el cauce) y se unió al Centro. **Por eso hay ocho sectores y no nueve**: la regionalización se adapta a la ciudad.
8. **Validación topológica.** Sectores válidos, sin traslapes mayores a 1 m², `coverage_is_valid`, y unión igual a la mancha urbana (diferencia de 0.0 m²).
9. **Exportación.** `sectores_completo.geojson` (geometría completa de las AGEB, para el cálculo), `sectores_mapa.geojson` (simplificada a 12 m con `coverage_simplify`, que conserva los bordes compartidos: de 6,572 a 2,732 vértices, para el mapa), `ageb_sector.csv` (cada AGEB, su sector, su lado del río, distancia y rumbo) y `sectorizacion.json` (parámetros y métricas).

### Resultado

| ID | Sector | AGEB | km² | Celdas de MODIS | Población 2020 | Partes |
|---|---|---|---|---|---|---|
| HMO-C | Centro | 27 | 14.95 | 13.1 | 48,175 | 1 |
| HMO-N | Norte | 95 | 27.05 | 23.8 | 162,684 | 2 |
| HMO-NE | Noreste | 25 | 15.39 | 13.5 | 18,901 | 2 |
| HMO-SE | Sureste | 24 | 22.60 | 19.8 | 18,054 | 1 |
| HMO-S | Sur | 81 | 25.79 | 22.7 | 138,230 | 3 |
| HMO-SO | Suroeste | 111 | 23.02 | 20.2 | 102,074 | 2 |
| HMO-O | Oeste | 39 | 24.04 | 21.1 | 54,260 | 4 |
| HMO-NO | Noroeste | 183 | 52.19 | 45.8 | 313,125 | 3 |

El Noroeste es el más grande porque ahí está la mayor parte de la expansión habitacional; no se partió porque ningún criterio geográfico lo justificaba y su tamaño solo mejora su estadística.

### Sensibilidad al radio del Centro

| Radio | Centro | Noreste | Efecto |
|---|---|---|---|
| 2.0 km | 10.0 km², 8.7 celdas | — | El Centro queda bajo el mínimo de celdas y se une al Noreste: no habría Centro |
| 2.25 km | 10.6 km², 9.3 celdas | 19.7 km² | Centro al límite |
| **2.5 km (elegido)** | **15.0 km², 13.1 celdas** | **15.4 km²** | Centro con margen; el resto no cambia |
| 3.0 km | 18.0 km², 15.8 celdas | 15.4 km² | Toma AGEB del Norte, el Oeste y el Noroeste |

Los sectores del sur no dependen del radio.

## 4. Del raster a los sectores (D23)

La capa de temperatura y los sectores son capas independientes: la rejilla de GIBS no se recorta, no se remuestrea y no se interpola.

```
w_i = Área geodésica(Celda_i ∩ Sector)
T_sector = Σ(w_i × T_i) / Σ(w_i)            solo celdas con dato
cobertura = Σ(w_i con dato) / Σ(w_i)        D03 pide 0.5 o más
```

Una celda de Web Mercator es un rectángulo en longitud y latitud, así que se recorta en grados sin aproximar la celda. Por celda se promedian primero los compuestos válidos de la temporada (D02); después se pondera. `pix_validos` y `pix_total` del export pasan a contarse en celdas equivalentes, así que `procesar.py` calcula la cobertura igual que antes.

El navegador (`compartido/lst-noche.js`, sección 00 del expediente) hace el mismo cálculo con un recorte de Sutherland-Hodgman. Cotejo sobre el compuesto del 12 de julio de 2019 en los diez polígonos: diferencia máxima de 0.0001 °C.

## 5. Estadística

El método temporal no cambia (Modelos B a E de [05-MODELOS.md](05-MODELOS.md), D08, D13, D16). Desde el 11 de diciembre de 2026 la LST sale del producto original MOD11A2 v061 con filtro QC (D25) y la referencia es la de D27 (un bloque de desierto, HMO-R01, 14 km al oeste). Ambas reglas se congelaron antes de recalcular. La versión anterior (GIBS y RA) se conserva en `via-b/datos/linea_base/2026-12-11_gibs_ra/`; la comparación completa está en [auditoria/COMPARACION.md](auditoria/COMPARACION.md).

| Sector | °C/década | IC 95 % | p FDR | Mínima detectable | Estado | Antes (GIBS, RA) |
|---|---|---|---|---|---|---|
| Centro | +0.10 | −0.24 a 0.46 | 0.83 | 0.60 | No significativa | +0.34, aumento |
| Norte | +0.20 | −0.15 a 0.50 | 0.42 | 0.67 | No significativa | +0.32, aumento |
| Noreste | +0.12 | −0.28 a 0.45 | 0.83 | 0.74 | No significativa | +0.40, aumento |
| Sureste | −0.04 | −0.44 a 0.25 | 0.83 | 0.66 | No significativa | +0.23, no significativa |
| Sur | +0.01 | −0.28 a 0.36 | 0.83 | 0.64 | No significativa | +0.37, aumento |
| Suroeste | +0.28 | 0.08 a 0.53 | 0.038 | 0.52 | Aumento significativo | +0.68, aumento |
| Oeste | +0.24 | 0.12 a 0.50 | 0.010 | 0.41 | Aumento significativo | +0.60, aumento |
| Noroeste | +0.32 | 0.07 a 0.53 | 0.038 | 0.49 | Aumento significativo | +0.52, aumento |

Diferencia nocturna sector − referencia de desierto (D27), MOD11 Terra, junio a agosto de 2001-2019; 19 años válidos y 100 % de cobertura media en todos. Es un cambio de la diferencia con el desierto, no de la temperatura del aire, y no dice causas (sección 7 de [01-PLAN.md](01-PLAN.md)). La pendiente mínima detectable es de 0.41 a 0.74 °C/década: un sector "no significativo" puede tener una tendencia real de ese tamaño que 19 años no alcanzan a separar del ruido.

La interfaz distingue cinco estados, cada uno con texto y forma además del color:

| Estado | Cuándo |
|---|---|
| Aumento significativo | p FDR < 0.05 e IC 95 % por encima de cero (D16) |
| Descenso significativo | p FDR < 0.05 e IC 95 % por debajo de cero |
| Tendencia no significativa | Hay pendiente, pero no cumple D16. Se muestra con su valor y la marca "n.s." |
| Información insuficiente | Hay años válidos, pero menos de 15 (D08) |
| Sin datos | Ningún año válido, o el sector no trae resultado. Pasa con la variante `ref_b` mientras D27 dé un solo bloque de desierto |

## 6. Mapa

- La capa de MODIS se dibuja con `raster-resampling: nearest`: cada celda de 1 km se ve como el cuadro que es, sin suavizado que sugiera más detalle.
- Relleno de los sectores transparente; solo se aclara al pasar el cursor (14 %) o al elegir (22 %). Halo claro y fino bajo el borde de color.
- Etiquetas en el polo de inaccesibilidad (`polylabel`, siempre dentro del polígono). Lejos (zoom menor que 10) la clave del rumbo; de cerca, el nombre y la lectura. MapLibre descarta las que chocan, prioriza los sectores grandes y prueba cinco anclas antes de esconder una.
- Controles de capas: temperatura, sectores, etiquetas y desiertos de referencia por separado; opacidad de la temperatura y de la trama de estado.
- Al elegir un sector, el mapa lo encuadra completo con una transición (inmediata con `prefers-reduced-motion`).
- Ficha del sector: tipo, superficie, celdas de MODIS, periodo, cobertura, incertidumbre (IC 95 % y pendiente mínima detectable), AGEB incluidas, colonias de referencia y fuente cartográfica.

Comparación con el mismo encuadre (centro −111.005, 29.08; zoom 10.85; 1366 px): [calidad/sectorizacion/comparacion-1366.png](calidad/sectorizacion/comparacion-1366.png). Más capturas en [calidad/sectorizacion/](calidad/sectorizacion/).

## 7. Reproducir

```bash
python -m pip install -r requirements.txt
python via-b/procesamiento/sectorizacion/adquirir.py        # opcional: vuelve a bajar las fuentes (cambia los sectores si cambiaron)
python via-b/procesamiento/sectorizacion/sectorizar.py      # fuentes guardadas → sectores
python via-b/procesamiento/exportar_gibs.py                 # celdas de MODIS ponderadas por área
python via-b/procesamiento/procesar.py                      # tendencias, FDR, semáforo
python via-b/procesamiento/sectorizacion/probar_sectorizacion.py
python verificar.py
```

`sectorizar.py` es determinista: la prueba lo corre en una carpeta temporal y compara la huella con lo guardado.

**Otra ciudad**: copiar `via-b/procesamiento/sectorizacion/ciudades/hermosillo.json` con las claves de INEGI de la nueva localidad, su centro, su proyección UTM, el nombre de su río (o ninguna barrera), la caja para OpenStreetMap y el prefijo de los identificadores, y correr los pasos con `--ciudad`. Ninguna regla está escrita para Hermosillo en el código.

## 8. Limitaciones

- **Resolución efectiva.** MODIS LST de 1 km tiene una huella real más ancha que la celda, y GIBS ya reproyectó el producto de su rejilla sinusoidal a Web Mercator. Un sector de 13 a 46 celdas resume bien su área, pero los bordes entre sectores no se resuelven a menos de 1 km: dos sectores vecinos comparten señal.
- **Filtro QC asimétrico (D25).** A MOD11 se le exige error de LST ≤ 2 K; la regla de MOD21 solo mira los bits 0-1, que en MOD21A2 siempre valen 0 o 1 cuando hay dato, así que no descarta nada. Si se quiere un criterio equivalente para MOD21, es una decisión científica pendiente.
- **Referencias de desierto (D27, pendiente de aprobación).** Los criterios congelados dejan un solo bloque de 9 píxeles o más (HMO-R01, 56.6 km², 14 km al oeste, NDVI 0.185). Con un solo miembro, la incertidumbre de la referencia no se puede estimar con el método registrado y `ref_b` queda sin dato. Una sensibilidad informativa con los 51 grupos de píxeles que cumplen los criterios está en `docs/auditoria/resultados/sensibilidad_referencias.json`.
- **Los sectores son analíticos.** El radio del Centro, la tolerancia de rumbo y la de vialidad son parámetros; la sección 3 muestra su efecto. Una delimitación oficial de IMPLAN, si se publica, debe sustituirlos.
- **Colonias**: nombres de OpenStreetMap, incompletos. No se usan en ningún cálculo.
- **Población**: Censo 2020 por AGEB. INEGI reserva el dato en AGEB muy chicas; la suma de la mancha (855,503) es menor que la del municipio (936,263) también porque el municipio incluye localidades rurales.
- **Sector prioritario de ECOSTRESS**: `config.js` sigue en `S01`, que solo existe en `datos/prueba/`. Elegirlo entre los sectores nuevos es una decisión pendiente (D10).
