"""Revelado común de las escenas de SunCity: fotografía real, tono de desierto bajo la luna (D29).

Lo usan via-b/procesamiento/escena/revelar.py (Hermosillo) y via-a/procesamiento/revelar.py (el planeta, el norte
de México y sus ciudades), para que las dos vías y la portada compartan el mismo suelo. Es fondo, no un dato:
ninguna cifra de las páginas sale de estas imágenes, y el revelado solo cambia el tono, nunca la geometría.
"""
import hashlib
import io
import json
import math
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from PIL import Image, ImageFilter

API = "https://planetarycomputer.microsoft.com/api/data/v1"
STAC = "https://planetarycomputer.microsoft.com/api/stac/v1/search"
AGENTE = {"User-Agent": "SunCity-procesamiento/1.0", "Content-Type": "application/json"}
# De la sombra a la luz. Pizarra fría, sin naranjas: lo cálido queda para la temperatura
TONOS = [(0.00, (7, 12, 17)), (0.22, (13, 21, 27)), (0.50, (27, 39, 47)), (0.78, (58, 75, 84)), (1.00, (112, 129, 136))]
NOCHE = TONOS[0][1]                     # color del fondo del mapa
FUENTE_S2 = "Sentinel-2 L2A, color natural (TCI, 10 m), Copernicus; servido por Microsoft Planetary Computer"
LICENCIA_S2 = "Uso libre, completo y abierto de los datos de Copernicus Sentinel (Reglamento Delegado UE 1159/2013), con atribución"


def pedir(url, datos=None, intentos=5):
    cuerpo = json.dumps(datos).encode() if datos is not None else None
    for i in range(intentos):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data=cuerpo, headers=AGENTE), timeout=60) as r:
                return r.read()
        except Exception:
            if i == intentos - 1:
                raise
            time.sleep(1.5 * (i + 1))


def registrar_mosaico(caja, fechas, nubes_max, orden=("datetime", "desc")):
    """Plantilla de teselas de Sentinel-2 L2A para la caja: tomas entre dos fechas con pocas nubes."""
    o, s, e, n = caja
    zona = {"type": "Polygon", "coordinates": [[[o, s], [e, s], [e, n], [o, n], [o, s]]]}
    filtro = {"op": "and", "args": [
        {"op": "=", "args": [{"property": "collection"}, "sentinel-2-l2a"]},
        {"op": "anyinteracts", "args": [{"property": "datetime"},
                                        {"interval": [f"{fechas[0]}T00:00:00Z", f"{fechas[1]}T23:59:59Z"]}]},
        {"op": "s_intersects", "args": [{"property": "geometry"}, zona]},
        {"op": "<=", "args": [{"property": "eo:cloud_cover"}, nubes_max]}]}
    r = json.loads(pedir(f"{API}/mosaic/register", {
        "collections": ["sentinel-2-l2a"], "filter-lang": "cql2-json", "filter": filtro,
        "sortby": [{"field": orden[0], "direction": orden[1]}]}))
    tilejson = next(l["href"] for l in r["links"] if l["rel"] == "tilejson")
    return json.loads(pedir(f"{tilejson}?collection=sentinel-2-l2a&assets=visual&asset_bidx=visual%7C1%2C2%2C3&nodata=0"))["tiles"][0]


def tomas_de(caja, fechas, nubes_max):
    """Identificadores de las tomas que pueden entrar en el mosaico de la caja."""
    o, s, e, n = caja
    r = json.loads(pedir(STAC, {
        "collections": ["sentinel-2-l2a"], "intersects": {"type": "Polygon", "coordinates": [[[o, s], [e, s], [e, n], [o, n], [o, s]]]},
        "datetime": f"{fechas[0]}/{fechas[1]}T23:59:59Z", "query": {"eo:cloud_cover": {"lte": nubes_max}}, "limit": 100}))
    return sorted(f["id"] for f in r["features"])


# ---- Web Mercator: píxeles globales de 256 por tesela ----
def px(lon, lat, z):
    n = 256 * 2 ** z
    r = math.radians(lat)
    return (lon + 180) / 360 * n, (1 - math.log(math.tan(r) + 1 / math.cos(r)) / math.pi) / 2 * n


