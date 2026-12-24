"""Productos MODIS v061 originales para la Vía B (D25, D26): temporada por píxel con filtro QC y pesos por polígono.

Todo ocurre en la rejilla nativa sinusoidal del tile de la ciudad (h08v06 para Hermosillo), dentro de la ventana
fija de la configuración de la ciudad (`modis.ventana_1km`), así que el export y la selección de referencias leen
exactamente los mismos píxeles y comparten la caché.

Filtro QC (D03, igual que `exportar_ee.js`):
  MOD11: bits 0-1 = 0, o bits 0-1 = 1 con error de LST (bits 6-7) ≤ 1, es decir ≤ 2 K.
  MOD21: bits 0-1 ≤ 1.
Una observación "con valor" es un compuesto con LST > 0; "descartada" es una con valor que no pasa el filtro.
"""
import json
import math
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from functools import lru_cache
from pathlib import Path

import numpy as np
from pyproj import Transformer
from shapely import ops
from shapely.geometry import box

import planetario as PL

AQUI = Path(__file__).resolve().parent
CIUDAD = json.loads((AQUI / "sectorizacion" / "ciudades" / "hermosillo.json").read_text(encoding="utf-8"))
M = CIUDAD["modis"]
F0, F1, C0, C1 = M["ventana_1km"]
PUNTO = (CIUDAD["centro"]["lon"], CIUDAD["centro"]["lat"])
TILE = f"h{M['tile_h']:02d}v{M['tile_v']:02d}"

# producto del export → (colección, prefijo del ítem, banda LST, banda QC, algoritmo, satélite, paso, primer año, último año)
# Cada producto se lee solo en los años que usa algún cálculo de procesar.py (parametros.py): MOD11 Terra de noche
# 2001-2025 (primario, con_deriva, ref_b, sin_2001_2002), MOD21 Terra de noche 2001-2019 (mod21 y nivel) y los
# demás 2003-2019 (variante aqua y ciclo diario). En los otros años el export escribe la fila sin dato.
PRODUCTOS = {
    "MOD11_Terra_noche": ("modis-11A2-061", "MOD11A2.", "LST_Night_1km", "QC_Night", "MOD11", "Terra", "2230", 2001, 2025),
    "MOD11_Terra_dia":   ("modis-11A2-061", "MOD11A2.", "LST_Day_1km",   "QC_Day",   "MOD11", "Terra", "1030", 2003, 2019),
    "MOD11_Aqua_noche":  ("modis-11A2-061", "MYD11A2.", "LST_Night_1km", "QC_Night", "MOD11", "Aqua",  "0130", 2003, 2019),
    "MOD11_Aqua_dia":    ("modis-11A2-061", "MYD11A2.", "LST_Day_1km",   "QC_Day",   "MOD11", "Aqua",  "1330", 2003, 2019),
    "MOD21_Terra_noche": ("modis-21A2-061", "MOD21A2.", "LST_Night_1KM", "QC_Night", "MOD21", "Terra", "2230", 2001, 2019),
    "MOD21_Terra_dia":   ("modis-21A2-061", "MOD21A2.", "LST_Day_1KM",   "QC_Day",   "MOD21", "Terra", "1030", 2003, 2019),
    "MOD21_Aqua_noche":  ("modis-21A2-061", "MYD21A2.", "LST_Night_1KM", "QC_Night", "MOD21", "Aqua",  "0130", 2003, 2019),
    "MOD21_Aqua_dia":    ("modis-21A2-061", "MYD21A2.", "LST_Day_1KM",   "QC_Day",   "MOD21", "Aqua",  "1330", 2003, 2019),
}
DIA_ULTIMO_COMPUESTO = 233  # D25: la temporada está completa si el catálogo trae el compuesto que empieza el día 233 o después


def _doy(fecha):
    d = date.fromisoformat(fecha)
    return d.timetuple().tm_yday


@lru_cache(None)
def items_anio(coleccion, anio):
    return tuple(PL.buscar(coleccion, *PUNTO, f"{anio}-06-01T00:00:00Z", f"{anio}-08-31T23:59:59Z"))


