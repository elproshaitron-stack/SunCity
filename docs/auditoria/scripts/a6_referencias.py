"""A6. Referencias de desierto, NDVI, cobertura, elevación y expansión urbana sobre la rejilla de LST (nivel 7)."""
import json
import math
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

import numpy as np
from PIL import Image
from shapely.geometry import Point, shape
from shapely.ops import unary_union
from statsmodels.stats.multitest import multipletests

sys.path.insert(0, str(Path(__file__).parent))
import lib_audit as L  # noqa: E402
from celdas import gx_de, gy_de, lat_de, lon_de  # noqa: E402

SAL = L.S / "resultados"
C = L.CACHE
geo = json.loads((L.REPO / "via-b/datos/sectorizacion/hermosillo/sectores_completo.geojson").read_text(encoding="utf-8"))
pols = {f["properties"]["id"]: shape(f["geometry"]) for f in geo["features"]}
sect = [p for p in pols if p.startswith("HMO")]
mancha = unary_union([pols[s] for s in sect])
anios = list(range(2001, 2020)); x = np.array(anios, float)

# Región de trabajo en píxeles globales del nivel 7
X0, X1 = int(gx_de(-111.45)), int(gx_de(-110.55)) + 1
Y0, Y1 = int(gy_de(29.45)), int(gy_de(28.75)) + 1
assert 24 * 256 <= X0 and X1 < 25 * 256 and 53 * 256 <= Y0 and Y1 < 54 * 256
nx, ny = X1 - X0, Y1 - Y0


def paleta_rangos(xml, titulo=None, campo="value"):
    pares = []
    for cm in ET.fromstring(Path(xml).read_bytes()).iter("ColorMap"):
        if titulo and cm.get("title") != titulo:
            continue
        for e in cm.iter("ColorMapEntry"):
            if e.get("nodata") == "true" or e.get("transparent") == "true":
                continue
            r, g, b = (int(c) for c in e.get("rgb").split(","))
            v = e.get(campo)
            if v is None:
                continue
            if v.startswith(("[", "(")):
                a, bb = v.strip("[]()").split(",")
                a = float(a); bb = float(bb) if "INF" not in bb else a
                val = (a + bb) / 2
            else:
                val = float(v.split(",")[0])
            pares.append(((r << 16) | (g << 8) | b, val))
    return dict(pares)