def armar(caja, z, plantilla, cache):
    """RGB de la caja al nivel z, con las teselas guardadas en la carpeta `cache`. Lo que no tiene toma queda en 0."""
    x0, y0 = px(caja[0], caja[3], z)
    x1, y1 = px(caja[2], caja[1], z)
    x0, y0, x1, y1 = (round(v) for v in (x0, y0, x1, y1))
    lienzo = np.zeros((y1 - y0, x1 - x0, 3), np.uint8)
    teselas = [(tx, ty) for tx in range(x0 // 256, (x1 - 1) // 256 + 1) for ty in range(y0 // 256, (y1 - 1) // 256 + 1)]
    cache.mkdir(parents=True, exist_ok=True)

    def una(t):
        tx, ty = t
        ruta = cache / f"{z}_{tx}_{ty}.png"
        if not ruta.exists():
            datos = pedir(plantilla.replace("{z}", str(z)).replace("{x}", str(tx)).replace("{y}", str(ty)))
            tmp = ruta.with_suffix(".tmp")
            tmp.write_bytes(datos)
            tmp.replace(ruta)
        return t, np.asarray(Image.open(io.BytesIO(ruta.read_bytes())).convert("RGB"))

    with ThreadPoolExecutor(16) as ex:
        for (tx, ty), a in ex.map(una, teselas):
            ax, ay = tx * 256, ty * 256
            ix0, ix1, iy0, iy1 = max(ax, x0), min(ax + 256, x1), max(ay, y0), min(ay + 256, y1)
            lienzo[iy0 - y0:iy1 - y0, ix0 - x0:ix1 - x0] = a[iy0 - ay:iy1 - ay, ix0 - ax:ix1 - ax]
    print(f"  nivel {z}: {len(teselas)} teselas, {lienzo.shape[1]} × {lienzo.shape[0]} px, sin toma {float((lienzo.sum(-1) == 0).mean()):.2%}")
    return lienzo


def difuminar(a, radio):
    im = Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8))
    return np.asarray(im.filter(ImageFilter.GaussianBlur(radio))).astype(np.float32) / 255


def luminancia(rgb, radio_km, km_por_px):
    """Luz de 0 a 1 con contraste local: los arroyos y las manzanas se leen sin que la ciudad se queme."""
    lin = (rgb.astype(np.float32) / 255) ** 2.2
    luz = lin @ np.array([.35, .45, .20], np.float32)
    validos = luz[luz > 0]
    base = np.clip(luz / np.percentile(validos, 99.2), 0, 1) ** .55
    local = np.clip(.5 + (base - difuminar(base, radio_km / km_por_px)) * 1.5, 0, 1)
    t = .42 * base + .58 * local
    return t


def revelar(t, bajo, alto):
    t = np.clip((t - bajo) / (alto - bajo), 0, 1) ** 1.12
    xs = [p[0] for p in TONOS]
    return np.stack([np.interp(t, xs, [p[1][k] for p in TONOS]) for k in range(3)], -1)


def suave(x):
    x = np.clip(x, 0, 1)
    return x * x * (3 - 2 * x)


def orilla(alto, ancho, fraccion):
    """1 en el centro y 0 en el borde, con una caída suave: máscara para fundir la imagen."""
    y, x = np.mgrid[0:alto, 0:ancho].astype(np.float32)
    dx = np.minimum(x, ancho - 1 - x) / (ancho * fraccion)
    dy = np.minimum(y, alto - 1 - y) / (alto * fraccion)
    return suave(dx) * suave(dy)


def guardar(img, destino, calidad):
    img.save(destino, "WEBP", quality=calidad, method=6)
    crudo = destino.read_bytes()
    print(f"  {destino.name}: {img.size[0]} × {img.size[1]}, {len(crudo) / 1024:.0f} KB")
    return {"archivo": destino.name, "ancho": img.size[0], "alto": img.size[1], "bytes": len(crudo), "sha256": hashlib.sha256(crudo).hexdigest()}


def esquinas(caja):
    o, s, e, n = caja
    return [[o, n], [e, n], [e, s], [o, s]]