def compuestos(producto, anio, meses=(6, 8)):
    """Ítems del producto cuyo compuesto empieza dentro de la temporada (D14), ordenados por fecha."""
    col, prefijo = PRODUCTOS[producto][:2]
    out = []
    for it in items_anio(col, anio):
        inicio = (it["properties"].get("start_datetime") or it["properties"]["datetime"])[:10]
        if it["id"].startswith(prefijo) and f".{TILE}." in it["id"] and inicio.startswith(str(anio)) \
                and meses[0] <= int(inicio[5:7]) <= meses[1]:
            out.append((inicio, it))
    return sorted(out, key=lambda x: x[0])


def calidad_ok(qc, algoritmo):
    cal = qc & 0b11
    if algoritmo == "MOD11":
        return (cal == 0) | ((cal == 1) & (((qc >> 6) & 0b11) <= 1))
    return cal <= 1


def temporada(producto, anio, hilos=6):
    """Resumen por píxel de la temporada del año, o None si el producto no existe aún ese año.

    Devuelve dict con: media_k (NaN sin dato válido), n_validas, n_con_valor, n_descartadas (arreglos de la ventana),
    compuestos (cuántos), fechas, completa (D25) e ids de los ítems.
    """
    col, prefijo, b_lst, b_qc, alg, *_, desde, hasta = PRODUCTOS[producto]
    if not desde <= anio <= hasta:
        return None
    lista = compuestos(producto, anio)
    if not lista:
        return None

    def leer(par):
        _, it = par
        return (PL.ventana(it, b_lst, F0, F1, C0, C1).astype(np.float64),
                PL.ventana(it, b_qc, F0, F1, C0, C1).astype(np.int64))

    with ThreadPoolExecutor(hilos) as ex:
        pares = list(ex.map(leer, lista))
    lst = np.array([p[0] for p in pares]); qc = np.array([p[1] for p in pares])
    con_valor = lst > 0
    ok = con_valor & calidad_ok(qc, alg)
    k = np.where(ok, lst * 0.02, np.nan)
    with np.errstate(invalid="ignore"):
        media = np.nanmean(k, 0)
    return {"media_k": media, "n_validas": ok.sum(0), "n_con_valor": con_valor.sum(0),
            "n_descartadas": (con_valor & ~ok).sum(0), "compuestos": len(lista),
            "fechas": [f for f, _ in lista], "ids": [it["id"] for _, it in lista],
            "completa": any(_doy(f) >= DIA_ULTIMO_COMPUESTO for f, _ in lista)}


# ---- Geometría de la rejilla ----
@lru_cache(None)
def geotransformacion(pixeles=1200):
    """(x0, y0, tamaño) del tile en metros sinusoidales, leídos de la cabecera de un COG real (no de constantes)."""
    col = "modis-11A2-061" if pixeles == 1200 else "modis-13Q1-061"
    banda = "LST_Night_1km" if pixeles == 1200 else "250m_16_days_NDVI"
    it = next(it for it in items_anio(col, 2010) if f".{TILE}." in it["id"])
    import cog
    href = it["assets"][banda]["href"]
    cab = cog.Cabecera(href, leer=lambda u, a=None, b=None: cog.pedir(PL.firmar(href), a, b))
    assert cab.ancho == pixeles, (cab.ancho, pixeles)
    return cab.origen[0], cab.origen[1], cab.escala[0]


_a_sin = Transformer.from_crs(4326, PL.SINU, always_xy=True)
_de_sin = Transformer.from_crs(PL.SINU, 4326, always_xy=True)


def a_sinusoidal(geom):
    return ops.transform(_a_sin.transform, geom)


def de_sinusoidal(geom):
    return ops.transform(_de_sin.transform, geom)


