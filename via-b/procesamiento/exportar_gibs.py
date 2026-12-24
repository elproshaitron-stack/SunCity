"""Export de MODIS MOD11 desde NASA GIBS, con el mismo formato que el de Earth Engine.

Mientras no haya export de Earth Engine (pasos 1 a 4 de README.md), este script baja de NASA GIBS
los compuestos de 8 días de MOD11A2 (Terra) y MYD11A2 (Aqua), de día y de noche, para la temporada
de cada año, y escribe `suncity_lst.csv` y `suncity_extra.csv` en la carpeta del export. Después
`procesar.py` hace el cálculo de siempre sin cambios.

    python via-b/procesamiento/exportar_gibs.py                  # escribe en via-b/datos/reales/export/
    python via-b/procesamiento/procesar.py

Cómo se lee la temperatura: GIBS publica cada compuesto como mosaico PNG (nivel 7, píxeles de unos
1.1 km en Hermosillo) pintado con la paleta oficial `MODIS_Land_Surface_Temp.xml`. Cada color de la
paleta es un intervalo de 0.6 K, así que el color de un píxel da su temperatura con ±0.3 K. Si menos
del 99 % de los píxeles con dato coincide con la paleta, el script se detiene.

Diferencias con el export de Earth Engine (registradas en docs/DECISIONES.md, D18):
  - Sin MOD21: GIBS no lo publica. La variante mod21 y el rango MOD11-MOD21 quedan sin dato.
  - Sin filtro de bits de calidad (QC): GIBS pinta el valor de LST que trae el producto; los píxeles sin
    dato o con nubes ya vienen vacíos, pero no se aplica el filtro fino de D03 por error estimado.
  - Resolución de 0.6 K por la paleta, y píxeles reproyectados a Web Mercator.
  - Sin población ni NDVI: suncity_extra.csv lleva solo el área de cada polígono.
  - Sin Yale: no se escribe suncity_yale.csv y el ciclo diario va sin el signo de Yale.

Cómo se pasa de celdas a polígonos (D23): cada celda de la rejilla de GIBS se recorta con el polígono y
pesa por el área geodésica de la intersección (sectorizacion/celdas.py). La media del polígono es la
media ponderada de las celdas con dato, y la cobertura de D03 es la fracción del área con dato.
`pix_validos` y `pix_total` se escriben en celdas equivalentes (área entre área de una celda), así que
`procesar.py` sigue calculando la cobertura como su cociente.

Requiere Pillow, además de lo de requirements.txt.
"""
import argparse
import csv
import io
import json
import math
import sys
import time
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from pathlib import Path

import numpy as np
from PIL import Image
from shapely.geometry import shape

AQUI = Path(__file__).resolve().parent
VIA_B = AQUI.parent
sys.path.insert(0, str(AQUI))
import parametros as P  # noqa: E402
sys.path.insert(0, str(AQUI / "sectorizacion"))
from celdas import NIVEL as NIVEL_REJILLA, celdas_ponderadas  # noqa: E402
from comun import area_geodesica_km2  # noqa: E402

GIBS = "https://gibs.earthdata.nasa.gov"
PALETA = f"{GIBS}/colormaps/v1.3/MODIS_Land_Surface_Temp.xml"
NIVEL = NIVEL_REJILLA
AGENTE = "SunCity-procesamiento/1.0"

# producto del export → capa de GIBS, satélite, paso y primer año con datos
CAPAS = {
    "MOD11_Terra_noche": ("MODIS_Terra_L3_Land_Surface_Temp_8Day_Night", "Terra", "2230", 2001),
    "MOD11_Terra_dia":   ("MODIS_Terra_L3_Land_Surface_Temp_8Day_Day",   "Terra", "1030", 2001),
    "MOD11_Aqua_noche":  ("MODIS_Aqua_L3_Land_Surface_Temp_8Day_Night",  "Aqua",  "0130", 2003),
    "MOD11_Aqua_dia":    ("MODIS_Aqua_L3_Land_Surface_Temp_8Day_Day",    "Aqua",  "1330", 2003),
}


