"""Revela las escenas de la Vía A: el planeta y el norte de México de noche, y cada ciudad desde arriba (D30).

    python via-a/procesamiento/revelar.py                 # todo, con la caché de teselas si ya existe
    python via-a/procesamiento/revelar.py planeta norte   # solo esas escenas
    python via-a/procesamiento/revelar.py monterrey       # solo esa ciudad

Es fondo, no un dato. Mismo tono que la Vía B (compartido/revelado.py), para que todo SunCity comparta el suelo:
  planeta, norte   relieve de Blue Marble y luces nocturnas de Black Marble (VIIRS, 2016), de NASA GIBS
  ciudades         Sentinel-2 L2A de otoño e invierno, de Microsoft Planetary Computer

Escribe en via-a/datos/escena/: planeta-*.webp, norte-*.webp, <ciudad>.webp y escena.json (esquinas, fuentes,
licencias y huellas SHA-256).
"""
import json
import math
import sys
from datetime import date
from pathlib import Path

import numpy as np
from PIL import Image

VIA_A = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(VIA_A.parent / "compartido"))
from revelado import FUENTE_S2, LICENCIA_S2, NOCHE, armar, difuminar, esquinas, guardar, luminancia, orilla, registrar_mosaico, revelar, suave, tomas_de  # noqa: E402

CACHE = VIA_A / "procesamiento" / "cache" / "escena"
SALIDA = VIA_A / "datos" / "escena"
GIBS = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best"
RELIEVE = f"{GIBS}/BlueMarble_ShadedRelief_Bathymetry/default/GoogleMapsCompatible_Level8/{{z}}/{{y}}/{{x}}.jpeg"
LUCES = f"{GIBS}/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/{{z}}/{{y}}/{{x}}.png"
LUNA = np.array([242, 246, 248], np.float32)     # --luna de tokens.css: la luz de las ciudades no lleva color
NORTE = (-128.0, 13.0, -84.0, 42.0)
FECHAS, NUBES_MAX = ("2026-10-10", "2026-12-20"), 4
MEDIO_LADO_KM = 64                               # media anchura de la imagen de cada ciudad
ANCHO_CIUDAD, NIVEL_CIUDAD = 1664, 11


def noche_nasa(caja, nivel, ancho, radio_km):
    """Relieve frío con las luces reales de las ciudades encima."""
    rel, lus = (armar(caja, nivel, u, CACHE / n) for u, n in ((RELIEVE, "relieve"), (LUCES, "luces")))
    alto = round(ancho * rel.shape[0] / rel.shape[1])
    rel, lus = (np.asarray(Image.fromarray(a).resize((ancho, alto), Image.LANCZOS)).astype(np.float32) for a in (rel, lus))
    km = (caja[2] - caja[0]) * 111.32 * math.cos(math.radians((caja[1] + caja[3]) / 2)) / ancho
    # Hielo y nieve se bajan a un tono medio: con su blanco real apagarían el resto de la tierra
    hielo = np.clip((rel.min(-1) - 150) / 60, 0, 1)[..., None]
    rel = rel * (1 - hielo) + np.array([118, 122, 124], np.float32) * (rel.mean(-1, keepdims=True) / 235) * hielo
    # El mar es lo azul de Blue Marble: queda en sombra, con un resto de batimetría
    mar = np.clip((rel[..., 2] - rel[..., 0] * 1.05) / 34, 0, 1)
    mar = difuminar(mar, .8)
    tierra = luminancia(rel, radio_km, km)
    bajo, alto_ = np.percentile(tierra[mar < .2], [2, 99.3]) if (mar < .2).any() else (0, 1)
    t = np.clip((tierra - bajo) / (alto_ - bajo), 0, 1)
    base = revelar(t * .84 + .13, 0, 1)
    fondo = revelar(np.clip(rel[..., 2] / 255, 0, 1) * .34, 0, 1)
    color = base * (1 - mar[..., None]) + fondo * mar[..., None]
    # Luces: lo que sobresale del suelo oscuro de Black Marble, con un resplandor corto
    l = lus @ np.array([.4, .4, .2], np.float32) / 255
    l = np.clip((l - .24) / .72, 0, 1)
    brillo = np.clip(l ** 1.5 * .62 + difuminar(l, max(1, ancho / 1800)) * .22 + difuminar(l, max(3, ancho / 380)) * .16, 0, .92)
    return color + (LUNA - color) * brillo[..., None]


def escena_nasa(nombre, caja, nivel, anchos, radio_km, borde, calidad):
    print(nombre)
    color = noche_nasa(caja, nivel, anchos[0], radio_km)
    h, w = color.shape[:2]
    if borde:
        img = Image.fromarray(np.dstack([color, orilla(h, w, borde) * 255]).astype(np.uint8), "RGBA")
    else:
        img = Image.fromarray(color.astype(np.uint8))
    versiones = [guardar(img if a == w else img.resize((a, round(h * a / w)), Image.LANCZOS), SALIDA / f"{nombre}-{a}.webp", calidad) for a in anchos]
    return {"esquinas": esquinas(caja), "versiones": versiones}


def halo(alto, ancho):
    """1 en el centro y 0 antes del borde, sin esquinas: la ciudad queda como lo único alumbrado de la noche."""
    y, x = np.mgrid[-1:1:alto * 1j, -1:1:ancho * 1j].astype(np.float32)
    return suave((1 - (np.abs(x) ** 2.5 + np.abs(y) ** 2.5) ** (1 / 2.5)) / .42)


