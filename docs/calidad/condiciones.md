# Las diez condiciones de "terminado" (A18)

Revisión del 24 de diciembre de 2026 sobre la rama del [PR #43](https://github.com/elproshaitron-stack/SunCity/pull/43), con `main` (`07849d5`) integrado, versión 0.9.0. De las diez condiciones del [plan de cierre](../07-PLAN-DE-CIERRE.md), 7 se cumplen, 2 se cumplen en parte y 1 sigue pendiente.

`python verificar.py` termina con **13 PASA, 1 AVISO, 0 FALLA y código 0**. La paridad de tendencia entre Python y JavaScript pasa los 119 casos. Los datos de prueba pasan 7 de 7 comprobaciones de aceptación y los observados, 5 de 7: faltan Yale y ECOSTRESS. La evidencia de las condiciones 2 a 6 son las [comprobaciones del PR #43](https://github.com/elproshaitron-stack/SunCity/pull/43/checks): cada una guarda su informe.

| # | Condición | Estado | Evidencia hoy | Qué falta y de quién |
|---|---|---|---|---|
| 1 | Las dos vías usan los mismos tokens y componentes | **Cumple** | Las cinco rutas usan componentes `sc-` y el tema térmico de `tokens.css` (D29). Cada color, radio y tamaño de letra sale de un token: `verificar.py` falla si encuentra uno suelto, con las excepciones justificadas en el verificador | — |
| 2 | Cada componente tiene todos sus estados dibujados | **Cumple** | `compartido/catalogo.html`: 20 componentes, cada estado en los tres temas, con su código; cursor, foco y presionado fijados desde el CSS real. La integración continua compara 60 capturas, una por componente y por tema | — |
| 3 | Cada pantalla resuelve carga, vacío, error, sin red y datos parciales según corresponda | **Cumple** | Playwright cubre carga, serie vacía, respaldo y error de POWER, semana sin NASA GIBS, escena 3D que no se descarga, recuperación de CSV dañado, sector sin cálculo, datos parciales y reintento de Método. La condición 7 recoge la prueba de red externa bloqueada | — |
| 4 | Accesibilidad WCAG 2.2 AA | Parcial | 36 escenarios de axe a tres tamaños sin infracciones, con la escena encendida y sin encender. 15 recorridos automáticos con el tabulador: en cada parada el foco está a la vista, nada lo tapa y al final se sale de la página. El [recorrido A15](recorrido-a15.md) registra el orden del foco y las correcciones | Revisión con NVDA o VoiceOver y prueba en celular real (B10) |
| 5 | Funciona en 375, 768 y 1366 px, en Chromium, Firefox y WebKit | **Cumple** | 171 pruebas de navegación: 19 a cada tamaño y en cada motor | — |
| 6 | Rápida en un celular con datos móviles | **Cumple** | Las cuatro rutas cumplen el presupuesto del tablero (tabla de abajo). Con menos de 900 px, la escena 3D se enciende a pedido (D31) | — |
| 7 | No depende de terceros para abrir | **Cumple** | MapLibre 5.24.1, las cuatro fuentes y los fondos de las escenas se sirven desde el sitio (licencias en `compartido/vendor/LICENCIAS.md`), y `verificar.py` comprueba que cada archivo de terceros sea el de su origen. Las pruebas de navegador corren con la red externa cerrada: Región usa la copia guardada y lo avisa, y dice qué falta del fondo; en Hermosillo, "Una semana" dice que NASA GIBS no respondió y lo demás sigue. Portada, Método, 404 y catálogo no piden nada de fuera | — |
| 8 | Segura como sitio estático | **Cumple** | Política de seguridad de contenido en las seis páginas: `script-src 'self'` (sin scripts en línea ni `onclick`), `connect-src` limitado a NASA POWER, NASA GIBS y OpenFreeMap, `object-src 'none'`. Ningún dato de una API entra por `innerHTML`. Sin violaciones en las seis páginas, en los tres motores | Si el servidor de publicación permite cabeceras, repetir la política como cabecera y sumar `frame-ancestors` (C15) |
| 9 | Publicada y versionada | No | Sin dirección pública, sin etiqueta `v1.0.0` y sin `CHANGELOG.md`. El sitio está listo para servirse desde la raíz del repositorio, sin compilación | Despliegue (Navarrete); C15; C16 |
| 10 | La Vía B muestra datos observados | Parcial | Desde D25 la Vía B calcula con los productos MODIS v061 originales (MOD11 y MOD21, Terra y Aqua), con filtro de calidad, sobre ocho sectores analíticos hechos con AGEB de INEGI (D22). `aceptacion.py` sobre `datos/reales/`: 5 PASA y 2 FALLA, porque faltan Yale y ECOSTRESS | Visto bueno de D22 (Navarrete) y de D26 y D27 (Navarrete y Mario); export de Earth Engine y AppEEARS para Yale y ECOSTRESS (C13) |

## Rendimiento móvil

Mediana de tres corridas por ruta, con el perfil móvil de Lighthouse, medida en la [integración continua](https://github.com/elproshaitron-stack/SunCity/actions/runs/51543652451/job/159298384857). El presupuesto pide rendimiento de 90 o más, LCP de hasta 2.5 s y CLS de hasta 0.1.

| Ruta | Rendimiento | LCP | CLS |
|---|---:|---:|---:|
| Portada | 98 | 1.803 s | 0.000 |
| Región | 98 | 1.804 s | 0.001 |
| Hermosillo | 98 | 1.806 s | 0.000 |
| Método | 99 | 1.655 s | 0.000 |

Antes de D31, con la escena 3D encendida al abrir, una medición local daba 61 en Región y 64 en Hermosillo.

## Evidencia pendiente

- **4.** Registrar la prueba manual con NVDA o VoiceOver y el recorrido en celular real.
- **9.** Verificar el despliegue de C15. Completar C16 con el registro de cambios y la etiqueta cuando se cumplan los criterios de cierre.
- **10.** Navarrete y Mario aprueban o cambian D26 y D27, y Navarrete, D22. El carril C integra Yale y ECOSTRESS cuando lleguen, comprueba los siete criterios de aceptación y guarda la evidencia de C13.

A18 se marca cuando las diez condiciones estén verificadas.

## Corrección registrada el 24 de diciembre

La primera versión de esta revisión dio por cumplida la condición 1 con evidencia solo de los colores, y el plan pide además que no quede "un radio o tamaño suelto". Quedaban 82 valores escritos a mano: 18 radios y 64 tamaños de letra. Pasaron a tokens y `verificar.py` los vigila. La observación venía de la revisión automática del PR #41.

## Corrección registrada el 15 de noviembre

El botón Atrás de la Vía A vuelve a la consulta anterior. La revisión A15 lo comprobó al cambiar mes y ciudad y retroceder dos veces. La evidencia de controlabilidad está en [9241-110.md](9241-110.md).