def mosaico(capa, z, fecha, mapa):
    """Raster de la región, re-muestreado a la rejilla del nivel 7 como media (o moda) de los píxeles finos."""
    f = 2 ** (z - 7)
    gx0, gx1, gy0, gy1 = X0 * f, X1 * f, Y0 * f, Y1 * f
    out = np.full((gy1 - gy0, gx1 - gx0), np.nan)
    for tx in range(gx0 // 256, (gx1 - 1) // 256 + 1):
        for ty in range(gy0 // 256, (gy1 - 1) // 256 + 1):
            arch = C / capa / f"{fecha}_{z}_{ty}_{tx}.png"
            if not arch.exists():
                continue
            img = np.asarray(Image.open(arch).convert("RGBA")).astype(np.int64)
            cl = (img[..., 0] << 16) | (img[..., 1] << 8) | img[..., 2]
            u, inv = np.unique(cl, return_inverse=True)
            v = np.array([mapa.get(int(k), np.nan) for k in u])[inv].reshape(cl.shape)
            v[img[..., 3] == 0] = np.nan
            ax0, ay0 = tx * 256, ty * 256
            sx0, sx1 = max(gx0, ax0), min(gx1, ax0 + 256); sy0, sy1 = max(gy0, ay0), min(gy1, ay0 + 256)
            out[sy0 - gy0:sy1 - gy0, sx0 - gx0:sx1 - gx0] = v[sy0 - ay0:sy1 - ay0, sx0 - ax0:sx1 - ax0]
    return out.reshape(ny, f, nx, f)


def media_bloques(b):
    with np.errstate(invalid="ignore"):
        return np.nanmean(b, axis=(1, 3))


def moda_bloques(b):
    ny_, f, nx_, _ = b.shape
    v = b.transpose(0, 2, 1, 3).reshape(ny_, nx_, f * f)
    out = np.full((ny_, nx_), np.nan)
    for j in range(ny_):
        for i in range(nx_):
            w = v[j, i][np.isfinite(v[j, i])]
            if len(w):
                vals, cnt = np.unique(w, return_counts=True)
                out[j, i] = vals[np.argmax(cnt)]
    return out


def frac_bloques(b, clase):
    with np.errstate(invalid="ignore"):
        return np.nanmean(np.where(np.isfinite(b), (b == clase).astype(float), np.nan), axis=(1, 3))


p_ndvi = paleta_rangos(L.paleta_archivo("MODIS_L3_NDVI"))
p_lc = paleta_rangos(L.paleta_archivo("MODIS_IGBP_Land_Cover_Type"), campo="sourceValue")
p_dem = paleta_rangos(L.paleta_archivo("SRTM_Color_Index"))
# NDVI de temporada por año (media de los compuestos de 16 días de junio-agosto)
ndvi = {}
for an in anios:
    fechas = sorted({a.name.split("_")[0] for a in (C / "MODIS_Terra_L3_NDVI_16Day").glob(f"{an}-0[678]-*_9_*.png")})
    pila = [media_bloques(mosaico("MODIS_Terra_L3_NDVI_16Day", 9, fch, p_ndvi)) for fch in fechas]
    with np.errstate(invalid="ignore"):
        ndvi[an] = np.nanmean(pila, 0)
NDVI = np.array([ndvi[a] for a in anios])
lc = {an: mosaico("MODIS_Combined_L3_IGBP_Land_Cover_Type_Annual", 8, f"{an}-01-01", p_lc) for an in anios}
LCm = np.array([moda_bloques(lc[a]) for a in anios])
URB = np.array([frac_bloques(lc[a], 13) for a in anios])
dem = media_bloques(mosaico("SRTM_Color_Index", 10, "default", p_dem))

# LST: delta de cada celda contra RA (MOD11 Terra noche) y LST absoluta por celda
med = L.media_temporada("MODIS_Terra_L3_Land_Surface_Temp_8Day_Night", anio0=2001, anio1=2019)
LST = np.array([med[a][0][Y0 - 53 * 256:Y1 - 53 * 256, X0 - 24 * 256:X1 - 24 * 256] - 273.15 for a in anios])
ra = L.serie_poligono(pols["RA"], med, anios)
rb = L.serie_poligono(pols["RB"], med, anios)

# Celdas: centro, distancia a la mancha, pertenencia
cx = np.array([lon_de(X0 + i + .5) for i in range(nx)]); cy = np.array([lat_de(Y0 + j + .5) for j in range(ny)])
a_utm, _ = __import__("comun").transformadores({"epsg_proyectado": 32612})
mancha_u = a_utm(mancha)
dist = np.zeros((ny, nx)); dentro = np.zeros((ny, nx), bool)
for j in range(ny):
    for i in range(nx):
        p = a_utm(Point(cx[i], cy[j]))
        dist[j, i] = mancha_u.distance(p) / 1000; dentro[j, i] = mancha_u.contains(p)


def pend(y):
    r = L.sen_mk(y, x)
    return r["pend"], r["p"], r["lo"], r["hi"]


res = {"referencias_actuales": {}, "urbano": {}, "expansion": {}, "celdas": {}, "candidatas": {}}
# 1) Referencias actuales
for rid in ("RA", "RB"):
    g = pols[rid]
    msk = np.array([[g.contains(Point(cx[i], cy[j])) for i in range(nx)] for j in range(ny)])
    clases, cuenta = np.unique(LCm[:, msk][np.isfinite(LCm[:, msk])], return_counts=True)
    nd = np.nanmean(NDVI[:, msk], 1)
    serie = ra if rid == "RA" else rb
    res["referencias_actuales"][rid] = dict(
        celdas=int(msk.sum()), ndvi_medio=round(float(np.nanmean(nd)), 3), ndvi_max_anual=round(float(np.nanmax(nd)), 3),
        ndvi_tendencia_decada=round(pend(nd)[0] / 10 * 10, 4), ndvi_p=round(pend(nd)[1], 4),
        clases_igbp={int(k): int(v) for k, v in zip(clases, cuenta)},
        cambio_clase_2001_2019=round(float(np.mean(LCm[0, msk] != LCm[-1, msk])), 3),
        elevacion_m=round(float(np.nanmean(dem[msk])), 0),
        distancia_mancha_km=round(float(np.mean(dist[msk])), 1),
        lst_tendencia=round(pend(serie)[0], 3), lst_p=round(pend(serie)[1], 4))
res["ciudad_elevacion_m"] = round(float(np.nanmean(dem[dentro])), 0)
res["ciudad_ndvi_medio"] = round(float(np.nanmean(NDVI[:, dentro])), 3)
# 2) Urbano (MCD12Q1 clase 13) por sector en 2001 y 2019
for s in sect:
    g = pols[s]
    msk = np.array([[g.contains(Point(cx[i], cy[j])) for i in range(nx)] for j in range(ny)])
    nd = np.nanmean(NDVI[:, msk], 1)
    res["urbano"][s] = dict(celdas_centro=int(msk.sum()), urbano_2001=round(float(np.nanmean(URB[0, msk])), 3),
                            urbano_2010=round(float(np.nanmean(URB[9, msk])), 3), urbano_2019=round(float(np.nanmean(URB[-1, msk])), 3),
                            ndvi_2001_2003=round(float(np.nanmean(nd[:3])), 3), ndvi_2017_2019=round(float(np.nanmean(nd[-3:])), 3),
                            ndvi_tendencia=round(pend(nd)[0], 4))
res["urbano_mancha_2001"] = round(float(np.nanmean(URB[0, dentro])), 3)
res["urbano_mancha_2019"] = round(float(np.nanmean(URB[-1, dentro])), 3)
res["urbano_cambia_entre_anios"] = bool(np.nanmax(np.abs(URB[-1] - URB[0])) > 0)
# 3) Tendencia de cada celda urbana (celda − RA) y su relación con la expansión
tc = np.full((ny, nx), np.nan); pc = np.full((ny, nx), np.nan)
for j in range(ny):
    for i in range(nx):
        if dist[j, i] <= 1.0 or dentro[j, i]:
            y = LST[:, j, i] - ra
            if np.isfinite(y).sum() >= 15:
                tc[j, i], pc[j, i] = pend(y)[:2]
ok = np.isfinite(pc)
q = np.full_like(pc, np.nan); q[ok] = multipletests(pc[ok], method="fdr_bh")[1]
res["celdas"]["n_celdas_urbanas_o_borde_1km"] = int(ok.sum())
res["celdas"]["frac_signif_fdr_positivas"] = round(float(np.mean((q[ok] < .05) & (tc[ok] > 0))), 3)
res["celdas"]["frac_signif_fdr_negativas"] = round(float(np.mean((q[ok] < .05) & (tc[ok] < 0))), 3)
du = URB[-1] - URB[0]
grupos = {"urbana_ya_en_2001 (≥0.5)": (URB[0] >= .5) & dentro, "nueva_urbana (2001<0.5, 2019≥0.5)": (URB[0] < .5) & (URB[-1] >= .5) & dentro,
          "dentro_no_urbana_2019 (<0.5)": (URB[-1] < .5) & dentro}
for k, m in grupos.items():
    m = m & np.isfinite(tc)
    res["expansion"][k] = dict(celdas=int(m.sum()), pend_mediana=round(float(np.nanmedian(tc[m])), 3) if m.any() else None,
                               pend_media=round(float(np.nanmean(tc[m])), 3) if m.any() else None)
m = dentro & np.isfinite(tc)
dndvi = np.nanmean(NDVI[-3:], 0) - np.nanmean(NDVI[:3], 0)
from scipy import stats as st  # noqa: E402
res["expansion"]["spearman_pend_vs_aumento_urbano"] = [round(float(v), 4) for v in st.spearmanr(tc[m], du[m])]
res["expansion"]["spearman_pend_vs_cambio_ndvi"] = [round(float(v), 4) for v in st.spearmanr(tc[m], dndvi[m])]
res["expansion"]["spearman_pend_vs_lst_2001_2003"] = [round(float(v), 4) for v in st.spearmanr(tc[m], (np.nanmean(LST[:3], 0) - np.nanmean(ra[:3]))[m])]
res["expansion"]["spearman_pend_vs_distancia_centro"] = [round(float(v), 4) for v in st.spearmanr(
    tc[m], np.hypot((cx[None, :] + 110.9559) * 97.4, (cy[:, None] - 29.0729) * 110.9)[m])]
# 4) Candidatas objetivas a referencia: criterios explícitos sobre cada celda de nivel 7
estable = np.all(LCm == LCm[0], axis=0)
clase_ok = np.isin(LCm[0], [7, 16, 10])  # matorral abierto, suelo desnudo, pastizal (IGBP)
nd_med = np.nanmean(NDVI, 0); nd_t = np.full((ny, nx), np.nan)
for j in range(ny):
    for i in range(nx):
        s_ = NDVI[:, j, i]
        if np.isfinite(s_).sum() >= 15:
            nd_t[j, i] = st.theilslopes(s_[np.isfinite(s_)], x[np.isfinite(s_)])[0] * 10
elev_c = res["ciudad_elevacion_m"]
agricola = np.isin(LCm, [12, 14]).any(0)
from scipy.ndimage import binary_dilation, label  # noqa: E402
cerca_agricola = binary_dilation(agricola, iterations=2)
lst_ok = np.isfinite(LST).sum(0) >= 17
cand = (~dentro) & (dist >= 5) & (dist <= 35) & estable & clase_ok & (nd_med < .2) & (np.abs(nd_t) < .02) \
       & (np.abs(dem - elev_c) <= 100) & ~cerca_agricola & lst_ok
res["candidatas"]["criterios"] = ("fuera de la mancha, a 5-35 km; clase IGBP estable 2001-2019 en 7, 10 o 16; NDVI de temporada medio "
                                  "< 0.2 y |tendencia| < 0.02/década; elevación SRTM a ±100 m de la media de la ciudad; a más de 2 celdas "
                                  "de clases agrícolas (12, 14) en cualquier año; ≥17 años con LST")
res["candidatas"]["celdas"] = int(cand.sum())
lab, nlab = label(cand)
bloques = []
for k in range(1, nlab + 1):
    mm = lab == k
    if mm.sum() < 9:
        continue
    serie = np.nanmean(LST[:, mm], 1)
    jj, ii = np.where(mm)
    bloques.append(dict(id=f"K{k}", celdas=int(mm.sum()), lon=round(float(cx[ii].mean()), 3), lat=round(float(cy[jj].mean()), 3),
                        dist_km=round(float(dist[mm].mean()), 1), elev=round(float(np.nanmean(dem[mm])), 0),
                        ndvi=round(float(np.nanmean(nd_med[mm])), 3), clase=int(np.bincount(LCm[0][mm].astype(int)).argmax()),
                        lst_media=round(float(np.nanmean(serie)), 2), lst_tend=round(pend(serie)[0], 3), lst_p=round(pend(serie)[1], 4),
                        serie=serie))
res["candidatas"]["bloques_9_o_mas"] = [{k: v for k, v in b.items() if k != "serie"} for b in bloques]
# Sensibilidad de cada sector a la referencia: tendencia sector − bloque candidato
sec_series = {s: L.serie_poligono(pols[s], med, anios) for s in sect}
tabla = {}
for s in sect:
    fila = {}
    for b in bloques:
        r = pend(sec_series[s] - b["serie"])
        fila[b["id"]] = dict(pend=round(r[0], 3), p=round(r[1], 4), lo=round(r[2], 3), hi=round(r[3], 3))
    ens = np.nanmean([b["serie"] for b in bloques], 0) if bloques else None
    if ens is not None:
        r = pend(sec_series[s] - ens)
        fila["ensamble"] = dict(pend=round(r[0], 3), p=round(r[1], 4), lo=round(r[2], 3), hi=round(r[3], 3))
    tabla[s] = fila
res["candidatas"]["tendencia_por_referencia"] = tabla
np.savez(SAL / "a6_campos.npz", tc=tc, pc=pc, q=q, dentro=dentro, dist=dist, URB=URB, NDVI=NDVI, dem=dem, LCm=LCm, cand=cand, lab=lab,
         cx=cx, cy=cy, LST=LST)
(SAL / "a6_referencias.json").write_text(json.dumps(res, ensure_ascii=False, indent=1, default=float), encoding="utf-8")
print(json.dumps({k: v for k, v in res.items() if k != "candidatas"}, ensure_ascii=False, indent=1, default=float))
print(json.dumps({k: v for k, v in res["candidatas"].items() if k != "tendencia_por_referencia"}, ensure_ascii=False, indent=1, default=float))
for s, f in tabla.items():
    print(s, " ".join(f"{k}:{v['pend']:+.2f}{'*' if v['p'] < .05 and v['lo'] > 0 else ''}" for k, v in f.items()))
