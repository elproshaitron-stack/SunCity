# Línea base histórica: GIBS y referencia RA (11 de diciembre de 2026)

Copia sin cambios de `via-b/datos/reales/` en el commit `fa6a1ea` (PR #45), antes de cambiar la fuente y las referencias (D25 a D27). Se conserva para comparar metodologías; la interfaz no la lee.

| Elemento | Valor en esta línea base |
|---|---|
| LST | Colores de NASA GIBS (MOD11A2 y MYD11A2, nivel 7 de Web Mercator) convertidos a K con la paleta de 0.6 K (D18); sin filtro QC |
| Ponderación | Área geodésica de cada celda de GIBS dentro del polígono (D23) |
| Referencia del primario | RA, cuadro esquemático de 9 celdas (D15) |
| Referencia de `ref_b` | RB, cuadro esquemático |
| MOD21 | Sin dato |
| Resultado primario | 7 de 8 sectores con aumento significativo de la diferencia nocturna sector − RA, de +0.32 a +0.68 °C/década |

La auditoría de `docs/auditoria/INFORME.md` explica por qué esta versión no es la definitiva.
