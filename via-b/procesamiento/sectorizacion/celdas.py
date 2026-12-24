"""Paso 6 del pipeline: intersección entre las celdas del raster de LST y los polígonos de los sectores.

La rejilla es la que publica NASA GIBS para MODIS LST (D18): WMTS en Web Mercator (EPSG:3857),
`GoogleMapsCompatible_Level7`, mosaicos de 256 × 256 píxeles. A la latitud de Hermosillo cada
celda mide unos 1.07 × 1.07 km. La rejilla no se modifica: cada celda se recorta con el sector y
pesa por el área geodésica de esa intersección (decisión D23):

    w_i = Área(Celda_i ∩ Sector)              (km², elipsoide WGS84)
    T_sector = Σ(w_i × T_i) / Σ(w_i)          (solo celdas con dato)
    cobertura = Σ(w_i con dato) / Σ(w_i)

Una celda de Web Mercator es un rectángulo en longitud y latitud (sus bordes son un meridiano y un
paralelo), así que se recorta en grados sin aproximación de la celda; el área se mide en el elipsoide.
"""
import math
from functools import lru_cache

import shapely
from shapely.geometry import box

try:
    from comun import area_geodesica_km2
except ImportError:  # importado como paquete desde exportar_gibs.py
    from .comun import area_geodesica_km2

NIVEL = 7
PIX = 256 * 2 ** NIVEL  # píxeles por vuelta completa en el nivel 7


def lon_de(gx):
    return gx / PIX * 360 - 180


def lat_de(gy):
    return math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * gy / PIX))))


def gx_de(lon):
    return (lon + 180) / 360 * PIX


def gy_de(lat):
    r = math.radians(lat)
    return (1 - math.log(math.tan(r) + 1 / math.cos(r)) / math.pi) / 2 * PIX


def celda(gx, gy):
    """Polígono en grados de la celda global (gx, gy) del nivel 7."""
    return box(lon_de(gx), lat_de(gy + 1), lon_de(gx + 1), lat_de(gy))


@lru_cache(maxsize=None)
def area_celda_gy(gy):
    return area_geodesica_km2(celda(0, gy))


def area_celda_km2(lat):
    return area_celda_gy(int(gy_de(lat)))


def celdas_ponderadas(geom):
    """Celdas que toca la geometría (en grados) con su peso.

    Devuelve una lista de (mosaico_x, mosaico_y, i, j, w_km2, area_celda_km2), donde i es la columna y
    j la fila dentro del mosaico de 256 × 256. Las celdas que solo comparten borde (w = 0) no entran.
    """
    shapely.prepare(geom)
    x0, y0, x1, y1 = geom.bounds
    salida = []
    for gx in range(math.floor(gx_de(x0)), math.floor(gx_de(x1)) + 1):
        for gy in range(math.floor(gy_de(y1)), math.floor(gy_de(y0)) + 1):
            c = celda(gx, gy)
            if not geom.intersects(c):
                continue
            w = area_geodesica_km2(geom.intersection(c))
            if w > 1e-9:
                salida.append((gx // 256, gy // 256, gx % 256, gy % 256, w, area_celda_gy(gy)))
    return salida
