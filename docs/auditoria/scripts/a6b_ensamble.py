"""A6b. Ensamble de referencias con criterios graduados, HBASE 2010 y figuras de la auditoría."""
import json
import sys
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
from scipy import stats as st  # noqa: E402
from scipy.ndimage import binary_dilation, label  # noqa: E402
from shapely.geometry import Point, shape  # noqa: E402

sys.path.insert(0, str(Path(__file__).parent))
import lib_audit as L  # noqa: E402
import a6_referencias as A  # noqa: E402  (reusa el cálculo; reejecuta su módulo)

SAL = L.S / "resultados"; FIG = L.S / "figuras"; FIG.mkdir(exist_ok=True)
x = np.array(A.anios, float)
NDVI, LCm, dem, LST, dist, dentro = A.NDVI, A.LCm, A.dem, A.LST, A.dist, A.dentro
nd_med = np.nanmean(NDVI, 0)
estable = np.all(LCm == LCm[0], axis=0)
agricola = np.isin(LCm, [12, 14]).any(0)
lst_ok = np.isfinite(LST).sum(0) >= 17
elev_c = A.res["ciudad_elevacion_m"]
sec_series = {s: L.serie_poligono(A.pols[s], A.med, A.anios) for s in A.sect}

niveles = {
    "estricto": dict(nd=.20, elev=100, buf=2, dmin=5, dmax=35, clases=[7, 16, 10], estable=True),
    "medio": dict(nd=.23, elev=125, buf=1, dmin=4, dmax=40, clases=[7, 16, 10], estable=True),
    "laxo": dict(nd=.26, elev=150, buf=1, dmin=3, dmax=45, clases=[7, 16, 10, 6], estable=False),
}
out = {"niveles": {}}
todos_bloques = {}
for nom, c in niveles.items():
    m = (~dentro) & (dist >= c["dmin"]) & (dist <= c["dmax"]) & np.isin(LCm[0], c["clases"]) & (nd_med < c["nd"]) \
        & (np.abs(dem - elev_c) <= c["elev"]) & ~binary_dilation(agricola, iterations=c["buf"]) & lst_ok
    if c["estable"]:
        m &= estable
    lab, n = label(m)
    bloques = []
    for k in range(1, n + 1):
        mm = lab == k
        if mm.sum() < 9:
            continue
        serie = np.nanmean(LST[:, mm], 1)
        jj, ii = np.where(mm)
        r = L.sen_mk(serie, x)
        lon, lat = float(A.cx[ii].mean()), float(A.cy[jj].mean())
        rumbo = (np.degrees(np.arctan2((lon + 110.9559) * 97.4, (lat - 29.0729) * 110.9)) + 360) % 360
        bloques.append(dict(id=f"{nom[0].upper()}{k}", celdas=int(mm.sum()), lon=round(lon, 3), lat=round(lat, 3),
                            rumbo=round(float(rumbo)), dist_km=round(float(dist[mm].mean()), 1), elev=round(float(np.nanmean(dem[mm]))),
                            ndvi=round(float(np.nanmean(nd_med[mm])), 3), lst_tend=round(r["pend"], 3), lst_p=round(r["p"], 4),
                            serie=serie, mascara=mm))
    tabla = {}
    for s in A.sect:
        vals = []
        for b in bloques:
            r = L.sen_mk(sec_series[s] - b["serie"], x)
            vals.append((r["pend"], r["p"] < .05 and r["lo"] > 0))
        if vals:
            ens = np.nanmean([b["serie"] for b in bloques], 0)
            r = L.sen_mk(sec_series[s] - ens, x)
            tabla[s] = dict(min=round(min(v[0] for v in vals), 3), max=round(max(v[0] for v in vals), 3),
                            frac_signif=round(np.mean([v[1] for v in vals]), 2), ensamble=round(r["pend"], 3),
                            ensamble_ic=[round(r["lo"], 3), round(r["hi"], 3)], ensamble_p=round(r["p"], 4))
    out["niveles"][nom] = dict(criterios=c, celdas=int(m.sum()),
                               bloques=[{k: v for k, v in b.items() if k not in ("serie", "mascara")} for b in bloques],
                               sectores=tabla)
    todos_bloques[nom] = bloques
# Tendencia de la LST de todo el desierto alrededor (5-35 km, no agrícola, no urbano): campo de tendencias
desierto = (~dentro) & (dist >= 5) & (dist <= 35) & ~binary_dilation(agricola, iterations=1) & lst_ok
td = np.full(dist.shape, np.nan)
for j, i in zip(*np.where(desierto)):
    td[j, i] = L.sen_mk(LST[:, j, i], x)["pend"]
out["desierto_5_35km"] = dict(celdas=int(desierto.sum()), tend_p10=round(float(np.nanpercentile(td, 10)), 3),
                              tend_mediana=round(float(np.nanmedian(td)), 3), tend_p90=round(float(np.nanpercentile(td, 90)), 3),
                              tend_RA=A.res["referencias_actuales"]["RA"]["lst_tendencia"],
                              percentil_de_RA=round(float(st.percentileofscore(td[np.isfinite(td)], A.res["referencias_actuales"]["RA"]["lst_tendencia"])), 1))
