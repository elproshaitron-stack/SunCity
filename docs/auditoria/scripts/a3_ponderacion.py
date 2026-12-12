"""A3. Ponderación, celdas de borde, datos faltantes, criterio de D03 y cuantización de la paleta."""
import json
import sys
from pathlib import Path

import numpy as np
from shapely.geometry import Point, shape

sys.path.insert(0, str(Path(__file__).parent))
import lib_audit as L  # noqa: E402
from celdas import celda, lat_de, lon_de  # noqa: E402

SAL = L.S / "resultados"
geo = json.loads((L.REPO / "via-b/datos/sectorizacion/hermosillo/sectores_completo.geojson").read_text(encoding="utf-8"))
pols = {f["properties"]["id"]: shape(f["geometry"]) for f in geo["features"]}
T11 = "MODIS_Terra_L3_Land_Surface_Temp_8Day_Night"
anios = list(range(2001, 2020)); x = np.array(anios, float)
cub = L.cubo(T11, 2001, 2019)
MX, MY = 24, 53


def celdas_de(g):
    return [(i, j, w, a) for (tx, ty, i, j, w, a) in L.celdas_ponderadas(g) if (tx, ty) == (MX, MY)]


def serie(g, modo="area", obs_px=1, espacial_primero=False, cob_comp=0.5):
    cel = celdas_de(g)
    if modo == "centro":  # método anterior: celda entera si su centro cae dentro, peso 1
        cel2 = []
        for i, j, w, a in cel:
            gx, gy = MX * 256 + i + .5, MY * 256 + j + .5
            if g.contains(Point(lon_de(gx), lat_de(gy))):
                cel2.append((i, j, a, a))
        cel = cel2
    elif modo == "tocadas":  # todas las celdas que toca, peso 1
        cel = [(i, j, a, a) for i, j, w, a in cel]
    elif modo == "interiores":  # solo celdas completamente dentro (w/a > 0.99)
        cel = [(i, j, w, a) for i, j, w, a in cel if w / a > .99]
    I = np.array([c[0] for c in cel]); J = np.array([c[1] for c in cel]); W = np.array([c[2] for c in cel])
    out = []
    for an in anios:
        c = cub[an][:, J, I]  # (comp, celdas)
        if espacial_primero:  # media espacial por compuesto, luego media temporal de compuestos con cobertura
            vals = []
            for k in range(c.shape[0]):
                ok = np.isfinite(c[k])
                if W[ok].sum() / W.sum() >= cob_comp:
                    vals.append(np.average(c[k][ok], weights=W[ok]))
            out.append(np.mean(vals) - 273.15 if len(vals) >= 3 else np.nan)
            continue
        n = np.isfinite(c).sum(0)
        with np.errstate(invalid="ignore"):
            m = np.nanmean(c, 0)
        ok = n >= obs_px
        cob = W[ok].sum() / W.sum()
        out.append(np.average(m[ok], weights=W[ok]) - 273.15 if cob >= .5 and ok.any() else np.nan)
    return np.array(out)


def anomalia(g):
    """Rellena faltantes por celda con climatología del compuesto + anomalía media del año (sin sesgo de composición)."""
    cel = celdas_de(g)
    I = np.array([c[0] for c in cel]); J = np.array([c[1] for c in cel]); W = np.array([c[2] for c in cel])
    # climatología por (compuesto k, celda) en 2001-2019
    nk = max(c.shape[0] for c in cub.values())
    pila = np.full((len(anios), nk, len(cel)), np.nan)
    for t, an in enumerate(anios):
        c = cub[an][:, J, I]
        pila[t, :c.shape[0]] = c
    clim = np.nanmean(pila, 0)  # (k, celdas)
    out = []
    for t in range(len(anios)):
        an = pila[t] - clim
        a_anio = np.nanmean(an)  # anomalía media del año en el sector
        relleno = np.where(np.isfinite(pila[t]), pila[t], clim + a_anio)
        out.append(np.average(np.nanmean(relleno, 0), weights=W) - 273.15)
    return np.array(out)