def pesos(geom_geo, pixeles=1200):
    """[(fila, col, w_m2)] de la ventana: área exacta de píxel ∩ polígono en la proyección sinusoidal (de área igual)."""
    x0, y0, t = geotransformacion(pixeles)
    f = pixeles // 1200
    vf0, vf1, vc0, vc1 = F0 * f, F1 * f, C0 * f, C1 * f
    g = a_sinusoidal(geom_geo)
    bx0, by0, bx1, by1 = g.bounds
    out = []
    for fila in range(max(int((y0 - by1) // t), vf0), min(int((y0 - by0) // t), vf1 - 1) + 1):
        for col in range(max(int((bx0 - x0) // t), vc0), min(int((bx1 - x0) // t), vc1 - 1) + 1):
            celda = box(x0 + col * t, y0 - (fila + 1) * t, x0 + (col + 1) * t, y0 - fila * t)
            w = g.intersection(celda).area
            if w > 1e-6:
                out.append((fila - vf0, col - vc0, w))
    total = g.area
    cubierta = sum(w for *_, w in out)
    if total > 0 and abs(cubierta - total) / total > 1e-6:
        raise ValueError(f"el polígono sale de la ventana MODIS ({cubierta / total:.4%} dentro); amplía modis.ventana_1km")
    return out


def area_pixel_m2(pixeles=1200):
    return geotransformacion(pixeles)[2] ** 2


def centros_pixeles(pixeles=1200):
    """Longitud y latitud de los centros de los píxeles de la ventana: dos arreglos (filas, columnas)."""
    x0, y0, t = geotransformacion(pixeles)
    f = pixeles // 1200
    filas = np.arange(F0 * f, F1 * f); cols = np.arange(C0 * f, C1 * f)
    X, Y = np.meshgrid(x0 + (cols + .5) * t, y0 - (filas + .5) * t)
    lon, lat = _de_sin.transform(X, Y)
    return np.asarray(lon), np.asarray(lat)


def pixel_poligono(fila, col, pixeles=1200, puntos=8):
    """Polígono en grados del píxel (fila, col) de la ventana, con los bordes densificados (son curvos en grados)."""
    x0, y0, t = geotransformacion(pixeles)
    f = pixeles // 1200
    gf, gc = fila + F0 * f, col + C0 * f
    celda = box(x0 + gc * t, y0 - (gf + 1) * t, x0 + (gc + 1) * t, y0 - gf * t)
    return de_sinusoidal(celda.segmentize(t / puntos))


# ---- NDVI de temporada (MOD13Q1 v061, 250 m) ----
def ndvi_temporada(anio, hilos=6):
    """Media por píxel de 250 m del NDVI de los compuestos de 16 días que empiezan en junio-agosto, con
    `pixel_reliability` 0 (bueno) o 1 (marginal). NaN si no hay compuesto confiable."""
    lista = []
    for it in items_anio("modis-13Q1-061", anio):
        inicio = (it["properties"].get("start_datetime") or it["properties"]["datetime"])[:10]
        if it["id"].startswith("MOD13Q1.") and f".{TILE}." in it["id"] and inicio.startswith(str(anio)) and 6 <= int(inicio[5:7]) <= 8:
            lista.append(it)
    if not lista:
        return None
    w = (F0 * 4, F1 * 4, C0 * 4, C1 * 4)

    def leer(it):
        return (PL.ventana(it, "250m_16_days_NDVI", *w).astype(np.float64),
                PL.ventana(it, "250m_16_days_pixel_reliability", *w).astype(np.int64))

    with ThreadPoolExecutor(hilos) as ex:
        pares = list(ex.map(leer, lista))
    nd = np.array([p[0] for p in pares]); rel = np.array([p[1] for p in pares])
    ok = (rel >= 0) & (rel <= 1) & (nd > -3000)
    v = np.where(ok, nd * 1e-4, np.nan)
    with np.errstate(invalid="ignore"):
        return np.nanmean(v, 0)


def media_ponderada(arreglo, lista_pesos):
    vals = [(arreglo[f, c], w) for f, c, w in lista_pesos if math.isfinite(arreglo[f, c])]
    if not vals:
        return math.nan, 0.0
    v, w = map(np.array, zip(*vals))
    return float(np.average(v, weights=w)), float(w.sum() / sum(w for *_, w in lista_pesos))
