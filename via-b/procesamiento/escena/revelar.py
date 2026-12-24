"""Revela la escena de la Vía B: Hermosillo y su desierto desde arriba, de noche (D29).

    python via-b/procesamiento/escena/revelar.py            # usa la caché si ya bajó las teselas
    python via-b/procesamiento/escena/revelar.py --previa   # solo una vista chica, para probar el revelado

Es la fotografía de fondo del mapa, no un dato: ninguna cifra de la página sale de aquí. La toma es real
(Sentinel-2 L2A, color natural a 10 m, de Microsoft Planetary Computer, sin cuenta) y el revelado solo cambia su
tono, para que se lea como un desierto bajo la luna y deje el color cálido para la temperatura medida.

Escribe en via-b/datos/escena/:
  lejos-*.webp    unos 150 × 145 km alrededor de la ciudad; los bordes se apagan hacia la noche
  cerca-*.webp    la ciudad y sus orillas con más detalle; el borde se funde con la imagen lejana
  trazos.json     autopistas, troncales, primarias y el Río Sonora con sus nombres, y los nombres de colonias
  escena.json     esquinas de cada imagen (lon, lat), tomas usadas, licencias, fechas y huellas SHA-256
"""
import argparse
import hashlib
import json
import math
import sys
from datetime import date
from pathlib import Path

import numpy as np
from PIL import Image

AQUI = Path(__file__).resolve().parent
VIA_B = AQUI.parent.parent
sys.path.insert(0, str(VIA_B.parent / "compartido"))
from revelado import FUENTE_S2, LICENCIA_S2, NOCHE, armar, esquinas, guardar, luminancia, orilla, px, registrar_mosaico, revelar, tomas_de  # noqa: E402

CACHE = AQUI.parent / "cache" / "escena"
SALIDA = VIA_B / "datos" / "escena"

FECHAS = ("2026-12-14", "2026-12-19")   # tomas de invierno: sol bajo, sin nubes, el relieve y los arroyos se marcan
NUBES_MAX = 1.5                         # % por toma
# caja [oeste, sur, este, norte], nivel de las teselas y ancho de cada versión en píxeles
ESCENAS = {
    "lejos": {"caja": (-111.80, 28.50, -110.25, 29.80), "nivel": 12, "anchos": (2880, 1440)},
    "cerca": {"caja": (-111.20, 28.92, -110.77, 29.25), "nivel": 14, "anchos": (2880, 1440)},
}


def trazos():
    """Vialidades y río como [clase, nombre, coordenadas] y colonias como [nombre, lon, lat], con 5 decimales (1 m).

    Salen de las fuentes de OpenStreetMap que ya guarda el proyecto (sectorizacion/adquirir.py): el mapa no pide
    calles ni nombres a ningún servidor."""
    fuentes = VIA_B / "datos" / "fuentes" / "hermosillo"
    clase = {"motorway": 0, "trunk": 1, "primary": 2}
    lineas = []
    for f in json.loads((fuentes / "osm_barreras.geojson").read_text(encoding="utf-8"))["features"]:
        p = f["properties"]
        k = 3 if p["clase"] == "rio" else clase[p["highway"]]
        lineas.append([k, p.get("name") or "", [[round(x, 5), round(y, 5)] for x, y in f["geometry"]["coordinates"]]])
    lugares = sorted({(f["properties"]["name"].strip(), round(f["geometry"]["coordinates"][0], 5), round(f["geometry"]["coordinates"][1], 5))
                      for f in json.loads((fuentes / "osm_lugares.geojson").read_text(encoding="utf-8"))["features"] if f["properties"].get("name")})
    crudo = json.dumps({"atribucion": "© colaboradores de OpenStreetMap, ODbL 1.0", "clases": ["autopista", "troncal", "primaria", "rio"],
                        "lineas": lineas, "lugares": [list(x) for x in lugares]}, ensure_ascii=False, separators=(",", ":"))
    (SALIDA / "trazos.json").write_text(crudo, encoding="utf-8")
    print(f"  trazos.json: {len(crudo.encode()) / 1024:.0f} KB, {len(lineas)} líneas y {len(lugares)} colonias")
    return {"archivo": "trazos.json", "bytes": len(crudo.encode()), "sha256": hashlib.sha256(crudo.encode()).hexdigest(),
            "origen": ["via-b/datos/fuentes/hermosillo/osm_barreras.geojson", "via-b/datos/fuentes/hermosillo/osm_lugares.geojson"]}