def bajar(url, intentos=4):
    for i in range(intentos):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": AGENTE})
            with urllib.request.urlopen(req, timeout=40) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            if i == intentos - 1:
                raise
        except Exception:
            if i == intentos - 1:
                raise
        time.sleep(1.5 * (i + 1))


def paleta():
    """Color (r, g, b) → K, centro del intervalo de cada entrada de la paleta."""
    raiz = ET.fromstring(bajar(PALETA))
    mapa = {}
    for cm in raiz.iter("ColorMap"):
        if cm.get("title") != "Land Surface Temperature":
            continue
        for e in cm.iter("ColorMapEntry"):
            v = [float(x) for x in e.get("value").strip("[]()").split(",")]
            mapa[tuple(int(c) for c in e.get("rgb").split(","))] = (v[0] + v[1]) / 2
    if len(mapa) < 200:
        raise SystemExit(f"La paleta de GIBS trajo {len(mapa)} colores; se esperaban 252.")
    return mapa


def compuestos(anio):
    """Inicio de cada compuesto de 8 días que empieza dentro de la temporada (D14)."""
    fechas = []
    for dia in range(1, 367, 8):
        f = date(anio, 1, 1) + timedelta(days=dia - 1)
        if f.year == anio and P.MES_INICIO <= f.month <= P.MES_FIN:
            fechas.append(f.isoformat())
    return fechas


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--geojson", type=Path,
                    default=VIA_B / "datos" / "sectorizacion" / "hermosillo" / "sectores_completo.geojson")
    ap.add_argument("--salida", type=Path, default=VIA_B / "datos" / "reales" / "export")
    ap.add_argument("--hilos", type=int, default=8)
    a = ap.parse_args()
    a.salida.mkdir(parents=True, exist_ok=True)

    geo = json.loads(a.geojson.read_text(encoding="utf-8"))
    poligonos = [(f["properties"]["id"], f["properties"]["tipo"], f["geometry"]) for f in geo["features"]]
    pix = {pid: celdas_ponderadas(shape(g)) for pid, _, g in poligonos}
    mosaicos = sorted({(mx, my) for lista in pix.values() for mx, my, *_ in lista})
    colores = paleta()
    por_clave = {(r << 16) | (g << 8) | b: v for (r, g, b), v in colores.items()}
    print(f"Paleta: {len(colores)} colores. Polígonos: {len(poligonos)}. Mosaicos de nivel {NIVEL}: {mosaicos}")

    trabajos = []
    for prod, (capa, _, _, desde) in CAPAS.items():
        for anio in range(max(P.ANIO_INICIO, desde), P.ANIO_FIN + 1):
            for f in compuestos(anio):
                for mx, my in mosaicos:
                    trabajos.append((prod, capa, anio, f, mx, my))

    coincidencia = [0, 0]

    def leer(t):
        prod, capa, anio, f, mx, my = t
        url = f"{GIBS}/wmts/epsg3857/best/{capa}/default/{f}/GoogleMapsCompatible_Level{NIVEL}/{NIVEL}/{my}/{mx}.png"
        datos = bajar(url)
        if datos is None:
            return t, None
        img = np.asarray(Image.open(io.BytesIO(datos)).convert("RGBA")).astype(np.int64)
        k = np.full(img.shape[:2], np.nan)
        opaco = img[..., 3] > 0
        claves = (img[..., 0] << 16) | (img[..., 1] << 8) | img[..., 2]
        unicas, inversa = np.unique(claves[opaco], return_inverse=True)
        valores = np.array([por_clave.get(int(u), np.nan) for u in unicas])
        k[opaco] = valores[inversa]
        return t, (k, int(opaco.sum()), int(np.isfinite(k).sum()))

    t0 = time.time()
    rejillas = {}
    with ThreadPoolExecutor(a.hilos) as ex:
        for n, (t, r) in enumerate(ex.map(leer, trabajos), 1):
            if r is not None:
                k, opacos, ok = r
                coincidencia[0] += ok
                coincidencia[1] += opacos
                rejillas[t] = k
            if n % 100 == 0 or n == len(trabajos):
                print(f"  {n}/{len(trabajos)} mosaicos ({time.time() - t0:.0f} s)")
    if coincidencia[1] == 0 or coincidencia[0] / coincidencia[1] < .99:
        raise SystemExit(f"Solo {coincidencia[0]} de {coincidencia[1]} píxeles coinciden con la paleta: se detiene.")
    print(f"Píxeles con dato que coinciden con la paleta: {coincidencia[0] / coincidencia[1]:.4%}")

    filas = []
    for prod, (capa, sat, paso, desde) in CAPAS.items():
        for anio in range(P.ANIO_INICIO, P.ANIO_FIN + 1):
            fechas = compuestos(anio) if anio >= desde else []
            for pid, tipo, _ in poligonos:
                # Por celda: media de los compuestos válidos de la temporada (D02); luego media del
                # polígono ponderada por el área de cada celda dentro del polígono (D23)
                medias, pesos, obs, equiv_ok, equiv_total = [], [], [], 0.0, 0.0
                for mx, my, i, j, w, a_celda in pix[pid]:
                    equiv_total += w / a_celda
                    vals = [rejillas[(prod, capa, anio, f, mx, my)][j, i] for f in fechas
                            if (prod, capa, anio, f, mx, my) in rejillas]
                    vals = [v for v in vals if np.isfinite(v)]
                    if vals:
                        medias.append(float(np.mean(vals)))
                        pesos.append(w)
                        obs.append(len(vals))
                        equiv_ok += w / a_celda
                filas.append({
                    "poligono": pid, "tipo": tipo, "producto": prod, "algoritmo": "MOD11", "satelite": sat,
                    "paso": paso, "anio": anio,
                    "lst_k": round(float(np.average(medias, weights=pesos)), 4) if medias else "",
                    "pix_validos": round(equiv_ok, 3), "pix_total": round(equiv_total, 3),
                    "obs_media": round(float(np.average(obs, weights=pesos)), 3) if medias else 0,
                    "celdas_con_dato": len(medias), "celdas_tocadas": len(pix[pid]),
                    "n_imagenes": len([f for f in fechas if any((prod, capa, anio, f, mx, my) in rejillas for mx, my in mosaicos)]),
                })
    with open(a.salida / "suncity_lst.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(filas[0]))
        w.writeheader()
        w.writerows(filas)
    with open(a.salida / "suncity_extra.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["poligono", "tipo", "poblacion_2020", "ndvi_temporada", "area_km2"])
        for pid, tipo, g in poligonos:
            w.writerow([pid, tipo, "", "", round(area_geodesica_km2(shape(g)), 3)])
    (a.salida / "origen.json").write_text(json.dumps({
        "fuente": "NASA GIBS, capas MODIS L3 Land Surface Temperature 8-Day (MOD11A2 y MYD11A2 v6.1)",
        "paleta": PALETA, "nivel_mosaico": NIVEL, "temporada_meses": [P.MES_INICIO, P.MES_FIN],
        "anios": [P.ANIO_INICIO, P.ANIO_FIN],
        "ponderacion": "área geodésica de la intersección celda ∩ polígono (D23); pix_* en celdas equivalentes",
        "geojson": str(a.geojson.relative_to(VIA_B.parent)).replace("\\", "/"),
        "mosaicos_leidos": len(rejillas), "mosaicos_pedidos": len(trabajos),
        "coincidencia_paleta": round(coincidencia[0] / coincidencia[1], 6),
        "generado": date.today().isoformat(),
        "limites": ["sin MOD21", "sin filtro de bits QC (D03 solo por cobertura y observaciones)",
                    "resolución de 0.6 K por la paleta", "sin población, NDVI ni Yale"],
    }, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"Listo: {len(filas)} filas en {a.salida / 'suncity_lst.csv'}")


if __name__ == "__main__":
    main()
