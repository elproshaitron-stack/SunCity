"""Acceso a los productos originales de Microsoft Planetary Computer (D25): catálogo STAC, firma y ventanas en caché.

Planetary Computer sirve los productos de NASA LP DAAC (MODIS v061) y Copernicus DEM como COG en Azure. La lectura no
pide cuenta: cada URL se firma con un token SAS público por cuenta de almacenamiento.

Caché: `via-b/procesamiento/cache/` (fuera de git). Cada ventana leída se guarda comprimida con el ID del ítem, la
banda y la ventana, así que repetir el cálculo no vuelve a bajar nada.
"""
import json
import threading
import time
import urllib.parse
import urllib.request
from pathlib import Path

import numpy as np

import cog

STAC = "https://planetarycomputer.microsoft.com/api/stac/v1"
SAS = "https://planetarycomputer.microsoft.com/api/sas/v1/token"
CACHE = Path(__file__).resolve().parent / "cache"
_tokens, _candado = {}, threading.Lock()


def _json(url, cuerpo=None):
    datos = json.dumps(cuerpo).encode() if cuerpo is not None else None
    cab = {"User-Agent": cog.AGENTE}
    if datos:
        cab["Content-Type"] = "application/json"
    for i in range(5):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data=datos, headers=cab), timeout=120) as r:
                return json.loads(r.read())
        except Exception:
            if i == 4:
                raise
            time.sleep(2 * (i + 1))


def buscar(coleccion, lon, lat, desde, hasta):
    """Todos los ítems de la colección que tocan el punto entre las fechas (ISO), siguiendo la paginación."""
    cuerpo = {"collections": [coleccion], "intersects": {"type": "Point", "coordinates": [lon, lat]},
              "datetime": f"{desde}/{hasta}", "limit": 250}
    items, url = [], f"{STAC}/search"
    while True:
        d = _json(url, cuerpo)
        items += d["features"]
        sig = next((l for l in d.get("links", []) if l.get("rel") == "next"), None)
        if not sig:
            return items
        url, cuerpo = sig["href"], sig.get("body", cuerpo)


def firmar(href):
    """URL con el token SAS de su cuenta y contenedor (vale unos 45 minutos; se renueva solo)."""
    p = urllib.parse.urlparse(href)
    cuenta = p.netloc.split(".")[0]
    contenedor = p.path.lstrip("/").split("/")[0]
    clave = (cuenta, contenedor)
    with _candado:
        tok = _tokens.get(clave)
        if tok is None or tok[1] < time.time() + 120:
            d = _json(f"{SAS}/{cuenta}/{contenedor}")
            _tokens[clave] = tok = (d["token"], time.time() + 40 * 60)
    return f"{href}?{tok[0]}"


def ventana(item, banda, f0, f1, c0, c1):
    """Ventana de la banda del ítem STAC, desde la caché o desde el COG."""
    ruta = CACHE / item["collection"] / f"{item['id']}__{banda}__{f0}_{f1}_{c0}_{c1}.npz"
    if ruta.exists():
        return np.load(ruta)["a"]
    href = item["assets"][banda]["href"]

    def leer(url, a=None, b=None):
        return cog.pedir(firmar(href), a, b)

    a = cog.leer_ventana(href, f0, f1, c0, c1, leer=leer)
    ruta.parent.mkdir(parents=True, exist_ok=True)
    tmp = ruta.with_suffix(".tmp.npz")
    np.savez_compressed(tmp, a=a)
    tmp.replace(ruta)
    return a


# ---- Rejilla sinusoidal de MODIS ----
R_MODIS = 6371007.181
LADO_TILE = 1111950.5197665  # metros por tile (10° en el ecuador)
SINU = f"+proj=sinu +lon_0=0 +x_0=0 +y_0=0 +R={R_MODIS} +units=m +no_defs"


def rejilla(h, v, pixeles):
    """(x_izquierda, y_arriba, tamaño de píxel) del tile hHHvVV con `pixeles` de lado (1200 a 1 km, 4800 a 250 m)."""
    x0 = -20015109.354 + h * LADO_TILE
    y0 = 10007554.677 - v * LADO_TILE
    return x0, y0, LADO_TILE / pixeles


def buscar_caja(coleccion, caja):
    """Ítems sin fecha (por ejemplo, modelos de elevación) que tocan la caja [lon0, lat0, lon1, lat1]."""
    cuerpo = {"collections": [coleccion], "bbox": list(caja), "limit": 250}
    return _json(f"{STAC}/search", cuerpo)["features"]
