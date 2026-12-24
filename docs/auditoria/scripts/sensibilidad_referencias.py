"""Sensibilidad a la elección de referencia (informativa; no es el método registrado en D27).

    python docs/auditoria/scripts/sensibilidad_referencias.py   # escribe docs/auditoria/resultados/sensibilidad_referencias.json

D27, tal como se congeló, dejó un solo bloque de 9 píxeles o más, así que el ensamble tiene un miembro y su
incertidumbre no se puede estimar con el método registrado. Para mostrar cuánto depende el resultado de la
referencia, este script usa TODOS los grupos contiguos de píxeles que cumplen los seis criterios de D27, de
cualquier tamaño, y calcula la tendencia de cada sector contra cada grupo (MOD11 Terra de noche, 2001-2019,
producto original con QC, misma ponderación por área). Ningún criterio usa la LST.
"""
import json
import sys
from pathlib import Path

import numpy as np
from scipy.ndimage import label
from shapely.geometry import shape
from shapely.ops import unary_union

RAIZ = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(RAIZ)); sys.path.insert(0, str(RAIZ / "via-b/procesamiento"))
import modis_original as MO  # noqa: E402
import planetario as PL  # noqa: E402
from compartido.tendencia import tendencia  # noqa: E402

ANIOS = list(range(2001, 2020))


def serie(pesos, medias):
    out = []
    for m in medias:
        v, cob = MO.media_ponderada(m, pesos)
        out.append(v - 273.15 if cob >= .5 else np.nan)
    return np.array(out)


def main():
    campos = np.load(PL.CACHE / "referencias_campos.npz")
    cand = campos["candidatos"]
    etiquetas, n = label(cand, structure=np.array([[0, 1, 0], [1, 1, 1], [0, 1, 0]], bool))
    temporadas = [MO.temporada("MOD11_Terra_noche", an) for an in ANIOS]
    medias = [np.where(t["n_validas"] >= 3, t["media_k"], np.nan) if t and t["completa"] else np.full(cand.shape, np.nan)
              for t in temporadas]
    geo = json.loads((RAIZ / "via-b/datos/sectorizacion/hermosillo/sectores_completo.geojson").read_text(encoding="utf-8"))
    sectores = {f["properties"]["id"]: shape(f["geometry"]) for f in geo["features"] if f["properties"]["tipo"] == "sector"}
    s_series = {k: serie(MO.pesos(g), medias) for k, g in sectores.items()}
    grupos = []
    for k in range(1, n + 1):
        m = etiquetas == k
        filas, cols = np.where(m)
        # serie del grupo: media de sus píxeles (todos completos dentro de la ventana, peso igual = área igual)
        vals = np.array([[med[f, c] for f, c in zip(filas, cols)] for med in medias]) - 273.15
        with np.errstate(invalid="ignore"):
            sg = np.where(np.isfinite(vals).mean(1) >= .5, np.nanmean(vals, 1), np.nan)
        grupos.append({"id": k, "pixeles": int(m.sum()), "lon": float(campos["lon"][m].mean()), "lat": float(campos["lat"][m].mean()),
                       "dist_km": float(campos["dist"][m].mean()), "serie": sg})
    salida = {"grupos": len(grupos), "pixeles": int(cand.sum()), "por_sector": {}}
    for s, ys in s_series.items():
        pend, sig, peso = [], [], []
        for g in grupos:
            t = tendencia(ANIOS, ys - g["serie"], min_anios=15)
            if np.isfinite(t["pendiente_c_decada"]):
                pend.append(t["pendiente_c_decada"]); peso.append(g["pixeles"])
                sig.append(bool(t["p"] < .05 and t["ic95_inf"] > 0))
        pend, peso, sig = map(np.array, (pend, peso, sig))
        orden = np.argsort(pend); acum = np.cumsum(peso[orden]) / peso.sum()
        q = lambda x: float(pend[orden][np.searchsorted(acum, x)])  # noqa: E731
        salida["por_sector"][s] = {"grupos_con_tendencia": int(len(pend)), "min": round(float(pend.min()), 3),
                                   "p10_por_pixeles": round(q(.1), 3), "mediana_por_pixeles": round(q(.5), 3),
                                   "p90_por_pixeles": round(q(.9), 3), "max": round(float(pend.max()), 3),
                                   "fraccion_de_pixeles_con_aumento_significativo": round(float(peso[sig].sum() / peso.sum()), 3)}
    destino = RAIZ / "docs/auditoria/resultados/sensibilidad_referencias.json"
    destino.write_text(json.dumps(salida, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{salida['grupos']} grupos, {salida['pixeles']} píxeles candidatos")
    for s, v in salida["por_sector"].items():
        print(s, v)


if __name__ == "__main__":
    main()