def ciudad(c, silueta, plantilla):
    print(c["nombre"])
    xs = [p[0] for poli in silueta["coordinates"] for p in poli[0]]
    ys = [p[1] for poli in silueta["coordinates"] for p in poli[0]]
    lon, lat = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
    dlat, dlon = MEDIO_LADO_KM / 111.2 * .92, MEDIO_LADO_KM / (111.32 * math.cos(math.radians(lat)))
    caja = tuple(round(v, 4) for v in (lon - dlon, lat - dlat, lon + dlon, lat + dlat))
    rgb = armar(caja, NIVEL_CIUDAD, plantilla, CACHE / "s2" / c["id"])
    alto = round(ANCHO_CIUDAD * rgb.shape[0] / rgb.shape[1])
    rgb = np.asarray(Image.fromarray(rgb).resize((ANCHO_CIUDAD, alto), Image.LANCZOS))
    # El mar sale casi negro en Sentinel-2: sin él, los niveles de la tierra quedan parejos entre ciudades
    t = luminancia(rgb, 3.2, 2 * MEDIO_LADO_KM / ANCHO_CIUDAD)
    agua = np.clip((rgb[..., 2].astype(np.float32) - rgb[..., 0] * 1.02) / 26, 0, 1) * (rgb.max(-1) < 120)
    tierra = t[(agua < .1) & (rgb.sum(-1) > 0)]
    bajo, alto_ = np.percentile(tierra, [1.5, 99.4])
    color = revelar(t, bajo, alto_)
    color = color * (1 - .72 * difuminar(agua, 2)[..., None]) + np.array(NOCHE) * .72 * difuminar(agua, 2)[..., None]
    h, w = color.shape[:2]
    mascara = halo(h, w) * (difuminar((rgb.sum(-1) > 0).astype(np.float32), 6) if (rgb.sum(-1) == 0).any() else 1)
    img = Image.fromarray(np.dstack([color, mascara * 255]).astype(np.uint8), "RGBA")
    return {"esquinas": esquinas(caja), "version": guardar(img, SALIDA / f"{c['id']}.webp", 45), "sin_toma": round(float((rgb.sum(-1) == 0).mean()), 4)}


def main():
    SALIDA.mkdir(parents=True, exist_ok=True)
    pedidas = set(sys.argv[1:])
    ciudades = json.loads((VIA_A / "datos" / "ciudades.json").read_text(encoding="utf-8"))["ciudades"]
    siluetas = {f["properties"]["id"]: f["geometry"] for f in json.loads((VIA_A / "datos" / "siluetas.geojson").read_text(encoding="utf-8"))["features"]}
    ruta = SALIDA / "escena.json"
    registro = json.loads(ruta.read_text(encoding="utf-8")) if ruta.exists() else {}
    registro["ciudades"] = {c["id"]: registro["ciudades"][c["id"]] for c in ciudades if c["id"] in registro.get("ciudades", {})}
    if not pedidas or "planeta" in pedidas:
        lim = 85.0511
        registro["planeta"] = escena_nasa("planeta", (-180, -lim, 179.9999, lim), 4, (2048, 1024), 260, 0, 58)
    if not pedidas or "norte" in pedidas:
        registro["norte"] = escena_nasa("norte", NORTE, 8, (3400, 1700), 46, .12, 56)
    lista = [c for c in ciudades if not pedidas or c["id"] in pedidas]
    if lista:
        lons, lats = [c["lon"] for c in ciudades], [c["lat"] for c in ciudades]
        zona = (min(lons) - 1, min(lats) - 1, max(lons) + 1, max(lats) + 1)
        plantilla = registrar_mosaico(zona, FECHAS, NUBES_MAX, ("eo:cloud_cover", "asc"))
        for c in lista:
            registro["ciudades"][c["id"]] = ciudad(c, siluetas[c["id"]], plantilla)
            caja = registro["ciudades"][c["id"]]["esquinas"]
            registro["ciudades"][c["id"]]["tomas_posibles"] = len(tomas_de((caja[0][0], caja[2][1], caja[1][0], caja[0][1]), FECHAS, NUBES_MAX))
    registro.update({
        "que_es": "Fotografías de fondo de la Vía A. No son un dato: ninguna cifra de la página sale de aquí",
        "noche": "#%02x%02x%02x" % NOCHE,
        "fuentes": {"planeta y norte": "NASA GIBS: BlueMarble_ShadedRelief_Bathymetry y VIIRS_Black_Marble (2016)", "ciudades": FUENTE_S2},
        "atribucion": f"NASA Earth Observatory (Blue Marble y Black Marble) y datos modificados de Copernicus Sentinel ({FECHAS[1][:4]})",
        "licencias": {"NASA": "Imágenes de NASA de uso libre con reconocimiento (https://www.earthdata.nasa.gov/engage/open-data-services-software-policies)", "Copernicus": LICENCIA_S2},
        "sentinel_2": {"fechas": list(FECHAS), "nubes_max_por_toma": NUBES_MAX},
        "generado": date.today().isoformat(),
    })
    ruta.write_text(json.dumps(registro, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"Listo en {SALIDA}")


if __name__ == "__main__":
    main()
