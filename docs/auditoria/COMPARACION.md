# Comparación de metodologías de la Vía B: línea base frente a la corrección de fuente y referencias

Fecha: 11 de diciembre de 2026. Aplica las correcciones 1 y 2 de la auditoría ([INFORME.md](INFORME.md), sección 13): fuente original con filtro QC y referencias de desierto objetivas. Se escribió antes de confirmar los cambios; entraron a `main` el 23 de diciembre con el PR #45.

| | Línea base (PR #45) | Metodología nueva |
|---|---|---|
| LST | Colores de NASA GIBS convertidos a K (paleta de 0.6 K), sin QC (D18) | MOD11A2, MYD11A2, MOD21A2 y MYD21A2 v061 originales (Microsoft Planetary Computer), con filtro QC (D25) |
| Rejilla y pesos | Web Mercator nivel 7 de GIBS; área geodésica celda ∩ polígono (D23) | Sinusoidal nativa de 926.6 m; área exacta píxel ∩ polígono en esa proyección, que conserva áreas (D25) |
| Referencia del primario | RA, cuadro esquemático de 9 celdas (NDVI 0.229) | Ensamble de bloques de desierto con criterios congelados (D27). Resultó un solo bloque: HMO-R01 (NDVI 0.185) |
| `ref_b` | RB, cuadro esquemático (NDVI 0.243, reverdeciendo) | Bloque más cercano; con un solo bloque, sin dato (regla de D27) |
| MOD21 | Sin dato | MOD21A2 de 8 días, mismo criterio de D03 que MOD11 (D26) |
| Datos guardados | `via-b/datos/linea_base/2026-12-11_gibs_ra/` | `via-b/datos/reales/` |

Las reglas D25 a D28 se escribieron en `docs/DECISIONES.md` antes de recalcular. Ningún criterio de selección de referencias usa valores ni tendencias de LST; solo cuenta en cuántos años hay dato.

## 1. Resultado primario por sector

MOD11 Terra de noche, junio a agosto de 2001-2019; tendencia de (sector − referencia) en °C/década con IC 95 % de Sen; semáforo D16 sin cambios.

| Sector | Antes: pendiente [IC] | p FDR | Estado | Ahora: pendiente [IC] | p FDR | Estado | IC bootstrap de la serie (D27) | Pendiente mínima detectable antes / ahora |
|---|---|---|---|---|---|---|---|---|
| Centro | +0.34 [0.05, 0.66] | 0.028 | Aumento | +0.10 [−0.24, 0.46] | 0.83 | No significativa | −0.16 a 0.35 | 0.56 / 0.60 |
| Norte | +0.32 [0.10, 0.71] | 0.019 | Aumento | +0.20 [−0.15, 0.50] | 0.42 | No significativa | −0.11 a 0.53 | 0.66 / 0.67 |
| Noreste | +0.40 [0.09, 0.62] | 0.028 | Aumento | +0.12 [−0.28, 0.45] | 0.83 | No significativa | −0.23 a 0.43 | 0.57 / 0.74 |
| Sureste | +0.23 [−0.06, 0.43] | 0.093 | No significativa | −0.04 [−0.44, 0.25] | 0.83 | No significativa | −0.32 a 0.23 | 0.55 / 0.66 |
| Sur | +0.37 [0.00, 0.61] | 0.049 | Aumento | +0.01 [−0.28, 0.36] | 0.83 | No significativa | −0.27 a 0.26 | 0.60 / 0.64 |
| Suroeste | +0.68 [0.50, 0.89] | < 0.001 | Aumento | +0.28 [0.08, 0.53] | 0.038 | Aumento | 0.09 a 0.45 | 0.38 / 0.52 |
| Oeste | +0.60 [0.42, 0.88] | < 0.001 | Aumento | +0.24 [0.12, 0.50] | 0.010 | Aumento | 0.16 a 0.34 | 0.39 / 0.41 |
| Noroeste | +0.52 [0.24, 0.78] | 0.001 | Aumento | +0.32 [0.07, 0.53] | 0.038 | Aumento | 0.15 a 0.50 | 0.45 / 0.49 |

**Cobertura:** antes y ahora, 19 años válidos y 100 % de cobertura media del área en todos los sectores.

**Conteo:** de 7 a 3 sectores con aumento significativo. Suroeste, Oeste y Noroeste siguen significativos, con pendientes que son del 41 al 62 % de las anteriores.

**Ciudad completa:** la media de los ocho sectores menos R01 da +0.12 °C/década (IC −0.10 a 0.42, p = 0.52). Contra RA la misma cuenta daba +0.43 (p = 0.0008). Ya no hay señal significativa a escala de ciudad.

**Por qué cambió.** Descomposición con el cálculo intermedio de la auditoría (producto original con QC, todavía contra RA):

| Sector | Antes | Efecto de la fuente | Efecto de la referencia | Ahora |
|---|---|---|---|---|
| Centro | +0.34 | −0.05 | −0.19 | +0.10 |
| Norte | +0.32 | +0.01 | −0.13 | +0.20 |
| Noreste | +0.40 | −0.06 | −0.22 | +0.12 |
| Sureste | +0.23 | −0.06 | −0.22 | −0.04 |
| Sur | +0.37 | −0.07 | −0.28 | +0.01 |
| Suroeste | +0.68 | −0.11 | −0.29 | +0.28 |
| Oeste | +0.60 | −0.06 | −0.30 | +0.24 |
| Noroeste | +0.52 | −0.03 | −0.16 | +0.32 |

Casi todo el cambio viene de la referencia. La LST absoluta de R01 sube +0.48 °C/década (IC −0.03 a 1.02, p = 0.08). La de RA subía +0.25 (p = 0.12), y la de los sectores sube de +0.18 (Sureste) a +0.95 (Oeste). Con una referencia que se calentó casi como la ciudad, la diferencia casi no crece.

## 2. Variantes (conteo de sectores con aumento / no significativos / sin dato)

| Variante | Antes | Ahora | Nota |
|---|---|---|---|
| Primario (Terra, 2001-2019) | 7 / 1 / 0 | 3 / 5 / 0 | |
| `con_deriva` (2001-2025) | 2 / 6 / 0 | 0 / 8 / 0 | 2025 sin dato: el catálogo solo publica hasta el compuesto del 26 de junio (D25) |
| `aqua` (01:30, 2003-2019) | 7 / 1 / 0 | 2 / 6 / 0 | Suroeste +0.65 y Noroeste +0.58; Oeste +0.48 con p FDR = 0.050, justo en el límite |
| `ref_b` | 3 / 5 / 0 | 0 / 0 / 8 | Sin dato por regla: D27 dio un solo bloque |
| `mod21` | 0 / 0 / 8 (sin dato) | 0 / 8 / 0 | Ningún sector significativo; IC de 0.7 a 1.2 °C/década de ancho |
| `sin_2001_2002` (Terra, 2003-2019) | 4 / 4 / 0 | 0 / 8 / 0 | Suroeste +0.29 (p FDR 0.17), Oeste +0.24 (0.15), Noroeste +0.29 (0.17) |

**Lectura.** Los tres aumentos del primario no son robustos a dos elecciones razonables:
- **Quitar 2001-2002:** ninguno sigue significativo.
- **Cambiar a MOD21:** tampoco.

Se mantienen con Aqua (Suroeste y Noroeste, y Oeste en el límite). La dirección positiva en el oeste y el suroeste sí es consistente en todas las variantes, pero la significancia no.

## 3. Calidad (QC) y observaciones descartadas

Filtro de D03, igual al de `exportar_ee.js`. Conteo sobre los píxel-compuestos con valor de los 9 polígonos (`export/origen.json`; por polígono y año en las columnas `obs_con_valor` y `obs_descartadas_qc` de `suncity_lst.csv`).

| Producto | Observaciones con valor | Descartadas por QC | Fracción |
|---|---|---|---|
| MOD11 Terra noche (2001-2025) | 152,472 | 568 | 0.37 % |
| MOD11 Terra día (2003-2019) | 114,496 | 3,078 | 2.69 % |
| MOD11 Aqua noche (2003-2019) | 108,364 | 511 | 0.47 % |
| MOD11 Aqua día (2003-2019) | 114,861 | 20,955 | **18.24 %** |
| MOD21 Terra y Aqua, día y noche | 452,464 | 0 | 0 % |

- **MOD21 no descarta nada.** Con dato, sus bits 0-1 siempre valen 0 o 1, y la regla de D25 para MOD21 solo mira esos bits. A MOD11 se le exige además error de LST ≤ 2 K; MOD21 no tiene ese segundo criterio. Es una asimetría que hay que decidir (sección 6).
- **Temporada incompleta:** MOD11 Terra 2025 tiene 4 compuestos publicados (el último, del 26 de junio), así que el año queda sin dato por la regla de D25.
- **Años no leídos:** cada producto se lee solo en los años que usa algún cálculo. En los demás, `procesar.py` los cuenta como "sin cobertura" en sus avisos; no son descartes por QC.

## 4. ¿MOD11 y MOD21 son comparables?

`via-b/datos/reales/comparabilidad_mod11_mod21.json`, MODIS Terra de noche 2001-2019:

| Comprobación | Resultado |
|---|---|
| Rejilla | Misma: 1,200 × 1,200 píxeles de 926.6 m en h08v06; los orígenes difieren en 1 mm (redondeo de cabecera) |
| Fechas | Los mismos compuestos de 8 días en los 19 años |
| Muestreo (mancha y referencia) | 91.3 % de los píxel-compuestos válidos en ambos, 0.8 % solo en MOD11, 0.7 % solo en MOD21 y 7.2 % en ninguno |
| Nivel | MOD21 está +3.25 K por encima (percentiles 5 y 95: +2.53 y +3.82 K). Es lo esperado en suelo árido por la emisividad de TES |
| Patrón espacial (climatología por píxel) | r = 0.85 |
| Series anuales por polígono | r de 0.52 a 0.71 en los sectores y de 0.91 en R01 |
| Tendencia de la diferencia MOD21 − MOD11 | Ningún polígono con deriva significativa (de +0.09 a +0.39 °C/década, todos con p > 0.16) |
| Solo píxel-compuestos válidos en ambos | Las tendencias casi no cambian (por ejemplo, Oeste: MOD11 +0.24 → +0.30, MOD21 +0.34 → +0.34): la diferencia entre algoritmos no es de muestreo |

**Conclusión.** Los dos algoritmos son comparables en rejilla, fechas y muestreo, y no derivan uno respecto del otro. Lo que difiere es el ruido interanual: las series de MOD21 correlacionan solo de 0.5 a 0.7 con las de MOD11 y sus IC son de 1.2 a 2.7 veces más anchos. Por eso con MOD21 nada es significativo. No hay evidencia de que uno de los dos sesgue la tendencia. Hay evidencia de que la tendencia es chica frente al ruido.

## 5. Referencias de desierto e incertidumbre del ensamble

Embudo de D27 sobre los 41,400 píxeles de la ventana (`via-b/datos/sectorizacion/hermosillo/referencias.json`):

| Criterio (acumulado) | Píxeles |
|---|---|
| 1. A 5-35 km de la mancha y a más de 2 km de toda AGEB urbana del municipio | 6,763 |
| 2. Matorral abierto, pastizal o suelo desnudo, sin cambio de clase 2001-2019 | 1,952 |
| 3. A más de 2 píxeles de cualquier píxel agrícola | 1,654 |
| 4. NDVI de temporada < 0.20 y |tendencia| < 0.02 por década | 285 |
| 5. Elevación a ±100 m de la media de la mancha (226 m) | 171 |
| 6. 17 o más años con dato de LST | 171 |
| Bloques contiguos de 9 píxeles o más | **1 (HMO-R01, 66 píxeles)**; otros 50 grupos de 1 a 8 píxeles |

**R01:** 56.6 km² a 14 km al oeste, matorral abierto, NDVI 0.185 (+0.008 por década), elevación 154 m.

**Propagación de la incertidumbre.** Con un solo miembro, el bootstrap jerárquico de D27 no tiene referencias que remuestrear. Solo queda la parte de la serie: el bootstrap por bloques de 3 años da los intervalos de la tabla 1. La interfaz lo dice: "Hay un solo desierto de referencia: su incertidumbre no se puede estimar".

**Sensibilidad informativa (no es el método registrado).** Se calculó la tendencia de cada sector contra cada uno de los 51 grupos de píxeles que cumplen los seis criterios, de cualquier tamaño. Las pendientes son percentiles ponderados por píxeles (`resultados/sensibilidad_referencias.json`):

| Sector | Percentil 10 | Mediana | Percentil 90 | Píxeles de referencia con los que el aumento es significativo |
|---|---|---|---|---|
| Centro | +0.08 | +0.10 | +0.22 | 1 % |
| Norte | +0.11 | +0.20 | +0.24 | 4 % |
| Noreste | +0.10 | +0.12 | +0.21 | 2 % |
| Sureste | −0.15 | −0.04 | +0.03 | 0 % |
| Sur | −0.02 | +0.01 | +0.15 | 1 % |
| Suroeste | +0.28 | +0.31 | +0.46 | 90 % |
| Oeste | +0.25 | +0.27 | +0.47 | 88 % |
| Noroeste | +0.24 | +0.32 | +0.43 | 82 % |

Con cualquier referencia que cumpla D27, el resultado por sector es casi el mismo que con R01. Ese bloque no es un caso extremo: R01 domina la mediana porque concentra 66 de los 171 píxeles.

## 6. Decisiones: implementadas y pendientes

**Técnicas, implementadas** (no cambian ninguna regla científica):

| Decisión | Qué |
|---|---|
| D25 (acceso) | Mismo producto y mismo filtro QC que el export de Earth Engine, leídos de Planetary Computer sin cuenta; lector propio de COG; ponderación por área en la rejilla nativa |
| D28 | Sector prioritario de ECOSTRESS por ruta de datos; `verificar.py` acepta una falla conocida solo si trae el mensaje esperado |
| Línea base | Resultados anteriores guardados sin cambios en `via-b/datos/linea_base/2026-12-11_gibs_ra/` |
| Años leídos por producto | Solo los que usa algún cálculo; los demás quedan sin dato |
| Prueba de tendencia compartida | Compara con tolerancia de 0.0005 en lugar de redondear, para no fallar por empates de redondeo |

**Científicas, implementadas como propuesta y pendientes de aprobación de Navarrete y Mario:**

| Decisión | Pregunta abierta |
|---|---|
| D26 | ¿Se acepta MOD21A2 de 8 días con el mínimo de 3 compuestos, en lugar de MOD21A1 diario con 10 noches? |
| D27 | ¿Se aceptan los criterios de referencia? Hoy dejan un solo bloque. Si se quiere un ensamble real (más bloques, incertidumbre estimable), hay que cambiar un criterio, por ejemplo el tamaño mínimo o la tolerancia de elevación, y registrarlo antes de recalcular. No se hizo aquí para no elegir criterios viendo resultados |
| Filtro QC de MOD21 | ¿Se agrega un criterio de error de LST equivalente al de MOD11 (bits de exactitud de MOD21)? Hoy no descarta nada |
| Semáforo D16 | ¿Debe exigir también el intervalo que incluye la incertidumbre de la referencia, cuando haya más de un bloque? Hoy es solo informativo |
| Robustez temporal | Con 2003-2019, ningún sector es significativo. ¿Se comunica el primario 2001-2019 como resultado o como "señal frágil"? |
| D15 | Cerrar o no la decisión de referencias con D27 |

## 7. Verificación

- **`verificar.py`:** 9 PASA, 1 AVISO, 0 FALLA. El aviso son las dos fallas conocidas de datos reales, ahora con su motivo verdadero: Yale llega con el export de Earth Engine y ECOSTRESS con AppEEARS (D10). El ciclo diario ya pasa porque hay MOD21.
- **`probar_sectorizacion.py`:** 15 pruebas pasan, incluidas las nuevas de referencias (criterios de D27) y la del export (ponderación sinusoidal y QC documentado).
- **Lector de COG:** coincide bit a bit con Pillow en tres archivos completos y en una ventana.
- **Navegador (Edge, 1366 y 375 px):** sin errores de consola ni desborde horizontal. La tabla, el expediente, la ficha con la incertidumbre de la referencia y la lectura del mapa contra R01 se ven bien.

## 8. Limitaciones que siguen

- **Referencia única.** La conclusión depende de un solo bloque de desierto. La sensibilidad de la sección 5 sugiere que otro bloque que cumpla los criterios daría casi lo mismo, pero el método registrado no puede cuantificarlo.
- **Expansión urbana.** Lo que la auditoría llamó A2 (límites de 2025 aplicados a 2001-2019) sigue sin tratarse, por indicación explícita.
- **Bordes de sector.** Tampoco se trató el peso de las celdas de borde (A3), por la misma indicación.
- **Potencia.** La pendiente mínima detectable va de 0.41 a 0.74 °C/década. Con 19 años, una tendencia real menor puede quedar como no significativa.
- **Datos que no llegan.** Yale y ECOSTRESS siguen sin datos.
