"""A1. Reproduce las tendencias publicadas con código independiente y separa sector y referencia.

Uso: python a1_reproducir.py RAIZ_REPO SALIDA
"""
import csv
import itertools
import json
import math
import sys
from pathlib import Path

import numpy as np
from scipy import stats

RAIZ = Path(sys.argv[1]); SAL = Path(sys.argv[2]); SAL.mkdir(parents=True, exist_ok=True)
filas = list(csv.DictReader(open(RAIZ / "via-b/datos/reales/export/suncity_lst.csv", encoding="utf-8")))
pub = {(r["sector_id"] if "sector_id" in r else r[list(r)[0]], r[list(r)[1]]): r
       for r in csv.DictReader(open(RAIZ / "via-b/datos/reales/resultados.csv", encoding="utf-8"))}

def serie(pid, prod, a0, a1):
    d = {int(r["anio"]): float(r["lst_k"]) - 273.15 for r in filas
         if r["poligono"] == pid and r["producto"] == prod and r["lst_k"] not in ("", None)
         and float(r["pix_validos"]) / float(r["pix_total"]) >= 0.5 and float(r["obs_media"]) >= 3}
    return np.array([d.get(a, np.nan) for a in range(a0, a1 + 1)])

def sen(y, x):
    """Theil-Sen y su IC de Sen (1968) con varianza de Kendall sin empates, implementación propia."""
    ok = ~np.isnan(y); x, y = x[ok], y[ok]; n = len(y)
    pend = [(y[j] - y[i]) / (x[j] - x[i]) for i, j in itertools.combinations(range(n), 2)]
    pend = np.sort(pend); N = len(pend)
    # varianza de S con corrección por empates
    _, cuentas = np.unique(y, return_counts=True)
    var = (n * (n - 1) * (2 * n + 5) - sum(t * (t - 1) * (2 * t + 5) for t in cuentas)) / 18
    c = 1.959964 * math.sqrt(var)
    m1 = int(round((N - c) / 2)); m2 = int(round((N + c) / 2))
    s = sum(np.sign(y[j] - y[i]) for i, j in itertools.combinations(range(n), 2))
    z = (s - np.sign(s)) / math.sqrt(var) if s != 0 else 0
    p = 2 * (1 - stats.norm.cdf(abs(z)))
    return np.median(pend) * 10, pend[max(m1 - 1, 0)] * 10, pend[min(m2, N - 1)] * 10, p, n

def r1(y):
    y = y[~np.isnan(y)]; y = y - y.mean()
    return float(np.sum(y[1:] * y[:-1]) / np.sum(y * y))

pol = sorted({r["poligono"] for r in filas})
sectores = [p for p in pol if p.startswith("HMO-")]
anios = np.arange(2001, 2020)
salida = {"absoluta": {}, "delta": {}, "comparacion_publicada": {}}
abs_ = {p: serie(p, "MOD11_Terra_noche", 2001, 2019) for p in pol}
for p in pol:
    t = sen(abs_[p], anios.astype(float))
    salida["absoluta"][p] = dict(pend=round(t[0], 3), ic=[round(t[1], 3), round(t[2], 3)], p_mk=round(t[3], 4),
                                 n=t[4], r1=round(r1(abs_[p]), 3), media_c=round(float(np.nanmean(abs_[p])), 2))
for ref in ("RA", "RB"):
    for s in sectores:
        d = abs_[s] - abs_[ref]
        t = sen(d, anios.astype(float))
        salida["delta"][f"{s}-{ref}"] = dict(pend=round(t[0], 3), ic=[round(t[1], 3), round(t[2], 3)],
                                            p_mk=round(t[3], 4), n=t[4], r1=round(r1(d), 3))
# Publicado
pubr = list(csv.DictReader(open(RAIZ / "via-b/datos/reales/resultados.csv", encoding="utf-8")))
salida["columnas_resultados"] = list(pubr[0].keys())
for r in pubr:
    vals = list(r.values())
    if vals[1] == "primario":
        salida["comparacion_publicada"][vals[0]] = r
# Correlación entre las series delta (dependencia entre sectores)
D = np.array([abs_[s] - abs_["RA"] for s in sectores])
A = np.array([abs_[s] for s in sectores])
salida["correlacion_delta_media"] = round(float(np.mean(np.corrcoef(D)[np.triu_indices(len(sectores), 1)])), 3)
salida["correlacion_absoluta_media"] = round(float(np.mean(np.corrcoef(A)[np.triu_indices(len(sectores), 1)])), 3)
ev = np.linalg.eigvalsh(np.corrcoef(D))[::-1]
salida["delta_autovalores"] = [round(float(v), 3) for v in ev]
salida["delta_m_efectivo_nyholt"] = round(1 + (len(ev) - 1) * (1 - np.var(ev, ddof=1) / len(ev)), 2)
# Varianza de la delta explicada por la referencia
salida["var_ref_RA"] = round(float(np.nanvar(abs_["RA"], ddof=1)), 3)
salida["var_ref_RB"] = round(float(np.nanvar(abs_["RB"], ddof=1)), 3)
salida["corr_RA_RB"] = round(float(np.corrcoef(abs_["RA"], abs_["RB"])[0, 1]), 3)
salida["var_sector_media"] = round(float(np.mean([np.nanvar(abs_[s], ddof=1) for s in sectores])), 3)
salida["var_delta_media"] = round(float(np.mean([np.nanvar(abs_[s] - abs_["RA"], ddof=1) for s in sectores])), 3)
(SAL / "a1_reproducir.json").write_text(json.dumps(salida, ensure_ascii=False, indent=1), encoding="utf-8")
print(json.dumps({k: v for k, v in salida.items() if k != "comparacion_publicada"}, ensure_ascii=False, indent=1))
for k, v in salida["comparacion_publicada"].items():
    print(k, {c: v[c] for c in list(v)[2:9]})
