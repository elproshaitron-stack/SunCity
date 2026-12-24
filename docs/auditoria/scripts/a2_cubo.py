"""A2. Reconstruye el cubo desde la caché, reproduce el export del repo y evalúa MOD21 (TES)."""
import csv
import json
import sys

import numpy as np
from shapely.geometry import shape

sys.path.insert(0, str(__import__("pathlib").Path(__file__).parent))
import lib_audit as L  # noqa: E402

SAL = L.S / "resultados"; SAL.mkdir(exist_ok=True)
geo = json.loads((L.REPO / "via-b/datos/sectorizacion/hermosillo/sectores_completo.geojson").read_text(encoding="utf-8"))
pols = {f["properties"]["id"]: shape(f["geometry"]) for f in geo["features"]}
anios = list(range(2001, 2026))
T11 = "MODIS_Terra_L3_Land_Surface_Temp_8Day_Night"
T21 = "MODIS_Terra_L3_Land_Surface_Temp_8Day_Night_TES"
A11 = "MODIS_Aqua_L3_Land_Surface_Temp_8Day_Night"
A21 = "MODIS_Aqua_L3_Land_Surface_Temp_8Day_Night_TES"
TD = "MODIS_Terra_L3_Land_Surface_Temp_8Day_Day"

out = {}
# 1) Contenido de los mosaicos TES: fracción con dato y coincidencia con la paleta
mapa = L.paleta_lst()
for capa in (T11, T21):
    c = L.cubo(capa)
    tot = sum(np.isfinite(v).sum() for v in c.values())
    out[f"celdas_con_dato_{capa}"] = int(tot)
# 2) Reproducir el export del repo (MOD11 Terra noche)
med = {c: L.media_temporada(c) for c in (T11, T21, A11, A21, TD)}
filas = list(csv.DictReader(open(L.REPO / "via-b/datos/reales/export/suncity_lst.csv", encoding="utf-8")))
rep = {(r["poligono"], int(r["anio"])): float(r["lst_k"]) - 273.15 for r in filas
       if r["producto"] == "MOD11_Terra_noche" and r["lst_k"]}
dif = []
series = {}
for pid, g in pols.items():
    s = L.serie_poligono(g, med[T11], anios)
    series[(pid, "MOD11")] = s
    for a, v in zip(anios, s):
        if (pid, a) in rep and np.isfinite(v):
            dif.append(abs(v - rep[(pid, a)]))
out["reproduccion_export_max_abs_c"] = float(np.max(dif))
out["reproduccion_n"] = len(dif)
# 3) MOD21 (TES), Aqua MOD11 y MOD21 por polígono
for etiqueta, capa in (("MOD21", T21), ("AQUA11", A11), ("AQUA21", A21), ("DIA11", TD)):
    for pid, g in pols.items():
        series[(pid, etiqueta)] = L.serie_poligono(g, med[capa], anios)
# Sesgo MOD21 − MOD11 por polígono (nivel absoluto) y tendencias
res = {}
i0, i1 = anios.index(2001), anios.index(2019) + 1
x = np.arange(2001, 2020)
for pid in pols:
    for alg in ("MOD11", "MOD21"):
        s = series[(pid, alg)][i0:i1]
        res[f"{pid}|{alg}|abs"] = {k: (round(v, 3) if isinstance(v, float) else v) for k, v in L.sen_mk(s, x).items()}
        res[f"{pid}|{alg}|abs"]["media"] = round(float(np.nanmean(s)), 2)
for pid in pols:
    if not pid.startswith("HMO"):
        continue
    for alg in ("MOD11", "MOD21"):
        d = series[(pid, alg)][i0:i1] - series[("RA", alg)][i0:i1]
        r = L.sen_mk(d, x)
        res[f"{pid}|{alg}|delta"] = {k: (round(v, 3) if isinstance(v, float) else v) for k, v in r.items()}
        res[f"{pid}|{alg}|delta"]["nivel"] = round(float(np.nanmean(d)), 3)
    a = series[(pid, "AQUA11")][2:19] - series[("RA", "AQUA11")][2:19]
    res[f"{pid}|AQUA11|delta"] = {k: (round(v, 3) if isinstance(v, float) else v) for k, v in L.sen_mk(a, np.arange(2003, 2020)).items()}
    dd = series[(pid, "DIA11")][i0:i1] - series[("RA", "DIA11")][i0:i1]
    res[f"{pid}|DIA11|delta"] = {k: (round(v, 3) if isinstance(v, float) else v) for k, v in L.sen_mk(dd, x).items()}
    res[f"{pid}|DIA11|delta"]["nivel"] = round(float(np.nanmean(dd)), 3)
out["tendencias"] = res
np.save(SAL / "series.npy", {f"{k[0]}|{k[1]}": v for k, v in series.items()}, allow_pickle=True)
(SAL / "a2_cubo.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
print("celdas con dato", {k: v for k, v in out.items() if k.startswith("celdas")})
print("reproducción: máx |dif| =", out["reproduccion_export_max_abs_c"], "°C en", out["reproduccion_n"], "polígono-años")
print(f"{'pol':8s} {'MOD11 abs':>18s} {'MOD21 abs':>18s} {'Δ11':>22s} {'Δ21':>22s} {'Δ Aqua11':>22s} {'Δ día':>22s}")
for pid in pols:
    a11, a21 = res[f"{pid}|MOD11|abs"], res[f"{pid}|MOD21|abs"]
    linea = f"{pid:8s} {a11['pend']:+.2f} ({a11['media']:.1f}°C) {a21['pend']:+.2f} ({a21['media']:.1f}°C)"
    if pid.startswith("HMO"):
        for k in ("MOD11", "MOD21", "AQUA11", "DIA11"):
            r = res[f"{pid}|{k}|delta"]
            linea += f"  {r['pend']:+.2f} [{r['lo']:+.2f},{r['hi']:+.2f}] p{r['p']:.3f}"
    print(linea)