res = {"metodos": {}, "borde": {}, "faltantes": {}, "cuantizacion": {}}
sect = [p for p in pols if p.startswith("HMO")]
modos = {"area_D23": dict(modo="area"), "centro_anterior": dict(modo="centro"), "tocadas_sin_peso": dict(modo="tocadas"),
         "solo_interiores": dict(modo="interiores"), "obs_px_ge3_D03": dict(modo="area", obs_px=3),
         "espacial_primero": dict(modo="area", espacial_primero=True)}
ref = {k: serie(pols["RA"], **v) for k, v in modos.items()}
ref["anomalia"] = anomalia(pols["RA"])
for k, v in list(modos.items()) + [("anomalia", None)]:
    fila = {}
    for s in sect:
        y = (serie(pols[s], **v) if v else anomalia(pols[s])) - ref[k]
        r = L.sen_mk(y, x)
        fila[s] = dict(pend=round(r["pend"], 3), lo=round(r["lo"], 3), hi=round(r["hi"], 3), p=round(r["p"], 4), n=r["n"])
    res["metodos"][k] = fila
# Borde: fracción del peso del sector en celdas compartidas con otro sector o con fuera de la mancha
for s in sect:
    cel = celdas_de(pols[s])
    W = np.array([c[2] for c in cel]); f = np.array([c[2] / c[3] for c in cel])
    res["borde"][s] = dict(celdas=len(cel), equivalentes=round(float((W / np.array([c[3] for c in cel])).sum()), 1),
                           peso_en_celdas_parciales=round(float(W[f < .99].sum() / W.sum()), 3),
                           celdas_parciales=int((f < .99).sum()))
# Faltantes: compuestos por año y fracción de celda-compuesto sin dato dentro de la mancha
union = [c for s in sect for c in celdas_de(pols[s])]
I = np.array([c[0] for c in union]); J = np.array([c[1] for c in union])
for an in anios:
    c = cub[an][:, J, I]
    res["faltantes"][an] = dict(compuestos=int(c.shape[0]), frac_sin_dato=round(float(np.isnan(c).mean()), 3),
                                min_obs_celda=int(np.isfinite(c).sum(0).min()),
                                celdas_con_menos_de_3=int((np.isfinite(c).sum(0) < 3).sum()))
# Cuantización: valores observados frente al rango de la paleta y error teórico
mapa = L.paleta_lst()
v = np.array(sorted(mapa.values()))
todas = np.concatenate([cub[an][:, J, I][np.isfinite(cub[an][:, J, I])] for an in anios])
res["cuantizacion"] = dict(paleta_min_k=float(v.min()), paleta_max_k=float(v.max()), paso_k=float(np.median(np.diff(v))),
                           obs_min_k=float(todas.min()), obs_max_k=float(todas.max()),
                           frac_en_extremos=float(np.mean((todas <= v.min()) | (todas >= v.max()))),
                           sigma_cuantizacion_k=round(float(np.median(np.diff(v)) / np.sqrt(12)), 3))
(SAL / "a3_ponderacion.json").write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")
print(f"{'método':20s} " + " ".join(f"{s[4:]:>7s}" for s in sect) + "   signif.")
for k, fila in res["metodos"].items():
    sig = sum(1 for s in sect if fila[s]["p"] < .05 and fila[s]["lo"] > 0)
    print(f"{k:20s} " + " ".join(f"{fila[s]['pend']:+7.2f}" for s in sect) + f"   {sig}/8 (p crudo)")
print("borde", res["borde"])
print("faltantes", {a: (v["compuestos"], v["frac_sin_dato"], v["celdas_con_menos_de_3"]) for a, v in res["faltantes"].items()})
print("cuantización", res["cuantizacion"])
