# Auditoría científica de la Vía B: sectores analíticos y tendencias (rama `claude/d15-sectores-analiticos`)

Fecha: 11 de diciembre de 2026. Alcance: el PR [elproshaitron-stack/SunCity#45](https://github.com/elproshaitron-stack/SunCity/pull/45) tal como está en la rama, con sus datos en `via-b/datos/reales/` y `via-b/datos/sectorizacion/hermosillo/`. Hecha por Claude (agente) a pedido de Mario, como revisión adversarial de su propio trabajo anterior. No se cambió ningún resultado, archivo de datos ni código del proyecto; no hay commit, merge ni push.

La pregunta de la auditoría: ¿se sostiene ante especialistas en climatología urbana y teledetección la afirmación central del PR, "7 de 8 sectores muestran un aumento significativo de la diferencia nocturna sector − desierto, de +0.32 a +0.68 °C/década"?

## 0. Dictamen

**No está lista para publicación académica.** Las cuentas son correctas. El pipeline reproduce sus propias cifras al 0.00005 °C, la estadística está bien implementada y los valores de GIBS coinciden sin sesgo con el MOD11A2 v061 original. El problema es la inferencia. La afirmación "7 de 8" depende de tres elecciones que la auditoría puede cambiar por alternativas igual de razonables, y con cualquiera de ellas el conteo cae:

| Cambio | Sectores con aumento significativo |
|---|---|
| Publicado (MOD11 Terra, GIBS, referencia RA, FDR de Benjamini-Hochberg) | 7 de 8 |
| Mismo cálculo con el MOD11A2 v061 original y filtro QC de D03 | 6 de 8 (sale el Sur) |
| Mismo cálculo con MOD21 (algoritmo TES), que GIBS sí publica | 4 de 8 |
| Corrección de Benjamini-Yekutieli u Holm (válidas con cualquier dependencia) | 3 o 4 de 8 |
| Ensamble de 11 referencias de desierto elegidas con criterios objetivos | 3 de 8 |
| Referencia B en lugar de A (variante `ref_b`, ya calculada) | 5 de 8 (p crudo) |

Lo que sí resiste todas las variantes:

1. **Señal de ciudad.** La diferencia nocturna media de toda la mancha urbana contra RA crece +0.43 °C/década (IC 95 % 0.21 a 0.64; Mann-Kendall p = 0.0008; con preblanqueo TFPW p = 0.014). La magnitud depende de la referencia: con el ensamble objetivo es menor.
2. **Gradiente espacial.** Suroeste, Oeste y Noroeste son los únicos sectores significativos en todas las variantes:
   - producto original;
   - MOD21;
   - Aqua;
   - cuatro métodos de agregación;
   - 17 sectorizaciones;
   - correcciones múltiples;
   - los tres ensambles de referencias.

   El contraste sector − media de la ciudad, que no depende de la referencia, lo confirma: Suroeste +0.23 (p = 0.0004), Oeste +0.20 (p = 0.04), Sureste −0.26 (p = 0.0001), Sur −0.12 (p = 0.04).
3. **Lo que no se sostiene.** No se sostiene que Centro, Norte, Noreste y Sur "se calienten más rápido que su desierto". Con el ensamble de referencias de criterio medio esas pendientes son de +0.07 a +0.21 °C/década y ninguna es significativa. Con el ensamble laxo pasan Norte y Noreste, pero con pendientes de +0.22.

Lo que hace falta para publicar está en la sección 13. El mínimo es:
- cambiar la referencia única por un ensamble objetivo;
- reportar MOD11 y MOD21 juntos;
- separar el tejido urbano consolidado de la expansión 2001-2019;
- inferir sobre la ciudad y sobre los contrastes entre sectores, no sobre 8 pruebas casi redundantes.

## 1. Método y evidencia reproducible

Todo está en `docs/auditoria/`:

| Archivo | Qué hace |
|---|---|
| `scripts/cache_gibs.py`, `scripts/cache_amplio.py` | Bajan de NASA GIBS los mosaicos de LST (MOD11 y MOD21, Terra y Aqua, día y noche), NDVI (MOD13Q1), cobertura (MCD12Q1), elevación (SRTM) y HBASE 2010 |
| `scripts/lib_audit.py` | Decodifica la paleta de GIBS y reproduce la ponderación por área con la misma función del proyecto (`celdas_ponderadas`) |
| `scripts/a1_reproducir.py` | Rehace con código propio Theil-Sen, IC de Sen y Mann-Kendall sobre el export del repo |
| `scripts/a2_cubo.py` | Reconstruye el cubo desde GIBS, reproduce el export y calcula MOD21, Aqua y día |
| `scripts/a3_ponderacion.py` | Siete formas de pasar de celdas a sectores y de tratar faltantes |
| `scripts/a4_tendencias.py` | Autocorrelación, TFPW, bootstrap por bloques, GLS AR(1), HAC, BH, BY, Holm, Bonferroni y permutación conjunta |
| `scripts/a5_sensibilidad.py`, `scripts/correr_sectorizar.py` | 17 sectorizaciones alternativas con el `sectorizar.py` del repo y sus tendencias |
| `scripts/a6_referencias.py`, `scripts/a6b_ensamble.py` | NDVI, cobertura y elevación de RA y RB, expansión urbana, mapa de tendencias por celda y ensamble de referencias objetivas |
| `scripts/a7_original.py` | Validación contra el producto científico original MOD11A2 v061 (Microsoft Planetary Computer), con y sin filtro QC |
| `scripts/f2_variantes.py` | Figura 2 |
| `scripts/comparar_metodologias.py` | Tablas de la comparación entre la línea base y la metodología nueva (COMPARACION.md) |
| `scripts/sensibilidad_referencias.py` | Tendencia de cada sector contra cada grupo de píxeles que cumple D27 (informativa) |
| `resultados/*.json` | Salida de cada script |
| `figuras/` | Figura 1 (mapa de tendencias por celda y del desierto) y Figura 2 (variantes por sector) |

Para reproducir (unos 900 MB de caché, fuera del repo):

```powershell
$env:AUDITORIA_DIR = "$env:TEMP\suncity-auditoria"
python docs/auditoria/scripts/cache_gibs.py "$env:AUDITORIA_DIR\gibs"
python docs/auditoria/scripts/cache_amplio.py "$env:AUDITORIA_DIR\gibs"
python -X utf8 docs/auditoria/scripts/a1_reproducir.py . "$env:AUDITORIA_DIR\resultados"
python -X utf8 docs/auditoria/scripts/a2_cubo.py
```

Los demás scripts se corren igual, en orden (a3, a4, a5, a6b, a7, f2). Requieren lo de `requirements.txt` más Pillow, matplotlib y statsmodels.

**Comprobación de base.** Antes de criticar, se verificó que el código hace lo que dice:

- **Export:** la reconstrucción independiente desde GIBS reproduce `suncity_lst.csv` con diferencia máxima de 0.00005 °C en 250 polígono-años.
- **Tendencias:** Theil-Sen, IC de Sen y Mann-Kendall reimplementados a mano coinciden con `resultados.csv` en todos los dígitos.

Los hallazgos de abajo no son errores de código. Son de procedencia, diseño e interpretación.

## 2. Hallazgos por severidad

| ID | Severidad | Hallazgo | Sección |
|---|---|---|---|
| C1 | Crítico | Las referencias RA y RB no cumplen el criterio de desierto del propio proyecto, y la conclusión cambia con la referencia | 8 |
| C2 | Crítico | "7 de 8 sectores con aumento significativo" no es robusto: cae con el producto original, con MOD21, con correcciones válidas bajo dependencia y con referencias objetivas | 3, 5, 8 |
| A1 | Alto | D18 y D15 afirman que GIBS no publica MOD21 ni NDVI; sí los publica. Con MOD21 solo 4 de 8 son significativos y la interfaz dice "Sin datos de la fuente" | 3, 9 |
| A2 | Alto | Límites urbanos de 2025 aplicados a 2001-2019 sin separar expansión de tejido consolidado | 11 |
| A3 | Alto | La señal no respeta los sectores: entre el 48 y el 95 % del peso de cada sector está en celdas de borde y el núcleo cálido cruza cuatro sectores | 4 |
| M1 | Medio | Sur y Sureste cambian de estado con parámetros arbitrarios de la sectorización | 7 |
| M2 | Medio | Hamed-Rao no corrige nada con n = 19; los IC de Sen no consideran autocorrelación; BH es la corrección menos conservadora | 5 |
| M3 | Medio | Faltantes por nubes de 18-22 % en 2006, 2017 y 2018; un tratamiento sin sesgo de composición quita la significancia del Sur | 4 |
| M4 | Medio | `S01` sigue en `config.js`; la aceptación falla por eso y `verificar.py` lo atribuye a GIBS | 10 |
| M5 | Medio | Parámetros y reglas registrados en la misma sesión en que se calcularon los resultados, sin preregistro | 9 |
| M6 | Medio | Documentación con afirmaciones que la evidencia no respalda (README raíz, SECTORIZACION.md, DECISIONES.md) | 9 |
| M7 | Medio | Las temperaturas son colores de GIBS convertidos a K. Validados contra el MOD11A2 v061 original: sin sesgo (+0.01 K, RMSE 0.42 K), pero con GIBS las pendientes salen hasta 0.11 °C/década más altas y el Sur pasa de no significativo a significativo | 3 |
| B1 | Bajo | Cuantización de 0.6 K de la paleta: error despreciable tras promediar | 3 |
| B2 | Bajo | D03 aplica el mínimo de 3 compuestos como promedio ponderado y no por píxel (sin efecto en estos datos) | 4 |
| B3 | Bajo | La temporada incluye el compuesto que empieza el 29 de agosto y termina el 5 de septiembre | 4 |
| B4 | Bajo | La insignia "Aumenta" no dice qué aumenta; `nombres.json` usa radio de Centro de 2 km y la sectorización 2.5 km | 6 |
| B5 | Bajo | El "ajuste a vialidades" no depende de la tolerancia de vialidad: mueve las mismas 22 AGEB con 20, 40, 80 o 150 m | 7 |

## 3. Procedencia de la temperatura (prioridad 1)

**Qué se usa.** `exportar_gibs.py` baja de NASA GIBS (WMTS, Web Mercator, `GoogleMapsCompatible_Level7`, PNG de 256 px) la capa `MODIS_Terra_L3_Land_Surface_Temp_8Day_Night`. Cada color se convierte a kelvin con la paleta `MODIS_Land_Surface_Temp.xml`: 252 intervalos de 0.6 K, centro del intervalo. Son **valores reconstruidos desde imágenes de visualización**, no el producto científico.

| Propiedad | Producto científico MOD11A2 v061 | Lo que usa SunCity (GIBS) |
|---|---|---|
| Valor | Entero `uint16` × 0.02 K | Color RGB → centro de un intervalo de 0.6 K |
| Rejilla | Sinusoidal, 926.6 m (tile h08v06) | Web Mercator nivel 7, unos 1.07 km a 29° N, reproyectada por GIBS con un método de remuestreo que no se documenta |
| Calidad | `QC_Night`: bits 0-1 (calidad) y 6-7 (error estimado) | Ninguna: GIBS pinta todo píxel con valor |
| Versión | v061 | Los metadatos de la capa (`layer-metadata/v1.0`) listan **v006 y v061** como fuentes; no dice cuál sirve para cada fecha |
| Ángulo y hora de vista | `Night_view_angl`, `Night_view_time` | No disponibles |

**Validación contra el producto original (M7).** Se bajaron de Microsoft Planetary Computer las 227 escenas MOD11A2 v061 originales (tile h08v06) de junio-agosto 2001-2019, con `LST_Night_1km` y `QC_Night` (`a7_original.py`, `a7_original.json`). Son el mismo número de compuestos que en GIBS: también ahí falta uno de 2001.

| Comparación | Resultado |
|---|---|
| Pares celda-compuesto (centro de cada celda de GIBS frente al píxel original que lo contiene) | 316,062 |
| Sesgo GIBS − original | +0.01 K (mediana 0.00 K) |
| RMSE | 0.42 K |
| Pares a ±0.3 K (el límite de la cuantización) | 77 % |
| Pares a ±1 K | 97 % (percentiles 1 y 99: −1.18 y +1.22 K) |
| Pares que el filtro QC de D03 descartaría | 0.3 % |
| Observaciones de la mancha que quita el filtro QC, por año | 0 % en 15 de 19 años; máximo 5.8 % (2006); sin tendencia (p = 0.55) |

GIBS reproduce el producto v061 sin sesgo. El RMSE de 0.42 K, mayor que la cuantización, viene de la reproyección: cada celda de Web Mercator no cae exactamente sobre un píxel sinusoidal. Sin sesgo no hay indicio de mezcla con v006. En estos datos, el filtro QC casi no actúa.

Tendencias rehechas con el producto original en su rejilla nativa (926.6 m, peso exacto por área en la proyección sinusoidal, que es de área igual):

| Sector | GIBS (publicado) | Original sin QC | Original con QC de D03 |
|---|---|---|---|
| Centro | +0.34 [0.05, 0.66] | +0.28 [0.06, 0.61] | +0.28 [0.04, 0.55] |
| Norte | +0.32 [0.10, 0.71] | +0.32 [0.02, 0.73] | +0.33 [0.06, 0.70] |
| Noreste | +0.40 [0.09, 0.62] | +0.34 [−0.00, 0.68] | +0.34 [0.04, 0.64] |
| Sureste | +0.23 [−0.06, 0.43] | +0.17 [−0.07, 0.40] | +0.17 [−0.12, 0.41] |
| Sur | +0.37 [0.00, 0.61] | +0.28 [−0.04, 0.58] | **+0.29 [−0.04, 0.57], p = 0.068** |
| Suroeste | +0.68 [0.50, 0.90] | +0.61 [0.41, 0.79] | +0.57 [0.41, 0.74] |
| Oeste | +0.60 [0.42, 0.88] | +0.54 [0.36, 0.76] | +0.54 [0.34, 0.74] |
| Noroeste | +0.52 [0.24, 0.78] | +0.47 [0.21, 0.72] | +0.49 [0.23, 0.77] |

Con el producto original las pendientes cambian entre −0.11 y +0.01 °C/década y **el Sur deja de ser significativo**. Quedan 6 de 8, también con BH. La procedencia no invalida el resultado. Pero el producto de visualización infla un poco las pendientes y decide el estado de un sector, así que una publicación debe usar el original con QC.

**Cuantización (B1).** La paleta va de 100 a 501 K; los valores observados en la mancha y las referencias (288.5 a 309.5 K) no tocan los extremos, así que no hay saturación. El error de cuantización es uniforme de ±0.3 K (σ = 0.17 K por valor). Promediado sobre 12 compuestos y 13 a 46 celdas equivalentes, queda por debajo de 0.02 K, muy por debajo de la variabilidad interanual de la diferencia (σ ≈ 0.37 K).

**MOD21 sí está en GIBS (A1).** `MODIS_Terra_L3_Land_Surface_Temp_8Day_Night_TES` (MOD21A2 v061, algoritmo TES) usa la misma paleta. La auditoría bajó los 299 compuestos de junio-agosto 2001-2025 sin un solo 404. Las mismas capas existen para Aqua. MOD21 da LST de 2.8 a 3.7 °C más alta que MOD11 según el polígono, lo esperado en suelos áridos por su emisividad dinámica. Las tendencias de la diferencia cambian:

| Sector | MOD11 (publicado) | MOD21 (TES) | Aqua MOD11 01:30 (2003-2019) | Día MOD11 10:30 |
|---|---|---|---|---|
| Centro | +0.34 [0.05, 0.66] | +0.51 [−0.16, 1.36] n.s. | +0.58 [0.21, 0.83] | −0.12 n.s. |
| Norte | +0.32 [0.10, 0.71] | +0.71 [−0.33, 1.67] n.s. | +0.61 [0.12, 0.98] | −0.30 n.s. |
| Noreste | +0.40 [0.09, 0.62] | +0.86 [0.12, 1.33] | +0.47 [−0.06, 0.90] n.s. | −0.19 n.s. |
| Sureste | +0.23 [−0.06, 0.43] n.s. | +0.24 [−0.30, 0.76] n.s. | +0.51 [0.18, 0.82] | −0.10 n.s. |
| Sur | +0.37 [0.00, 0.61] | +0.25 [−0.28, 1.09] n.s. | +0.45 [0.07, 0.80] | −0.08 n.s. |
| Suroeste | +0.68 [0.50, 0.89] | +0.77 [0.26, 1.43] | +0.87 [0.60, 1.22] | −0.55 n.s. |
| Oeste | +0.60 [0.42, 0.88] | +1.00 [0.49, 1.47] | +0.73 [0.47, 0.95] | −0.59 n.s. |
| Noroeste | +0.52 [0.24, 0.78] | +0.73 [0.09, 1.27] | +0.77 [0.45, 1.05] | −0.47 n.s. |

°C/década, diferencia sector − RA, junio-agosto, IC 95 % de Sen; "n.s.": el IC cruza cero o Mann-Kendall p ≥ 0.05. Con MOD21 solo 4 de 8 sectores son significativos, y los IC son de 2 a 3.3 veces más anchos. La diferencia entre algoritmos es incertidumbre estructural que hoy no se reporta: la variante `mod21` aparece en la interfaz como "Sin datos de la fuente". De día la diferencia baja en los ocho sectores (no significativo); el resultado nocturno no debe presentarse como "calentamiento" sin ese contexto.

## 4. Ponderación por superficie, bordes y datos faltantes (prioridad 2)

**La implementación de D23 es correcta.** Las celdas de GIBS son rectángulos en longitud y latitud. El recorte con el polígono en grados es exacto y el área geodésica de la intersección es el peso correcto. El navegador y Python coinciden a 0.0001 °C.

**Sensibilidad al método de agregación.** Tendencia de la diferencia sector − RA en °C/década con siete métodos (`a3_ponderacion.json`):

| Método | C | N | NE | SE | S | SO | O | NO | Significativos |
|---|---|---|---|---|---|---|---|---|---|
| Área (D23, publicado) | +0.34 | +0.32 | +0.40 | +0.23 | +0.37 | +0.68 | +0.60 | +0.52 | 7 |
| Centro de celda dentro (método anterior) | +0.29 | +0.30 | +0.37 | +0.21 | +0.29 | +0.66 | +0.65 | +0.54 | 6 |
| Todas las celdas que toca, sin peso | +0.34 | +0.31 | +0.40 | +0.21 | +0.34 | +0.61 | +0.55 | +0.47 | 6 |
| Solo celdas completamente dentro | +0.36 | +0.36 | +0.41 | +0.19 | +0.35 | +0.74 | +1.01 | +0.65 | 6 |
| D03 por píxel (≥ 3 compuestos en cada celda) | igual al publicado | | | | | | | | 7 |
| Media espacial por compuesto, luego temporal | +0.34 | +0.28 | +0.40 | +0.26 | +0.30 | +0.66 | +0.58 | +0.49 | 6 |
| Relleno de faltantes por climatología + anomalía | +0.32 | +0.36 | +0.34 | +0.15 | +0.26 | +0.62 | +0.60 | +0.47 | 6 |

Ningún sector cambia de signo. **El Sur pierde la significancia con cualquier método distinto del publicado**: su IC publicado empieza en +0.0016. Con p crudo es 0.042 y con FDR 0.049, así que está en el límite y no es un resultado robusto.

**Bordes (A3).** La fracción del peso de cada sector que viene de celdas parcialmente dentro:

| Centro | Norte | Noreste | Sureste | Sur | Suroeste | Oeste | Noroeste |
|---|---|---|---|---|---|---|---|
| 62 % | 58 % | 85 % | 65 % | 74 % | 61 % | **95 %** | 48 % |

El Oeste tiene una sola celda completamente interior. La huella real de MODIS es mayor que 1 km y GIBS además reproyecta. Por eso dos sectores vecinos comparten buena parte de su señal y el valor de un sector angosto mezcla lo de afuera. El mapa de tendencias por celda (Figura 1, izquierda) muestra que el núcleo de mayor aumento (+0.8 a +1.2 °C/década, alrededor de −111.02, 29.08) cruza los bordes de Centro, Oeste, Suroeste y Noroeste. La sectorización corta la señal en lugar de seguirla. Hay 305 celdas urbanas o a menos de 1 km de la mancha; el 39 % tiene tendencia positiva con q FDR < 0.05 y ninguna tiene tendencia negativa significativa.

**Faltantes (M3).** Ninguna celda urbana tuvo menos de 3 compuestos en ningún año, así que el criterio de D03 nunca descarta nada (B2). Pero la fracción de celda-compuesto sin dato llega a 22 % en 2006, 18 % en 2017 y 19 % en 2018, con el monzón. La media de una celda en esos años sale de otras fechas que en los años limpios. El relleno por climatología + anomalía elimina ese sesgo de composición; con él, Sur (+0.26) y Sureste (+0.15) bajan y el Sur deja de ser significativo.

**Temporada (B3).** `compuestos()` incluye todo compuesto que empieza entre junio y agosto. El del 29 de agosto cubre hasta el 5 de septiembre. Es un efecto chico, pero conviene documentarlo.

## 5. Tendencias, autocorrelación, dependencia y comparaciones múltiples (prioridades 3 y 4)

**Autocorrelación.** La autocorrelación de orden 1 de las series llega a 0.75 (de 0.01 a 0.75, mediana 0.43), pero la de los residuos después de quitar la tendencia es baja: de −0.27 a 0.33. Es decir, la autocorrelación aparente se debe sobre todo a la tendencia misma.

| Sector | p MK (publicado) | p Hamed-Rao | p TFPW (Yue 2002) | p GLS AR(1) | IC Sen | IC bootstrap por bloques (b = 3) |
|---|---|---|---|---|---|---|
| Centro | 0.019 | 0.021 | 0.048 | 0.028 | 0.05 a 0.66 | 0.09 a 0.58 |
| Norte | 0.008 | 0.010 | 0.112 | 0.166 | 0.10 a 0.71 | 0.10 a 0.54 |
| Noreste | 0.019 | 0.0001 | 0.131 | 0.112 | 0.09 a 0.62 | 0.11 a 0.68 |
| Sureste | 0.093 | 0.093 | 0.175 | 0.366 | −0.06 a 0.43 | 0.03 a 0.43 |
| Sur | 0.041 | 0.042 | 0.175 | 0.137 | 0.00 a 0.61 | 0.08 a 0.64 |
| Suroeste | < 0.001 | < 0.001 | < 0.001 | < 0.001 | 0.50 a 0.89 | 0.51 a 0.86 |
| Oeste | < 0.001 | < 0.001 | < 0.001 | < 0.001 | 0.42 a 0.88 | 0.48 a 0.77 |
| Noroeste | < 0.001 | < 0.001 | 0.002 | < 0.001 | 0.24 a 0.78 | 0.31 a 0.71 |

- **Hamed-Rao no aporta (M2).** Con n = 19, `pymannkendall` casi nunca encuentra rezagos significativos: su p es igual al de Mann-Kendall en 7 de 8 sectores. En el Noreste lo baja, y `tendencia.py` se queda con el máximo. La "corrección por autocorrelación" de la documentación no hace nada en estos datos.
- **TFPW y GLS AR(1)**, dos correcciones estándar, dejan sin significancia a Norte, Noreste, Sur y Sureste.
- **Bootstrap por bloques.** El IC por bloques es parecido al de Sen o más estrecho. La incertidumbre por autocorrelación no es el problema principal.

**Dependencia entre sectores.** Las ocho series de diferencia tienen correlación media de 0.78. El primer autovalor de su matriz de correlación es 6.4 de 8 y el número efectivo de pruebas (Nyholt) es 3.7: comparten la referencia RA y el clima de cada año. "7 de 8" sugiere siete confirmaciones independientes, pero son menos de cuatro pruebas efectivas.

**Comparaciones múltiples.** BH es la corrección adecuada para controlar la tasa de falsos descubrimientos y es válida bajo dependencia positiva (PRDS). Por eso no es un error. Pero es la menos conservadora, y el resultado cambia con alternativas igual de defendibles:

| Corrección | Centro | Norte | Noreste | Sureste | Sur | Suroeste | Oeste | Noroeste |
|---|---|---|---|---|---|---|---|---|
| BH (publicado) | 0.028 | 0.019 | 0.028 | 0.093 | 0.049 | < 0.001 | < 0.001 | 0.001 |
| Benjamini-Yekutieli (cualquier dependencia) | 0.076 | 0.052 | 0.076 | 0.254 | 0.132 | < 0.001 | < 0.001 | 0.003 |
| Holm (tasa de error por familia) | 0.078 | **0.048** | 0.078 | 0.093 | 0.085 | < 0.001 | < 0.001 | 0.002 |
| Permutación conjunta de años (máx. τ) | **0.039** | **0.017** | **0.039** | 0.137 | 0.070 | < 0.001 | < 0.001 | < 0.001 |
| Rotación circular (conserva autocorrelación) | 0.085 | 0.085 | 0.085 | 0.289 | 0.148 | < 0.001 | < 0.001 | < 0.001 |

Además hay seis variantes y dos productos que se ven en la interfaz sin corrección entre ellas. D01 ya fija que solo la primaria da color, y eso está bien hecho. Pero el lector ve las seis.

**Inferencia que sí se sostiene.**
- **Ciudad completa (una sola prueba):** +0.43 °C/década, p = 0.0008, TFPW p = 0.014.
- **Contraste de cada sector contra la media de la ciudad:** la referencia se cancela. Los sectores del oeste y del suroeste suben más rápido que los del sur y el sureste (sección 0).

## 6. Qué variable se analiza y cómo se llama (prioridad 5)

La variable es **ΔLST_noche = LST(sector) − LST(RA)**:
- es una diferencia de temperatura radiométrica de superficie (temperatura de piel, no del aire);
- se mide de noche (Terra, 22:30 hora solar local), en compuestos de 8 días de junio-agosto;
- la tendencia es de esa diferencia, en °C/década.

No es LST absoluta. La LST absoluta subió más: +0.37 a +1.04 °C/década en los sectores, y +0.25 (RA) y +0.30 (RB), no significativos, en las referencias. Tampoco es la intensidad de isla de calor superficial en sentido estricto, porque la referencia es un cuadro arbitrario y no un anillo rural definido por criterio.

| Lugar | Texto | Dictamen |
|---|---|---|
| `via-b/index.html`, título de la serie | "Diferencia de temperatura superficial nocturna entre sector y desierto" | Correcto |
| `via-b/app.js`, resumen | "De noche, este sector se calienta más rápido que su desierto de referencia: la diferencia crece…" | Aceptable; más preciso: "la temperatura de su superficie sube más rápido que la de la referencia" |
| `via-b/semaforo.js`, insignias | "Aumenta", "Aumento significativo" | Incompleto (B4): falta el objeto. Propuesta: "La diferencia aumenta" |
| `docs/SECTORIZACION.md`, tabla de resultados | Encabezado "°C/década" con nota al pie correcta | Correcto con la nota; conviene "Δ (sector − RA), °C/década" en el encabezado |
| `via-b/index.html`, descripción | "Qué sectores de Hermosillo se calientan de noche más rápido que su desierto" | Promete justo la afirmación que la sección 8 no sostiene para 5 de 8 sectores |
| Mapa | "Temperatura de la superficie de noche medida por MODIS" | Correcto: el mapa sí muestra LST absoluta |

`aceptacion.py` ya prohíbe "temperatura del aire". Los textos no confunden LST con aire.

## 7. Sensibilidad de la sectorización (prioridad 6)

Se corrió el `sectorizar.py` del repo con 17 configuraciones, sin cambiar su código, y se recalculó la tendencia primaria (`a5_sensibilidad.json`). "Pob. con cambio" es la fracción de los 855,503 habitantes cuya AGEB cambia de estado de semáforo respecto de la versión publicada.

| Configuración | Sectores | Significativos | Pob. en sector significativo | AGEB que cambian de sector | Pob. con cambio | Pendientes |
|---|---|---|---|---|---|---|
| Publicada (radio 2.5 km, 9 km², 12°, 40 m) | 8 | 7 | 97.9 % | — | — | +0.23 a +0.68 |
| Radio 1.5 km (el Centro se funde) | 7 | **7 de 7** (Sureste pasa a significativo) | 100 % | 4.6 % | 2.1 % | +0.25 a +0.68 |
| Radio 2.0 km (el Centro se funde) | 7 | 6 | 97.9 % | 4.6 % | 0 % | +0.23 a +0.68 |
| Radio 3.0 / 3.5 / 4.0 km | 8 | 7 | 97.9 % | 1.2-5.1 % | 0 % | +0.23 a +0.68 |
| Superficie mínima 5 km² | 8 | 7 | 97.9 % | 0 % | 0 % | igual |
| Superficie mínima 15 km² | 7 | 6 | 97.9 % | 4.6 % | 0 % | +0.23 a +0.68 |
| Superficie mínima 25 km² | 4 | 4 | 100 % | 34.4 % | 2.1 % | +0.32 a +0.56 |
| Tolerancia de rumbo 0° | 8 | **6** (el Sur sale) | 82.4 % | 2.7 % | **15.5 %** | +0.24 a +0.68 |
| Tolerancia de rumbo 6° | 8 | **6** (el Sur sale) | 82.9 % | 0.9 % | **15.0 %** | +0.23 a +0.67 |
| Tolerancia de rumbo 22.5° | 8 | 7 | 97.5 % | 0.5 % | 0.3 % | +0.24 a +0.69 |
| Tolerancia de vialidad 20, 80, 150 m | 8 | 7 | 97.9 % | 0 % | 0 % | idéntico |
| Radio 2 km + 5 km² + 0° | 8 | 6 | 82.4 % | 4.1 % | 15.5 % | +0.24 a +0.68 |
| Radio 3 km + 15 km² + 22.5° | 7 | 6 | 97.5 % | 6.0 % | 0.3 % | +0.24 a +0.69 |

Conclusiones:

- **Lo estable.** Las pendientes por sector son estables: el cambio medio, ponderado por población, de la pendiente asignada a cada AGEB es de 0.005 a 0.024 °C/década, salvo con 25 km², donde es 0.063. Suroeste, Oeste y Noroeste son significativos en las 17 configuraciones.
- **Lo frágil (M1).**
  - **Sur:** con tolerancia de rumbo de 0° o 6° pierde la significancia; el 15 % de la población cambia de color.
  - **Sureste:** con radio de Centro de 1.5 km se vuelve significativo.
  - **Por qué importa:** el estado de estos dos sectores depende de parámetros que no tienen justificación física.
- **El Centro existe por el parámetro.** Con radio ≤ 2.0 km el Centro queda bajo el mínimo y desaparece. Con 2.5 km existe. D22 documenta la elección, pero se hizo para que el Centro existiera, no por un criterio externo.
- **El ajuste a vialidades no depende de su tolerancia (B5).** Con 20, 40, 80 o 150 m se mueven exactamente las mismas 22 AGEB: el costo cambia, las decisiones no. En la práctica el paso acorta bordes (el borde entre sectores baja de 77.7 a 71.7 km) más que alinearlos con vialidades, así que D22 lo describe con más precisión de la que tiene.

## 8. Referencia de desierto compartida y propuesta objetiva (prioridad 7)

**Las referencias actuales no son desierto según el propio criterio del proyecto (C1).** Para RA y RB se midió NDVI (MOD13Q1, publicado en GIBS desde 2000), cobertura (MCD12Q1, IGBP) y elevación (SRTM):

| | RA | RB | Ciudad |
|---|---|---|---|
| NDVI de temporada medio 2001-2019 | **0.229** | **0.243** | 0.197 |
| NDVI máximo anual | 0.275 | 0.325 | |
| Tendencia de NDVI por década | +0.023 (p = 0.19) | **+0.045 (p = 0.004)** | |
| Clases IGBP | Matorral abierto (7) y pastizal (10) | Matorral abierto (7) y pastizal (10) | |
| Celdas que cambian de clase 2001-2019 | 22 % | **67 %** | |
| Elevación SRTM | 156 m | 176 m | 231 m |
| Tendencia de LST absoluta, °C/década | +0.25 (p = 0.12) | +0.30 (p = 0.08) | |

D15 exige NDVI < 0.2 y `procesar.py` avisaría si tuviera el dato. **Ninguna de las dos cumple.** RB está reverdeciendo, lo que enfría su superficie de noche y agranda artificialmente la diferencia con la ciudad. RA está 75 m más abajo que la ciudad. Además las dos están juntas, al oeste, y su LST correlaciona 0.91. Por eso la variante `ref_b` no es una prueba independiente de robustez.

**La tendencia de RA es una entre muchas.** Las 4,110 celdas de desierto a 5-35 km de la mancha, sin agricultura, tienen tendencias de LST absoluta de +0.08 (percentil 10) a +0.55 °C/década (percentil 90), con mediana +0.32. RA está en el percentil 35. Restar una referencia que se calentó poco infla todas las diferencias por igual. La Figura 1 (derecha) muestra el campo: el desierto del oeste se calentó más que el del este.

**Método objetivo propuesto.** Se implementó como prueba en `a6b_ensamble.py`, sobre la misma rejilla de la LST:

1. **Universo:** celdas fuera de la mancha urbana, a 5-35 km de ella.
2. **Cobertura:** clase IGBP de MCD12Q1 en {7 matorral abierto, 10 pastizal, 16 suelo desnudo}, **estable** todos los años 2001-2019.
3. **Vegetación:** NDVI de temporada medio (MOD13Q1 junio-agosto) < 0.20 y |tendencia de NDVI| < 0.02 por década.
4. **Elevación:** SRTM a ±100 m de la media de la ciudad.
5. **Agricultura:** a más de 2 celdas de cualquier celda que haya sido agrícola (IGBP 12 o 14) en algún año. Esto excluye la Costa de Hermosillo.
6. **Datos:** al menos 17 de 19 años con LST.
7. **Bloques:** se agrupan las celdas contiguas y se conservan los bloques de ≥ 9 celdas. La referencia es el **ensamble**: media de los bloques, o distribución de pendientes contra cada bloque.
8. **Sensibilidad:** se reporta con tres niveles de criterio (estricto, medio, laxo).

Resultados:

| Sector | Contra RA (publicado) | Ensamble estricto (2 bloques) | Ensamble medio (11 bloques) | Rango contra bloques individuales (medio) | Ensamble laxo (9 bloques) |
|---|---|---|---|---|---|
| Centro | +0.34 * | +0.14 | +0.19 (p = 0.07) | +0.03 a +0.28 | +0.17 (p = 0.049, IC cruza 0) |
| Norte | +0.32 * | +0.19 | +0.21 | +0.07 a +0.25 | +0.22 * |
| Noreste | +0.40 * | +0.13 | +0.18 | +0.03 a +0.28 | +0.22 * |
| Sureste | +0.23 | −0.01 | +0.01 | −0.17 a +0.13 | +0.02 |
| Sur | +0.37 * | +0.07 | +0.07 | −0.04 a +0.26 | +0.12 |
| Suroeste | +0.68 * | +0.43 * | +0.45 * | +0.31 a +0.60 | +0.48 * |
| Oeste | +0.60 * | +0.42 * | +0.42 * | +0.27 a +0.56 | +0.44 * |
| Noroeste | +0.52 * | +0.31 * | +0.32 * | +0.23 a +0.45 | +0.36 * |

\* = IC 95 % de Sen por encima de cero y Mann-Kendall p < 0.05, sin corrección múltiple.

Con referencias objetivas, **solo Suroeste, Oeste y Noroeste suben significativamente más rápido que el desierto**. Centro, Norte y Noreste quedan en +0.13 a +0.22, en el límite. Sur y Sureste quedan cerca de cero. Esta es la evidencia que más pesa en el dictamen.

Para el pipeline se recomienda además:
- **Referencia por sector:** la referencia apropiada para cada sector, por ejemplo el bloque más cercano en rumbo, como análisis de sensibilidad.
- **Incertidumbre de la referencia:** la dispersión entre referencias se reporta como parte de la incertidumbre; no se esconde eligiendo una.
- **Prueba de estabilidad:** que la LST de la referencia no tenga cambios de nivel. Se puede probar con Pettitt o con la prueba normal estándar de homogeneidad.

## 9. Auditoría de las decisiones (prioridad 8)

| Decisión | Dictamen | Motivo |
|---|---|---|
| D15 (referencias) | **Debe seguir abierta, con un hecho nuevo** | Dice que falta el NDVI "porque GIBS no lo publica". GIBS publica MOD13Q1 y la auditoría lo midió: RA 0.229 y RB 0.243, las dos por encima de su propio umbral. No deben cerrarse con estos cuadros |
| D18 (GIBS) | **Corregir** | "Sin MOD21" es falso: la capa `_TES` es MOD21A2 v061. "El mismo producto MOD11" es casi cierto: los metadatos de GIBS declaran v006 y v061, pero el cotejo con el v061 original no muestra sesgo (+0.01 K). GIBS no filtra QC y reproyecta, y eso sube las pendientes 0.0-0.11 °C/década (sección 3). "Sin NDVI ni población" también es falso: MOD13Q1 y GPW están en GIBS (la población del Censo es mejor fuente para este fin). La decisión de usar GIBS mientras no haya Earth Engine es razonable para una demostración, pero no para publicar |
| D22 (sectores) | **Válida como regionalización descriptiva, no como unidad de inferencia** | La geometría es correcta y reproducible y la partición es exacta. Pero el radio del Centro decide si el Centro existe, el estado del Sur y el Sureste depende de la tolerancia de rumbo y del radio (sección 7), y el ajuste a vialidades no depende de su tolerancia. Falta decir que la regionalización es retrospectiva (sección 11) |
| D23 (ponderación por área) | **Correcta** | Bien implementada y coherente entre Python y navegador. Hay que documentar que la ponderación no resuelve la huella real de MODIS ni el peso de los bordes (sección 4) |
| D24 (shapely y pyproj) | **Correcta** | Dependencias estándar, solo para el procesamiento; la interfaz no cambia |

**Proceso (M5).** D22 y D23 se registraron el mismo día en que se calcularon los resultados, y el radio de 2.5 km se eligió después de ver que con 2 km el Centro no existía. El criterio fue geométrico, no por resultado, pero no hay preregistro. Para publicar, los parámetros y el método de referencia deben fijarse y registrarse antes de recalcular.

**Documentación inexacta (M6).**
- **README raíz, línea 8:** dice que los sectores "todavía son los esquemáticos".
- **`docs/SECTORIZACION.md`:**
  - dice que el tamaño del Noroeste "solo mejora su estadística", pero mezcla tejido consolidado y expansión;
  - dice que la sección 3 muestra el efecto de los parámetros, pero solo muestra el efecto en la geometría, no en los resultados.
- **`docs/DECISIONES.md`:** la fila de hechos dice que las 3 fallas de aceptación son "las mismas tres de D18", pero una es por `S01` (sección 10).
- **MOD21:** `exportar_gibs.py`, `semaforo.js`, `via-b/README.md`, `via-b/procesamiento/README.md` y `verificar.py` afirman que GIBS no publica MOD21.

## 10. ¿`S01` conserva dependencias de la sectorización anterior? (prioridad 9)

**No hay contaminación de datos.** Ningún archivo de `via-b/datos/reales/` contiene S01-S06, el export y los resultados usan solo `HMO-*`, y `nombres.json` de reales no tiene sectores. Las menciones restantes están en pruebas sobre `datos/prueba/`, y ahí son correctas: `probar_poligonos.py`, `probar_procesamiento.py` y `simular_export.py`.

**Sí hay una dependencia de configuración, y está oculta (M4).**

- **`via-b/config.js`:** `sectorPrioritario = 'S01'` no existe en los datos reales.
- **Interfaz:** en ningún sector se muestra el zoom de ECOSTRESS; aparece el aviso genérico.
- **`via-b/pruebas/aceptacion.py` sobre `datos/reales/`:** da "FALLA Zoom ECOSTRESS: sector prioritario desconocido: S01".
- **`verificar.py`:** cataloga esa falla como conocida con el motivo "sin ECOSTRESS en GIBS", así que el motivo real no se ve.
- **`via-b/datos/prueba/generar_prueba.py`:** impone `S01` con un `assert`, así que no se puede cambiar el valor sin cambiar también la prueba.
- **`nombres.json` de reales:** conserva `radio_centro_km: 2`, mientras la sectorización usa 2.5 (B4). Hoy no cambia ningún nombre, pero es una inconsistencia.

Corrección: que el sector prioritario se configure por ruta de datos (uno para prueba y otro para reales), o vacío en reales hasta que haya AppEEARS. También que `verificar.py` compare el texto exacto de la falla y no solo el nombre de la prueba.

## 11. Límites urbanos de 2025 para datos de 2001-2019 (prioridad 10)

Hay dos análisis distintos que hoy se presentan como uno:

1. **Regionalización retrospectiva con límites actuales (lo que hace el PR).** Responde "¿cómo cambió la diferencia térmica del terreno que *hoy* es la ciudad?". Es válida, pero mezcla el tejido que ya era urbano en 2001 con lo que se urbanizó después, cuando pasó de matorral a vivienda en esos años. En un desierto, la urbanización cambia la LST nocturna por sí misma: inercia térmica, riego y materiales. Una parte de la tendencia puede ser **cambio de uso de suelo** y no **calentamiento de la ciudad existente**.
2. **Reconstrucción histórica de la expansión.** Responde "¿cómo cambió la diferencia en el tejido urbano de cada fecha?" o "¿cuánto aporta la expansión?". Requiere límites urbanos por año: AGEB de los censos de 2000, 2010 y 2020, GHSL de 1975-2030 o la serie de Landsat.

Evidencia de que importa (`a6_referencias.json`):

| Indicador | Resultado |
|---|---|
| Correlación (Spearman) entre la tendencia de cada celda urbana y el cambio de NDVI 2001-2003 → 2017-2019 | ρ = −0.42 (p < 0.001): las celdas que perdieron vegetación son las que más subieron |
| Correlación con el aumento de la clase urbana de MCD12Q1 | ρ = +0.30 (p < 0.001) |
| Celdas urbanas ya en 2001 (MCD12Q1 ≥ 50 %) | 80 celdas, mediana +0.40 °C/década |
| Celdas que pasan a urbanas entre 2001 y 2019 | 5 celdas, mediana +0.87 °C/década (pocas, solo indicativo) |
| Clase urbana de MCD12Q1 en Centro, Noreste, Sureste y Oeste | Idéntica en 2001, 2010 y 2019: MCD12Q1 casi no actualiza lo urbano y no sirve para medir la expansión |
| HBASE 2010 (Landsat) | 95 % de la mancha de 2025 ya era "asentamiento" en 2010. Su definición es amplia (incluye caminos y lotes) y no distingue densidad |
| Fracción urbana de MCD12Q1 por sector | Noreste 17 %, Sureste 14 % y Oeste 13 %: según MODIS, la mayor parte de esos sectores no es urbana, ni siquiera en 2019 |

Conclusión:
- **La interpretación correcta:** "tendencia del terreno que hoy ocupa la ciudad".
- **Lo que hay que evitar:** "la ciudad se calienta". La mayor tendencia está al oeste y al suroeste, donde hubo expansión y pérdida de vegetación.
- **Lo que falta:** con los datos de GIBS no se puede separar bien la expansión. Hace falta GHSL o las AGEB urbanas de los censos de 2000 y 2010 para estratificar cada celda por su año de urbanización.

## 12. Matriz de riesgos metodológicos

Probabilidad de que un revisor especializado lo señale, e impacto sobre la conclusión publicada.

| Riesgo | Probabilidad | Impacto | Estado | Mitigación |
|---|---|---|---|---|
| Referencia única no representativa (C1) | Muy alta | Muy alto: cambia 4 o 5 de 8 conclusiones | Abierto | Ensamble objetivo (sección 8) |
| Conteo "7 de 8" frágil (C2) | Muy alta | Alto | Abierto | Inferencia de ciudad y contrastes; BY o permutación como sensibilidad |
| Producto de visualización en lugar del científico (M7) | Muy alta | Bajo a medio: pendientes 0.0-0.11 más altas; decide el Sur | Medido | MOD11A2 v061 original con QC (Earth Engine, AppEEARS o Planetary Computer) |
| Un solo algoritmo de LST (A1) | Alta | Alto: con MOD21 quedan 4 de 8 | Abierto | Reportar MOD11 y MOD21 lado a lado |
| Expansión urbana dentro de límites 2025 (A2) | Alta | Alto en Noroeste, Oeste y Suroeste | Abierto | Estratificar por año de urbanización |
| Escala MODIS frente a sectores (A3) | Alta | Medio | Abierto | Mapa por celda como resultado principal; sectores solo como resumen |
| Parámetros arbitrarios de la sectorización (M1) | Media | Medio: Sur y Sureste | Medido | Reportar la tabla de la sección 7 |
| Autocorrelación y Hamed-Rao inoperante (M2) | Media | Bajo a medio | Medido | TFPW o GLS AR(1) además de MK |
| Sesgo de composición por nubes (M3) | Media | Bajo a medio | Medido | Relleno por anomalía o media espacial por compuesto |
| Deriva de Terra después de 2019 | Baja | Medio en `con_deriva` | Mitigado | Ya excluido del primario (2001-2019) |
| Cuantización de la paleta (B1) | Baja | Despreciable | Cerrado | — |
| Ausencia de preregistro (M5) | Media | Medio | Abierto | Registrar reglas antes de recalcular |

## 13. Propuestas de corrección

En orden. Ninguna se aplicó; quedan para que el equipo las revise.

1. **Fuente.** Cambiar la LST de GIBS por MOD11A2 y MYD11A2 v061 originales con el filtro QC de D03. Ya existe `exportar_ee.js`; Planetary Computer sirve como alternativa sin cuenta (`a7_original.py` muestra cómo). Agregar MOD21A2 como segundo algoritmo y reportar los dos.
2. **Referencias.** Reemplazar RA y RB por el ensamble objetivo de la sección 8, con criterios registrados en D15 antes de calcular. Reportar la dispersión entre referencias como incertidumbre.
3. **Inferencia.**
   - **Resultado principal:** la tendencia de la ciudad completa, una sola prueba.
   - **Comparación entre sectores:** contrastes sector − ciudad, que no dependen de la referencia.
   - **Semáforo de cada sector:** debe decir que los sectores no son pruebas independientes (3.7 pruebas efectivas). Usar BY, o permutación conjunta, como sensibilidad del FDR.
4. **Autocorrelación.** Reemplazar o complementar Hamed-Rao con TFPW (Yue et al., 2002) o GLS AR(1), y reportar el IC por bootstrap de bloques.
5. **Expansión.** Estratificar por año de urbanización (GHSL o AGEB de 2000 y 2010). Mostrar por separado "tejido consolidado en 2000" y "urbanizado 2000-2019".
6. **Escala.** Hacer del mapa por celda (Figura 1) el resultado principal y dejar los sectores como resumen. Agregar una prueba de que el estado de un sector no depende de sus celdas de borde (por ejemplo, excluir celdas con menos del 50 % dentro).
7. **Sectorización.** Documentar la tabla de sensibilidad. Quitar "ajuste a vialidades" de la descripción, o hacer que la tolerancia de vialidad cambie decisiones.
8. **Faltantes.** Usar la climatología + anomalía, o la media espacial por compuesto, para evitar el sesgo de composición de 2006, 2017 y 2018.
9. **Textos.**
   - Corregir D15, D18 y la fila de hechos de D22.
   - Actualizar el README raíz y las cinco menciones de "GIBS no publica MOD21".
   - Corregir la insignia "Aumenta" y la descripción de la página para que no prometan lo que solo 3 sectores sostienen.
10. **`S01`.** Sector prioritario por ruta de datos. Que `verificar.py` reconozca la falla por su texto exacto.
11. **Contexto diurno.** Mostrar que de día la diferencia baja (no significativo), para no presentar el resultado nocturno como "calentamiento" general.

## 14. Pruebas adicionales necesarias

Hoy las pruebas validan software, no ciencia: que la partición no se traslape no dice nada sobre si la tendencia es real. Hacen falta pruebas que fallen si cambia la conclusión.

| Prueba | Qué detecta |
|---|---|
| Producto original contra GIBS, por compuesto (`a7_original.py`) | Errores de decodificación, versión o remuestreo |
| Sensibilidad al algoritmo (MOD11 frente a MOD21) con umbral de discrepancia | Conclusiones que dependen de un solo algoritmo |
| Sensibilidad a la referencia (ensamble, rango y fracción de bloques con significancia) | Conclusiones que dependen de un cuadro |
| Sensibilidad a la sectorización (tabla de la sección 7 automatizada) | Estados de semáforo que dependen de un parámetro |
| Contraste sector − ciudad | Que el gradiente espacial exista sin depender de la referencia |
| Simulación de falsos positivos | Datos con tendencia cero y la misma estructura (dependencia entre sectores, autocorrelación y faltantes), para medir la tasa real de "rojos" del semáforo |
| Homogeneidad de referencias (Pettitt o SNHT) | Cambios de nivel en la referencia |
| NDVI y estabilidad de clase de cada referencia en `procesar.py`, con el dato de MOD13Q1 | Referencias que dejan de ser desierto |
| Estratificación por año de urbanización | Peso de la expansión en la tendencia |
| Cotejo de nivel con SEDAC UHI 2013 (capa de GIBS) | Que la diferencia nocturna de 2013 sea coherente con un producto independiente |
| Prueba de aceptación que lea el motivo exacto de cada falla conocida | Que `verificar.py` no oculte fallas como la de `S01` |

## 15. Dictamen de preparación para publicación académica

| Criterio | Estado |
|---|---|
| Reproducibilidad del cálculo | **Cumple.** Reproducido al 0.00005 °C de forma independiente |
| Corrección de la implementación estadística | **Cumple.** Theil-Sen, MK y BH coinciden con implementaciones propias |
| Procedencia de los datos | **Parcial.** GIBS coincide con el MOD11A2 v061 original sin sesgo, pero no es la fuente citable: la publicación debe usar el original con QC (sección 3) |
| Validez de la referencia | **No cumple.** RA y RB fallan el criterio del proyecto; la conclusión depende de la referencia |
| Robustez de la conclusión principal | **No cumple.** "7 de 8" baja a 3 de 8 con referencias objetivas y a 4 de 8 con MOD21 |
| Tratamiento de la dependencia y la autocorrelación | **Parcial.** BH es defendible, pero falta BY o permutación, y Hamed-Rao no actúa |
| Separación entre expansión y tejido consolidado | **No cumple** |
| Terminología | **Cumple en lo esencial.** Corregir insignias y descripción |
| Documentación de decisiones | **Parcial.** Hay afirmaciones falsas sobre la disponibilidad de MOD21 y NDVI |

**No está lista para publicar.** Lo que hoy se puede afirmar con respaldo:

1. **Ciudad completa.** Entre 2001 y 2019, en junio-agosto, la temperatura de superficie nocturna de la mancha urbana actual de Hermosillo subió más rápido que la de una referencia de desierto cercana. La magnitud está entre +0.2 y +0.4 °C/década según la referencia (MOD11, Terra).
2. **Gradiente espacial.** El aumento es mayor al oeste y al suroeste.
3. **Interpretación.** El resultado mezcla el calentamiento del tejido existente con el cambio de uso de suelo de la expansión.

Para una publicación se necesitan las correcciones 1 a 5 de la sección 13 y repetir esta auditoría sobre los nuevos resultados.

## 16. Seguimiento: correcciones 1 y 2 aplicadas (11 de diciembre de 2026)

Se aplicaron la corrección de la fuente (producto original v061 con filtro QC, D25) y la de las referencias (criterios objetivos congelados, D27). También se corrigieron la dependencia de `S01` y el aviso falso de ECOSTRESS (D28). El detalle cuantitativo está en [COMPARACION.md](COMPARACION.md). En resumen:

- **Primario:** de 7 a 3 sectores con aumento significativo (Suroeste, Oeste y Noroeste), con pendientes del 41 al 62 % de las anteriores.
- **Señal de ciudad:** la que esta auditoría daba por robusta (+0.43 contra RA) baja a +0.12 contra la referencia objetiva y deja de ser significativa.
- **Fragilidad:** con 2003-2019 o con MOD21, ningún sector es significativo.
- **Referencias:** D27, tal como se congeló, dejó un solo bloque, así que su incertidumbre no se puede estimar con el método registrado.

Siguen abiertas las correcciones 3 a 11 y las decisiones científicas de la sección 6 de COMPARACION.md.