def igualar(cerca, lejos):
    """Lleva la luz de la imagen cercana a la media y el contraste que tiene la lejana en la misma zona."""
    (o, s, e, n), (o2, s2, e2, n2) = ESCENAS["lejos"]["caja"], ESCENAS["cerca"]["caja"]
    h, w = lejos.shape
    (x0, y0), (x1, y1) = px(o, n, 8), px(e, s, 8)
    (a0, b0), (a1, b1) = px(o2, n2, 8), px(e2, s2, 8)
    col = [round((a - x0) / (x1 - x0) * w) for a in (a0, a1)]
    fil = [round((b - y0) / (y1 - y0) * h) for b in (b0, b1)]
    zona = lejos[fil[0]:fil[1], col[0]:col[1]]
    return (cerca - cerca.mean()) / cerca.std() * zona.std() * 1.12 + zona.mean()


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--previa", action="store_true", help="solo escribe la versión chica de cada imagen")
    a = ap.parse_args()
    SALIDA.mkdir(parents=True, exist_ok=True)
    zona = ESCENAS["lejos"]["caja"]
    plantilla, tomas = registrar_mosaico(zona, FECHAS, NUBES_MAX), tomas_de(zona, FECHAS, NUBES_MAX)
    print(f"{len(tomas)} tomas de Sentinel-2 entre {FECHAS[0]} y {FECHAS[1]}")

    registro, luces, km = {}, {}, {}
    for nombre, e in ESCENAS.items():
        o, s, este, n = e["caja"]
        rgb = armar(e["caja"], e["nivel"], plantilla, CACHE / FECHAS[1])
        ancho = e["anchos"][0]
        alto = round(ancho * rgb.shape[0] / rgb.shape[1])
        rgb = np.asarray(Image.fromarray(rgb).resize((ancho, alto), Image.LANCZOS))
        km[nombre] = (este - o) * 111.32 * math.cos(math.radians((s + n) / 2)) / ancho
        luces[nombre] = luminancia(rgb, 3.2, km[nombre])
    # La cercana se iguala a la lejana y comparten niveles, para que no se note el empalme
    luces["cerca"] = igualar(luces["cerca"], luces["lejos"])
    bajo, alto_ = np.percentile(luces["lejos"], [1.5, 99.4])
    for nombre, e in ESCENAS.items():
        color = revelar(luces[nombre], bajo, alto_)
        h, w = color.shape[:2]
        if nombre == "lejos":
            m = orilla(h, w, .30)[..., None]
            img = Image.fromarray((color * m + np.array(NOCHE) * (1 - m)).astype(np.uint8))
        else:
            m = orilla(h, w, .12)
            img = Image.fromarray(np.dstack([color, m * 255]).astype(np.uint8), "RGBA")
        versiones = []
        for k, ancho in enumerate(e["anchos"]):
            if a.previa and k == 0:
                continue
            v = img if ancho == w else img.resize((ancho, round(h * ancho / w)), Image.LANCZOS)
            versiones.append(guardar(v, SALIDA / f"{nombre}-{ancho}.webp", 60 if nombre == "lejos" else 56))
        registro[nombre] = {"esquinas": esquinas(e["caja"]), "metros_por_pixel": round(km[nombre] * 1000, 1), "versiones": versiones}

    (SALIDA / "escena.json").write_text(json.dumps({
        "que_es": "Fotografía de fondo del mapa de la Vía B. No es un dato: ninguna cifra de la página sale de aquí",
        "noche": "#%02x%02x%02x" % NOCHE,
        "imagenes": registro, "trazos": trazos(),
        "fuente": FUENTE_S2,
        "tomas": tomas, "fechas_de_toma": list(FECHAS), "nubes_max_por_toma": NUBES_MAX,
        "atribucion": f"Contiene datos modificados de Copernicus Sentinel ({FECHAS[1][:4]})",
        "licencia": LICENCIA_S2,
        "revelado": "luminancia con contraste local de 3.2 km y una escala de pizarra; sin cambios de geometría",
        "generado": date.today().isoformat(),
    }, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"Listo en {SALIDA}")


if __name__ == "__main__":
    main()
