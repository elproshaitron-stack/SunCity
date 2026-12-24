# Registro de cambios

Qué cambia en cada versión de SunCity, empezando por los resultados: si una cifra publicada cambió, aquí dice cuál y por qué. El número de la versión está en el pie de las páginas y en la etiqueta de Git.

## 2.0.0 (24 de diciembre de 2026)

Cambian los datos y los sectores de Hermosillo, las ciudades de Región y toda la interfaz. El número lo decidió Mario (D32 en [DECISIONES.md](docs/DECISIONES.md)). No hubo una 1.0, y el número no significa que el proyecto esté terminado: de las [diez condiciones](docs/calidad/condiciones.md) del plan de cierre, siete se cumplen y tres se cumplen en parte.

### Resultados

**Hermosillo: cambian.** No se comparan uno a uno con los de la 0.9.0, porque cambiaron los sectores, la fuente y el desierto de referencia.

| | 0.9.0 | 2.0.0 |
|---|---|---|
| Sectores | Seis cuadros esquemáticos | Ocho sectores analíticos hechos con AGEB de INEGI; no son divisiones oficiales (D22) |
| Temperatura de la superficie | Leída de los colores de NASA GIBS, sin filtro de calidad (D18) | Productos MODIS v061 originales, con filtro de calidad (D25) |
| Desierto de referencia | Un cuadro esquemático | Un bloque elegido con criterios escritos antes de calcular (D27) |
| Sectores con aumento significativo, 2001-2019 | 5 de 6 | 3 de 8: Suroeste, Oeste y Noroeste |
| Pendiente de esos sectores, en °C por década | de +0.42 a +0.82 | de +0.24 a +0.32 |

Esos tres aumentos dependen de cómo se calculen. Sin los años 2001 y 2002, con los de deriva hasta 2025 o con MOD21 en lugar de MOD11, ninguno es significativo; con el satélite Aqua se mantienen Suroeste y Noroeste. La [comparación](docs/auditoria/COMPARACION.md) separa, con los mismos ocho sectores, cuánto del cambio viene de la fuente y cuánto de la referencia.

**Región: no cambian.** El cálculo de la tendencia es el mismo, y las series guardadas de Hermosillo y Mexicali son idénticas. La página abre ahora con la temperatura media; antes, con la mínima.

### Nuevo

- **Región.** Las 22 ciudades de 250 mil habitantes o más de los nueve estados del norte de México, cada una con su silueta y una copia guardada de su serie por si NASA POWER no responde (D30). Antes eran Hermosillo y Mexicali.
- **Hermosillo.** La variante con MOD21 ya tiene datos (D26), y el paso de las celdas del satélite a cada sector se pondera por área (D23).
- **Interfaz.** Un solo sistema visual con la escena en 3D: lo lleno es significativo y lo hueco no se distingue de cero (D29). En pantallas de menos de 900 px la escena se enciende cuando la pides (D31).
- **Calidad.** Cada cambio se prueba en Chromium, Firefox y WebKit a tres tamaños, con accesibilidad, teclado, capturas del catálogo y el perfil móvil de Lighthouse. `verificar.py` vigila además los tokens de diseño, los archivos de terceros y las afirmaciones que el plan no permite.

### Si vienes de la 0.9.0

- Los sectores ya no se llaman `S01` a `S06`, sino `HMO-C`, `HMO-N` y así por rumbo. Un enlace con `?sector=S01` abre la página sin elegir sector.
- Los enlaces de Región y las columnas de los CSV no cambian.

### Lo que falta

- Una dirección pública (C15).
- El cotejo con Yale y el acercamiento de ECOSTRESS (C13).
- La revisión con lector de pantalla y la prueba en un celular real (condición 4, B10).
- Vistos buenos: de Navarrete, los sectores (D22), el diseño (D29) y las ciudades (D30); de Navarrete y Mario, MOD21 de 8 días (D26), las referencias de desierto (D27) y la escena a pedido (D31). Si cambia D27, cambian los resultados de Hermosillo.

## 0.9.0 (15 de noviembre de 2026)

La versión del NASA Space Apps Challenge 2026. No tiene etiqueta; su estado es el commit `1a6e815`.

- **Región.** Consulta NASA POWER para cualquier punto del planeta y dice qué variable cambia, cuánto por década y si el cambio es significativo.
- **Hermosillo.** Seis sectores esquemáticos comparados con su desierto, con MODIS leído de NASA GIBS.
- **Base común.** Componentes con catálogo, página de Método y `verificar.py` en la integración continua.
