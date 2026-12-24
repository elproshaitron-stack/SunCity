# SunCity · Sonora Calor

Herramienta para responder **qué variable climática cambia en una región, cuánto por década y si el cambio es significativo**. Proyecto del equipo para NASA Space Apps Challenge 2026, sede Hermosillo (14 y 15 de noviembre de 2026).

> **Estado al 24 de diciembre de 2026, versión 2.0.0 ([qué cambió](CHANGELOG.md)):**
> - **Vía A, real.** Consulta en vivo NASA POWER (MERRA-2, 1981-2025) para cualquier punto del planeta. Trae las 22 ciudades del norte de México con 250 mil habitantes o más, con su silueta de INEGI y una copia guardada de su serie por si NASA no responde (D30).
> - **Vía B, datos reales de MODIS.** Las series, las tendencias, el semáforo, el ciclo diario y las variantes salen de los productos MODIS v061 originales (D25), sobre ocho sectores analíticos hechos con AGEB urbanas de INEGI (D22). No son divisiones oficiales. La tendencia primaria usa 2001–2019.
> - **Lo que espera un visto bueno.** Las referencias de desierto (D27), MOD21 de 8 días (D26) y la escena a pedido en el celular (D31), de Navarrete y Mario; los sectores (D22), el diseño (D29) y las ciudades (D30), de Navarrete. Los resultados pueden cambiar si cambia D27.
> - **Lo que falta.** El cotejo de Yale, el acercamiento de ECOSTRESS (D10), una dirección pública y la revisión con lector de pantalla y en un celular real. Consulta los [metadatos](via-b/datos/reales/metadatos.json), el [plan de cierre](docs/07-PLAN-DE-CIERRE.md) y el [estado de sus diez condiciones](docs/calidad/condiciones.md).

## Qué se entrega

Una sola herramienta con dos niveles que comparten el mismo cálculo de tendencia.

| | Vía A: herramienta a escala | Vía B: Hermosillo |
|---|---|---|
| Desarrollador | Navarrete | Mario |
| Pregunta | ¿Qué variable cambia en mi región, cuánto, y es significativo? | ¿Qué sectores se calientan de noche más rápido que su desierto? |
| Datos | NASA POWER (MERRA-2), 1981–2025, sin clave | MODIS v061 original (MOD11 y MOD21, Terra y Aqua), a 1 km. ECOSTRESS a 70 m pendiente para el acercamiento |
| Escala | Celda de reanálisis: no distingue una ciudad | Sector de 9 km² o más |
| Cálculo | Theil-Sen + Mann-Kendall en el navegador | La misma función en Python, con variantes y FDR |

El pitch vende la Vía A; el trabajo científico vive en la Vía B.

```mermaid
flowchart LR
    P[("NASA POWER<br/>MERRA-2")] --> A["Vía A<br/>navegador, JavaScript"]
    M[("MODIS v061<br/>Planetary Computer")] --> B["Vía B<br/>Python + interfaz"]
    C["compartido/<br/>objeto de resultado<br/>componente de serie anual"]
    A --- C
    B --- C
    A -- "enlace: ver dentro de Hermosillo" --> B
```

## Documentación

| Documento | Contenido |
|---|---|
| [CHANGELOG.md](CHANGELOG.md) | Qué cambia en cada versión, empezando por los resultados |
| [docs/01-PLAN.md](docs/01-PLAN.md) | Decisión, alcance, equipo, riesgos, qué no se afirma |
| [docs/02-FASES.md](docs/02-FASES.md) | Fases, puertas, entregables, pruebas de aceptación, orden de recorte |
| [docs/03-ARQUITECTURA.md](docs/03-ARQUITECTURA.md) | Diagramas: componentes, flujos, contrato entre vías, carpetas |
| [docs/04-DATOS-Y-APIS.md](docs/04-DATOS-Y-APIS.md) | Productos, identificadores, filtros de calidad, estado de verificación |
| [docs/05-MODELOS.md](docs/05-MODELOS.md) | Modelos A a J, fórmulas, potencia estadística, variantes |
| [docs/06-PLAN-AGENTES.md](docs/06-PLAN-AGENTES.md) | Auditoría, plan de tres agentes (Codex, Antigravity, Claude) y tablero de tareas. Reglas en [AGENTS.md](AGENTS.md) |
| [docs/07-PLAN-DE-CIERRE.md](docs/07-PLAN-DE-CIERRE.md) | Plan de cierre: qué significa "terminado", sistema de diseño, normas ISO y tablero para tres personas (A, B, C) |
| [docs/METODO.md](docs/METODO.md) | Método para el público: datos, cálculo, cómo leer un resultado, glosario, límites y fuentes. La página `/metodo/` lo muestra tal cual |
| [docs/DECISIONES.md](docs/DECISIONES.md) | Registro de decisiones. **Se llena antes de calcular la primera tendencia** |
| [docs/SunCity-Documentacion.pdf](docs/SunCity-Documentacion.pdf) | Los documentos del 14 de noviembre de 2026 en un solo PDF. Es anterior a la 2.0.0: para lo vigente, usa los de esta tabla |

## Estructura del repositorio

