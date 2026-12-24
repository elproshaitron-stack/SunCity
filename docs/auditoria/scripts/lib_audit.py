"""Biblioteca de la auditoría: decodifica la caché de GIBS y calcula series y tendencias por polígono."""
import itertools
import math
import os
import sys
import xml.etree.ElementTree as ET
from functools import lru_cache
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import stats

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "via-b/procesamiento/sectorizacion"))
from celdas import celdas_ponderadas  # noqa: E402  (la función auditada, para reproducir el pipeline)

# Carpeta de trabajo (caché y salidas), fuera del repo: variable AUDITORIA_DIR
S = Path(os.environ.get("AUDITORIA_DIR", Path(__file__).resolve().parents[1] / "trabajo"))
S.mkdir(parents=True, exist_ok=True)
CACHE = S / "gibs"


def paleta_archivo(nombre):
    """Paleta oficial de GIBS (colormaps v1.3); se baja una vez a la carpeta de trabajo."""
    import urllib.request
    ruta = S / f"{nombre}.xml"
    if not ruta.exists():
        req = urllib.request.Request(f"https://gibs.earthdata.nasa.gov/colormaps/v1.3/{nombre}.xml",
                                     headers={"User-Agent": "SunCity-procesamiento/1.0"})
        ruta.write_bytes(urllib.request.urlopen(req, timeout=60).read())
    return ruta


@lru_cache(None)
def paleta_lst():
    import urllib.request
    ruta = S / "MODIS_Land_Surface_Temp.xml"
    if not ruta.exists():
        req = urllib.request.Request("https://gibs.earthdata.nasa.gov/colormaps/v1.3/MODIS_Land_Surface_Temp.xml",
                                     headers={"User-Agent": "SunCity-procesamiento/1.0"})
        ruta.write_bytes(urllib.request.urlopen(req, timeout=60).read())
    mapa = {}
    for cm in ET.fromstring(ruta.read_bytes()).iter("ColorMap"):
        if cm.get("title") != "Land Surface Temperature":
            continue
        for e in cm.iter("ColorMapEntry"):
            v = [float(x) for x in e.get("value").strip("[]()").split(",")]
            r, g, b = (int(c) for c in e.get("rgb").split(","))
            mapa[(r << 16) | (g << 8) | b] = (v[0] + v[1]) / 2
    return mapa


def decodificar(png, mapa):
    img = np.asarray(Image.open(png).convert("RGBA")).astype(np.int64)
    k = np.full(img.shape[:2], np.nan)
    op = img[..., 3] > 0
    cl = (img[..., 0] << 16) | (img[..., 1] << 8) | img[..., 2]
    u, inv = np.unique(cl[op], return_inverse=True)
    k[op] = np.array([mapa.get(int(x), np.nan) for x in u])[inv]
    return k


@lru_cache(None)
def cubo(capa, anio0=2001, anio1=2025, z=7, my=53, mx=24):
    """dict anio -> array (n_compuestos, 256, 256) en K (NaN sin dato) de la capa de LST."""
    mapa = paleta_lst()
    out = {}
    for anio in range(anio0, anio1 + 1):
        arch = sorted((CACHE / capa).glob(f"{anio}-*_{z}_{my}_{mx}.png"))
        out[anio] = np.array([decodificar(a, mapa) for a in arch]) if arch else np.full((0, 256, 256), np.nan)
    return out


def media_temporada(capa, obs_min=1, **kw):
    """anio -> (media por celda en K, número de compuestos válidos por celda)."""
    res = {}
    for anio, c in cubo(capa, **kw).items():
        n = np.isfinite(c).sum(0) if len(c) else np.zeros((256, 256), int)
        with np.errstate(invalid="ignore", divide="ignore"):
            m = np.nanmean(c, 0) if len(c) else np.full((256, 256), np.nan)
        m = np.where(n >= obs_min, m, np.nan)
        res[anio] = (m, n)
    return res


def serie_poligono(geom, medias, anios, obs_min_px=1, cob_min=0.5, obs_media_min=3, mx=24, my=53):
    """Media ponderada por área (D23) del polígono por año, en °C, con el criterio de D03 del pipeline."""
    cel = [(i, j, w, a) for (tx, ty, i, j, w, a) in celdas_ponderadas(geom) if (tx, ty) == (mx, my)]
    out = []
    for anio in anios:
        m, n = medias[anio]
        tot = sum(w / a for i, j, w, a in cel)
        vals = [(m[j, i], w, n[j, i], w / a) for i, j, w, a in cel if np.isfinite(m[j, i]) and n[j, i] >= obs_min_px]
        if not vals:
            out.append(np.nan); continue
        v, w, nn, eq = map(np.array, zip(*vals))
        cob = eq.sum() / tot
        obs = np.average(nn, weights=w)
        out.append(np.average(v, weights=w) - 273.15 if cob >= cob_min and obs >= obs_media_min else np.nan)
    return np.array(out)


def sen_mk(y, x=None):
    y = np.asarray(y, float)
    x = np.arange(len(y), dtype=float) if x is None else np.asarray(x, float)
    ok = ~np.isnan(y); x, y = x[ok], y[ok]
    n = len(y)
    if n < 3:
        return dict(pend=np.nan, lo=np.nan, hi=np.nan, p=np.nan, n=n)
    r = stats.theilslopes(y, x, alpha=0.95)
    t = stats.kendalltau(x, y)
    return dict(pend=r[0] * 10, lo=r[2] * 10, hi=r[3] * 10, p=float(t.pvalue), n=n)


def tfpw_p(y):
    """Mann-Kendall con preblanqueo libre de tendencia (Yue et al. 2002)."""
    y = np.asarray(y, float); y = y[~np.isnan(y)]; n = len(y); x = np.arange(n, dtype=float)
    b = stats.theilslopes(y, x)[0]
    d = y - b * x
    dc = d - d.mean()
    r1 = np.sum(dc[1:] * dc[:-1]) / np.sum(dc * dc)
    r1 = max(r1, 0)
    w = (d[1:] - r1 * d[:-1]) / (1 - r1) if r1 < 1 else d[1:]
    yb = w + b * x[1:]
    return float(stats.kendalltau(x[1:], yb).pvalue), float(r1)


def bootstrap_bloques_ic(y, b=4, reps=4000, semilla=7):
    """IC 95 % de Theil-Sen por bootstrap de bloques móviles sobre los residuos (conserva la autocorrelación)."""
    y = np.asarray(y, float); ok = ~np.isnan(y); x = np.arange(len(y), dtype=float)[ok]; y = y[ok]; n = len(y)
    pend, inter = stats.theilslopes(y, x)[:2]
    res = y - (inter + pend * x)
    rng = np.random.default_rng(semilla)
    est = []
    for _ in range(reps):
        idx = np.concatenate([np.arange(s, s + b) for s in rng.integers(0, n - b + 1, math.ceil(n / b))])[:n]
        yb = inter + pend * x + res[idx]
        est.append(stats.theilslopes(yb, x)[0])
    return np.percentile(est, 2.5) * 10, np.percentile(est, 97.5) * 10


def r1_residuos(y):
    y = np.asarray(y, float); y = y[~np.isnan(y)]; x = np.arange(len(y), dtype=float)
    b, a = stats.theilslopes(y, x)[:2]
    e = y - (a + b * x); e = e - e.mean()
    return float(np.sum(e[1:] * e[:-1]) / np.sum(e * e))
