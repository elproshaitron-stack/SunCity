"""A7. Validación contra el producto científico original MOD11A2 v061 (Planetary Computer, COG, h08v06).

1. Baja LST_Night_1km y QC_Night de Terra para cada compuesto de junio-agosto 2001-2019.
2. Compara celda a celda la LST decodificada de GIBS con el valor original del mismo compuesto.
3. Rehace las series de cada sector en la rejilla nativa sinusoidal (926.6 m, ponderación exacta por área)
   sin filtro QC (como GIBS) y con el filtro del script de Earth Engine (D03), y compara tendencias.
"""
import json
import sys
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image
from pyproj import Transformer
from shapely import ops
from shapely.geometry import box, shape
from shapely.strtree import STRtree

sys.path.insert(0, str(Path(__file__).parent))
import lib_audit as L  # noqa: E402
from celdas import gx_de, gy_de  # noqa: E402

PC = L.S / "pc"; PC.mkdir(exist_ok=True)
SAL = L.S / "resultados"
AG = {"User-Agent": "SunCity-procesamiento/1.0"}
STAC = "https://planetarycomputer.microsoft.com/api/stac/v1/search"


def pedir(url, datos=None, intentos=5):
    for i in range(intentos):
        try:
            req = urllib.request.Request(url, data=datos, headers={**AG, **({"Content-Type": "application/json"} if datos else {})})
            with urllib.request.urlopen(req, timeout=120) as r:
                return r.read()
        except Exception:  # noqa: BLE001
            time.sleep(2 * (i + 1))
    raise RuntimeError(url)


def items(anio):
    q = {"collections": ["modis-11A2-061"], "intersects": {"type": "Point", "coordinates": [-110.96, 29.07]},
         "datetime": f"{anio}-06-01T00:00:00Z/{anio}-08-31T23:59:59Z", "limit": 50}
    d = json.loads(pedir(STAC, json.dumps(q).encode()))
    return [f for f in d["features"] if f["id"].startswith("MOD11A2.") and ".h08v06." in f["id"]]


token = json.loads(pedir("https://planetarycomputer.microsoft.com/api/sas/v1/token/modiseuwest/modis-061-cogs"))["token"]
trabajos = []
lista = {}
for anio in range(2001, 2020):
    for f in items(anio):
        fecha = f["properties"]["start_datetime"][:10]
        if not 6 <= int(fecha[5:7]) <= 8 or not fecha.startswith(str(anio)):
            continue  # compuestos que solo traslapan la temporada (D14 cuenta por fecha de inicio)
        lista[fecha] = f["id"]
        for banda in ("LST_Night_1km", "QC_Night"):
            trabajos.append((fecha, banda, f["assets"][banda]["href"]))


def bajar(t):
    fecha, banda, href = t
    dest = PC / f"{fecha}_{banda}.tif"
    if dest.exists() and dest.stat().st_size > 10000:
        return "ya"
    dest.write_bytes(pedir(f"{href}?{token}"))
    return "ok"


with ThreadPoolExecutor(6) as ex:
    estado = list(ex.map(bajar, trabajos))
print("compuestos:", len(lista), {e: estado.count(e) for e in set(estado)})