```text
SunCity/
├── index.html             Portada
├── 404.html               Página no encontrada
├── manifest.webmanifest
├── CHANGELOG.md           Qué cambia en cada versión
├── servir.py              Servidor local (muestra 404.html en rutas que no existen)
├── requirements.txt
├── metodo/                Método, glosario y fuentes: muestra docs/METODO.md
├── docs/                  Plan, fases, arquitectura, datos, modelos, decisiones, método y calidad
│   └── calidad/           Evidencia ISO 9241-110, ISO/IEC 25010 y recorrido de accesibilidad
├── compartido/            Lo que usan las dos vías
│   ├── tokens.css         Colores, tipografía, espacio, radios y movimiento
│   ├── componentes.css    Componentes sc- con todos sus estados
│   ├── componentes.js     Hoja, diálogo, toast, barra, pie y demás comportamiento
│   ├── catalogo.html      Cada componente y cada estado, en los tres temas
│   ├── iconos.svg         Juego único de íconos
│   ├── termico.css        Maqueta común de las páginas con escena (D29)
│   ├── escena.js          Motor 3D de la escena: bloques de dato sobre MapLibre
│   ├── vista.js           Cámara, resplandor y rótulos de la escena, y cuándo se enciende (D31)
│   ├── regla.js           Una estimación con su intervalo sobre un eje con el cero a la vista
│   ├── piezas.js          Utilidades comunes: DOM, cifras y preferencias de quien mira
│   ├── portada/           La escena de la portada, y las capturas de las tres escenas para celular
│   ├── revelado.py        Tono nocturno de las fotografías de fondo (solo para generarlas)
│   ├── lst-noche.js       Temperatura de la superficie de noche (MODIS) desde NASA GIBS
│   ├── serie-anual.js     Gráfica de la serie anual
│   ├── mapa-estilo.js     Estilo del mapa anterior; ya no lo usa ninguna página
│   ├── tendencia.py       Función de referencia (Theil-Sen, Mann-Kendall, FDR)
│   └── marca/             Logo e íconos (generar.py los produce desde logo-original.webp)
├── via-a/                 Región: cualquier punto del planeta con NASA POWER
└── via-b/                 Hermosillo: escena, expediente y procesamiento/ (MODIS → CSV)
```

## Primeros pasos

Desde la raíz del repositorio:

```bash
python servir.py
```

- Portada: <http://localhost:8000/>
- Vía A: <http://localhost:8000/via-a/>
- Vía B: <http://localhost:8000/via-b/>
- Método: <http://localhost:8000/metodo/>
- Catálogo de componentes: <http://localhost:8000/compartido/catalogo.html>

Pruebas de la estadística:

```bash
pip install -r requirements.txt
python via-a/pruebas/generar_casos.py
node via-a/pruebas/probar_tendencia.cjs
```

## Equipo

| Persona | Responsabilidad |
|---|---|
| Navarrete | Vía A (terminada); estadística y `DECISIONES.md`; datos de la Vía B en Earth Engine y AppEEARS; estación de aire |
| Mario | Vía B: mapa, expediente por sector, semáforo y componente de serie anual compartido |

El equipo son dos personas. Los roles que el plan v5 daba a Carlos (estadística), Ángel Díaz (datos) y Emilio (estación y segunda ciudad) pasan a Navarrete, porque la Vía A ya está lista.

## Puertas

| Cuándo | Vía A | Vía B |
|---|---|---|
| Sáb 13:00 | Serie de Hermosillo dibujada desde POWER | Mapa y expediente con datos de prueba en el formato fijo |
| Sáb 17:00 | Theil-Sen y Mann-Kendall en JavaScript, iguales a Python; cinco variables con definición | Interfaz leyendo `serie.csv` real; barras del ciclo diario |
| Sáb 22:00 | Flujo de tres preguntas completo; segunda ciudad cargada | Primer `resultados.csv` conectado; curva de variantes |
| Dom 12:00 | Enlace hacia la Vía B; pruebas de aceptación | Pruebas de aceptación de v4 |
| Dom 15:00 | Funciones congeladas | Funciones congeladas |
| Dom 20:00 | Envío | Envío |

## Reglas del proyecto

1. Ninguna tendencia se calcula antes de registrar sus reglas en `docs/DECISIONES.md`.
2. Las dos vías devuelven el mismo objeto de resultado: `n_anios`, `pendiente_c_decada`, `ic95_inf`, `ic95_sup`, `p`.
3. Los CSV de v4 no cambian de nombre ni de columnas.
4. Una tendencia no significativa se muestra igual: veredicto gris con pendiente e intervalo.
5. No se afirma que Hermosillo sea un oasis de día frente a su desierto hasta tener el Modelo J, ni que el proyecto mida salud o temperatura del aire. Lista completa en [docs/01-PLAN.md](docs/01-PLAN.md#7-lo-que-no-se-afirma).

## Fuente de esta documentación

Sonora Calor, Plan v5 (14 de noviembre de 2026). El Plan v4 (PDF del 10 de noviembre) no está en el repositorio; lo que depende de él está marcado como "definido en v4" en cada documento.