# HBASE 2010 (Landsat, 30 m) remuestreado a la rejilla de LST: fracción construida por celda
p_hb = {(225 << 16) | (225 << 8) | 225: 0.0, (217 << 16) | (95 << 8) | 2: 1.0, (55 << 16) | (126 << 8) | 184: 1.0}
f = 2 ** 5
hb = np.full(dist.shape, np.nan)
try:
    from PIL import Image
    gx0, gy0 = A.X0 * f, A.Y0 * f
    for arch in (L.CACHE / "Landsat_Human_Built-up_And_Settlement_Extent").glob("default_12_*.png"):
        _, _, ty, tx = arch.stem.split("_"); ty, tx = int(ty), int(tx)
        img = np.asarray(Image.open(arch).convert("RGBA")).astype(np.int64)
        cl = (img[..., 0] << 16) | (img[..., 1] << 8) | img[..., 2]
        v = np.vectorize(lambda k: p_hb.get(int(k), np.nan))(cl).astype(float); v[img[..., 3] == 0] = np.nan
        for jj in range(256):
            for ii in range(256):
                gx, gy = tx * 256 + ii, ty * 256 + jj
                ci, cj = gx // f - A.X0, gy // f - A.Y0
                if 0 <= ci < hb.shape[1] and 0 <= cj < hb.shape[0] and np.isfinite(v[jj, ii]):
                    hb[cj, ci] = (0 if np.isnan(hb[cj, ci]) else hb[cj, ci]) + v[jj, ii] / (f * f)
except Exception as e:  # noqa: BLE001
    out["hbase_error"] = str(e)
m = dentro & np.isfinite(A.tc) & np.isfinite(hb)
out["hbase_2010"] = dict(celdas=int(m.sum()), construida_media=round(float(np.nanmean(hb[m])), 3),
                         spearman_pend_vs_hbase=[round(float(v), 4) for v in st.spearmanr(A.tc[m], hb[m])],
                         pend_baja_construccion=round(float(np.nanmedian(A.tc[m & (hb < .2)])), 3) if (m & (hb < .2)).any() else None,
                         celdas_baja=int((m & (hb < .2)).sum()),
                         pend_alta_construccion=round(float(np.nanmedian(A.tc[m & (hb >= .5)])), 3) if (m & (hb >= .5)).any() else None,
                         celdas_alta=int((m & (hb >= .5)).sum()))
for s in A.sect:
    g = A.pols[s]
    mm = np.array([[g.contains(Point(A.cx[i], A.cy[j])) for i in range(len(A.cx))] for j in range(len(A.cy))]) & np.isfinite(hb)
    out["hbase_2010"][s] = round(float(np.nanmean(hb[mm])), 3) if mm.any() else None
(SAL / "a6b_ensamble.json").write_text(json.dumps(out, ensure_ascii=False, indent=1, default=float), encoding="utf-8")
print(json.dumps(out, ensure_ascii=False, indent=1, default=float)[:6000])

# ---- Figura 1: mapa de tendencias por celda, sectores, referencias y candidatas ----
ext = [A.cx[0], A.cx[-1], A.cy[-1], A.cy[0]]
fig, ax = plt.subplots(1, 2, figsize=(15, 7))
tcp = np.where(np.isfinite(A.tc), A.tc, np.nan)
im = ax[0].imshow(tcp, extent=ext, cmap="RdBu_r", vmin=-1.2, vmax=1.2, interpolation="nearest")
sig = (A.q < .05)
jj, ii = np.where(sig)
ax[0].scatter(A.cx[ii], A.cy[jj], s=2, c="k", marker=".")
for pid, g in A.pols.items():
    for p in getattr(g, "geoms", [g]):
        xs, ys = p.exterior.xy
        ax[0].plot(xs, ys, lw=.8, c="k" if pid.startswith("HMO") else "lime")
    if pid in ("RA", "RB"):
        ax[0].annotate(pid, (g.centroid.x, g.centroid.y), color="lime", fontsize=9, weight="bold")
ax[0].set_xlim(-111.15, -110.82); ax[0].set_ylim(28.97, 29.2)
ax[0].set_title("Tendencia por celda de (LST celda − RA), °C/década, 2001-2019\npunto = q FDR < 0.05 (celdas urbanas y borde de 1 km)")
plt.colorbar(im, ax=ax[0], shrink=.7)
im2 = ax[1].imshow(np.where(desierto, td, np.nan), extent=ext, cmap="RdBu_r", vmin=-1.2, vmax=1.2, interpolation="nearest")
for nom, col in (("estricto", "k"), ("medio", "purple"), ("laxo", "orange")):
    for b in todos_bloques[nom]:
        jj, ii = np.where(b["mascara"])
        ax[1].scatter(A.cx[ii], A.cy[jj], s=6, facecolors="none", edgecolors=col, lw=.5)
for pid in ("RA", "RB"):
    xs, ys = A.pols[pid].exterior.xy; ax[1].plot(xs, ys, c="lime", lw=1.5)
for p in getattr(A.mancha, "geoms", [A.mancha]):
    xs, ys = p.exterior.xy; ax[1].plot(xs, ys, c="k", lw=.6)
ax[1].set_title("Tendencia de la LST absoluta del desierto (5-35 km, sin agricultura), °C/década\n"
                "círculos: bloques candidatos (negro estricto, morado medio, naranja laxo); verde: RA y RB")
plt.colorbar(im2, ax=ax[1], shrink=.7)
fig.tight_layout(); fig.savefig(FIG / "f1_tendencias_celda_y_referencias.png", dpi=130); plt.close(fig)