# Rejilla sinusoidal de h08v06
X_UL, Y_UL, PIX = -11119505.197665, 3335851.5593, 926.6254331383342
SINU = "+proj=sinu +lon_0=0 +x_0=0 +y_0=0 +R=6371007.181 +units=m +no_defs"
a_sin = Transformer.from_crs(4326, SINU, always_xy=True)
de_sin = Transformer.from_crs(SINU, 4326, always_xy=True)
geo = json.loads((L.REPO / "via-b/datos/sectorizacion/hermosillo/sectores_completo.geojson").read_text(encoding="utf-8"))
pols = {f["properties"]["id"]: ops.transform(a_sin.transform, shape(f["geometry"])) for f in geo["features"]}
pesos = {}
for pid, g in pols.items():
    x0, y0, x1, y1 = g.bounds
    c0, c1 = int((x0 - X_UL) // PIX), int((x1 - X_UL) // PIX)
    r0, r1 = int((Y_UL - y1) // PIX), int((Y_UL - y0) // PIX)
    lst = []
    for r in range(r0, r1 + 1):
        for c in range(c0, c1 + 1):
            cel = box(X_UL + c * PIX, Y_UL - (r + 1) * PIX, X_UL + (c + 1) * PIX, Y_UL - r * PIX)
            w = g.intersection(cel).area
            if w > 1:
                lst.append((r, c, w))
    pesos[pid] = lst


def bits(q, a, b):
    return (q >> a) & ((1 << (b - a + 1)) - 1)


VR0, VR1, VC0, VC1 = 40, 220, 250, 480  # ventana de Hermosillo en h08v06 (filas, columnas)


def leer(fecha):
    lst = np.array(Image.open(PC / f"{fecha}_LST_Night_1km.tif"))[VR0:VR1, VC0:VC1].astype(np.float32)
    qc = np.array(Image.open(PC / f"{fecha}_QC_Night.tif"))[VR0:VR1, VC0:VC1].astype(np.int64)
    k = np.where(lst > 0, lst * 0.02, np.nan).astype(np.float32)
    cal, err = bits(qc, 0, 1), bits(qc, 6, 7)
    ok = (cal == 0) | ((cal == 1) & (err <= 1))
    return k, np.where(ok, k, np.nan).astype(np.float32), None, None


fechas = sorted(lista)
_todas_rc = [(r, c) for v in pesos.values() for r, c, w in v]
assert all(VR0 <= r < VR1 and VC0 <= c < VC1 for r, c in _todas_rc), "ventana chica"
anios = list(range(2001, 2020))
datos = {f: leer(f) for f in fechas}
res = {"compuestos": len(fechas), "ids_ejemplo": [lista[f] for f in fechas[:2]]}

# ---- 1. GIBS frente al original, celda por celda ----
cub = L.cubo("MODIS_Terra_L3_Land_Surface_Temp_8Day_Night", 2001, 2019)
gibs_fechas = {}
for an in anios:
    archs = sorted((L.CACHE / "MODIS_Terra_L3_Land_Surface_Temp_8Day_Night").glob(f"{an}-*_7_53_24.png"))
    for k, a in enumerate(archs):
        gibs_fechas[a.name[:10]] = (an, k)
dif, sin_qc_buena = [], []
from celdas import lat_de, lon_de  # noqa: E402
gx_rng = range(int(gx_de(-111.2)), int(gx_de(-110.75)))
gy_rng = range(int(gy_de(29.25)), int(gy_de(28.9)))
centros = [(gx, gy, *a_sin.transform(lon_de(gx + .5), lat_de(gy + .5))) for gx in gx_rng for gy in gy_rng]
comunes = [f for f in fechas if f in gibs_fechas]
for f in comunes:
    an, k = gibs_fechas[f]
    g = cub[an][k]
    k_orig, k_qc, cal, err = datos[f]
    for gx, gy, xs, ys in centros:
        c, r = int((xs - X_UL) // PIX) - VC0, int((ys - Y_UL) // -PIX) - VR0
        if not (0 <= r < VR1 - VR0 and 0 <= c < VC1 - VC0):
            continue
        vg = g[gy - 53 * 256, gx - 24 * 256]
        vo = k_orig[r, c]
        if np.isfinite(vg) and np.isfinite(vo):
            dif.append(vg - vo)
            sin_qc_buena.append(not np.isfinite(k_qc[r, c]))
dif = np.array(dif); sin_qc_buena = np.array(sin_qc_buena)
res["gibs_vs_original"] = dict(
    compuestos_comparados=len(comunes), pares=int(len(dif)), sesgo_k=round(float(np.mean(dif)), 3),
    mediana_k=round(float(np.median(dif)), 3), rmse_k=round(float(np.sqrt(np.mean(dif ** 2))), 3),
    frac_abs_le_0_3=round(float(np.mean(np.abs(dif) <= .3)), 3), frac_abs_le_1=round(float(np.mean(np.abs(dif) <= 1)), 3),
    p01_p99=[round(float(np.percentile(dif, 1)), 2), round(float(np.percentile(dif, 99)), 2)],
    frac_pares_que_el_filtro_QC_descartaria=round(float(sin_qc_buena.mean()), 3))
# Presencia de dato: ¿GIBS pinta píxeles que el original marca sin dato?
# ---- 2. Series por sector en la rejilla nativa ----
def serie(pid, filtro):
    out, cobs = [], []
    lst = pesos[pid]
    R = np.array([r for r, c, w in lst]) - VR0; Cc = np.array([c for r, c, w in lst]) - VC0; W = np.array([w for r, c, w in lst])
    for an in anios:
        fs = [f for f in fechas if f.startswith(str(an))]
        pila = np.array([datos[f][1 if filtro else 0][R, Cc] for f in fs])
        n = np.isfinite(pila).sum(0)
        with np.errstate(invalid="ignore"):
            m = np.nanmean(pila, 0)
        ok = n >= 1
        cob = W[ok].sum() / W.sum()
        obs = np.average(n[ok], weights=W[ok]) if ok.any() else 0
        cobs.append(cob)
        out.append(np.average(m[ok], weights=W[ok]) - 273.15 if cob >= .5 and obs >= 3 else np.nan)
    return np.array(out), np.array(cobs)


x = np.array(anios, float)
series_g = np.load(SAL / "series.npy", allow_pickle=True).item()
tabla = {}
qc_frac = {}
ra0, _ = serie("RA", False); raq, cobra = serie("RA", True)
for pid in [p for p in pols if p.startswith("HMO")]:
    s0, _ = serie(pid, False); sq, cob = serie(pid, True)
    g = series_g[f"{pid}|MOD11"][:19] - series_g["RA|MOD11"][:19]
    fila = {}
    for nom, y in (("gibs", g), ("original_sin_qc", s0 - ra0), ("original_con_qc_D03", sq - raq)):
        r = L.sen_mk(y, x)
        fila[nom] = dict(pend=round(r["pend"], 3), lo=round(r["lo"], 3), hi=round(r["hi"], 3), p=round(r["p"], 4), n=r["n"])
    fila["cobertura_qc_min"] = round(float(np.min(cob)), 3)
    fila["cobertura_qc_media"] = round(float(np.mean(cob)), 3)
    fila["anios_descartados_qc"] = [a for a, v in zip(anios, sq) if not np.isfinite(v)]
    fila["nivel_gibs_menos_original_c"] = round(float(np.nanmean(series_g[f"{pid}|MOD11"][:19] - (s0))), 3)
    tabla[pid] = fila
res["sectores"] = tabla
res["RA_cobertura_qc"] = [round(float(c), 3) for c in cobra]
# Fracción de observaciones válidas que el filtro QC quita, por año (en la mancha)
todas = sorted({(r, c) for p in pols if p.startswith("HMO") for r, c, w in pesos[p]})
R = np.array([r for r, c in todas]) - VR0; Cc = np.array([c for r, c in todas]) - VC0
for an in anios:
    fs = [f for f in fechas if f.startswith(str(an))]
    v0 = np.array([np.isfinite(datos[f][0][R, Cc]) for f in fs]); vq = np.array([np.isfinite(datos[f][1][R, Cc]) for f in fs])
    qc_frac[an] = round(float(1 - vq.sum() / max(v0.sum(), 1)), 3)
res["fraccion_quitada_por_qc"] = qc_frac
res["tendencia_fraccion_qc"] = {k: (round(v, 4) if isinstance(v, float) else v) for k, v in L.sen_mk(np.array(list(qc_frac.values())), x).items()}
(SAL / "a7_original.json").write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")
print(json.dumps({k: v for k, v in res.items() if k != "sectores"}, ensure_ascii=False, indent=1))
for pid, f in tabla.items():
    print(pid, " | ".join(f"{k}: {v['pend']:+.2f} [{v['lo']:+.2f},{v['hi']:+.2f}] p{v['p']:.3f}" for k, v in f.items() if isinstance(v, dict)),
          "| cob QC min", f["cobertura_qc_min"], "descartados", f["anios_descartados_qc"], "| nivel GIBS−orig", f["nivel_gibs_menos_original_c"])
