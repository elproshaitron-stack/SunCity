"""A5. Sensibilidad cuantitativa de la sectorización (radio del Centro, superficie mínima, tolerancias).

Para cada configuración corre el sectorizar.py del repo (correr_sectorizar.py), calcula la tendencia primaria
(MOD11 Terra noche, sector − RA, 2001-2019) con la caché de GIBS y mide el efecto a nivel de AGEB y población.
"""
import csv
import json
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from shapely.geometry import shape
from statsmodels.stats.multitest import multipletests

sys.path.insert(0, str(Path(__file__).parent))
import lib_audit as L  # noqa: E402

PY = sys.executable
AQUI = Path(__file__).parent
BASE = L.S / "sensibilidad"; BASE.mkdir(exist_ok=True)
CONFIGS = {
    "base": {},
    "radio_1.5": {"radio_centro_km": 1.5}, "radio_2.0": {"radio_centro_km": 2.0},
    "radio_3.0": {"radio_centro_km": 3.0}, "radio_3.5": {"radio_centro_km": 3.5}, "radio_4.0": {"radio_centro_km": 4.0},
    "areamin_5": {"area_min_km2": 5.0, "celdas_min": 5}, "areamin_15": {"area_min_km2": 15.0, "celdas_min": 14},
    "areamin_25": {"area_min_km2": 25.0, "celdas_min": 22},
    "rumbo_0": {"tolerancia_rumbo_grados": 0}, "rumbo_6": {"tolerancia_rumbo_grados": 6},
    "rumbo_22": {"tolerancia_rumbo_grados": 22.5},
    "vial_20": {"tolerancia_vialidad_m": 20}, "vial_80": {"tolerancia_vialidad_m": 80},
    "vial_150": {"tolerancia_vialidad_m": 150},
    "combo_r2_a5_t0": {"radio_centro_km": 2.0, "area_min_km2": 5.0, "celdas_min": 5, "tolerancia_rumbo_grados": 0},
    "combo_r3_a15_t22": {"radio_centro_km": 3.0, "area_min_km2": 15.0, "celdas_min": 14, "tolerancia_rumbo_grados": 22.5},
}


def correr(item):
    nombre, cambio = item
    sal = BASE / nombre
    if not (sal / "sectores_completo.geojson").exists():
        r = subprocess.run([PY, "-I", "-X", "utf8", str(AQUI / "correr_sectorizar.py"), json.dumps(cambio), str(sal)],
                           capture_output=True, text=True, encoding="utf-8")
        (sal / "log.txt").write_text(r.stdout + r.stderr, encoding="utf-8")
        if r.returncode:
            return nombre, None
    return nombre, sal


with ThreadPoolExecutor(4) as ex:
    salidas = dict(ex.map(correr, CONFIGS.items()))

T11 = "MODIS_Terra_L3_Land_Surface_Temp_8Day_Night"
anios = list(range(2001, 2020)); x = np.array(anios, float)
med = L.media_temporada(T11, anio0=2001, anio1=2019)
base_geo = json.loads((L.REPO / "via-b/datos/sectorizacion/hermosillo/sectores_completo.geojson").read_text(encoding="utf-8"))
ra = L.serie_poligono(shape([f for f in base_geo["features"] if f["properties"]["id"] == "RA"][0]["geometry"]), med, anios)
pob = {r["cvegeo"]: int(r["poblacion_2020"] or 0) for r in csv.DictReader(open(
    L.REPO / "via-b/datos/sectorizacion/hermosillo/ageb_sector.csv", encoding="utf-8"))}

tabla, por_ageb = {}, {}
for nombre, sal in salidas.items():
    if sal is None:
        tabla[nombre] = {"error": (BASE / nombre / "log.txt").read_text(encoding="utf-8")[-400:]}
        continue
    geo = json.loads((sal / "sectores_completo.geojson").read_text(encoding="utf-8"))
    sects = [f for f in geo["features"] if f["properties"]["tipo"] == "sector"]
    filas = []
    for f in sects:
        y = L.serie_poligono(shape(f["geometry"]), med, anios) - ra
        r = L.sen_mk(y, x)
        filas.append(dict(id=f["properties"]["id"], area=f["properties"]["area_km2"], pend=r["pend"], lo=r["lo"], hi=r["hi"],
                          p=r["p"], agebs=f["properties"]["agebs"]))
    q = multipletests([f["p"] for f in filas], method="fdr_bh")[1]
    for f, qq in zip(filas, q):
        f["q"] = float(qq); f["sig"] = bool(qq < .05 and f["lo"] > 0)
    asign = {a: f for f in filas for a in f["agebs"]}
    por_ageb[nombre] = {a: (f["pend"], f["sig"], f["id"]) for a, f in asign.items()}
    pt = sum(pob.values())
    tabla[nombre] = dict(
        n_sectores=len(filas), ids=[f["id"] for f in filas],
        significativos=sum(f["sig"] for f in filas),
        pob_en_sector_significativo=round(sum(pob.get(a, 0) for a, f in asign.items() if f["sig"]) / pt, 3),
        pend_min=round(min(f["pend"] for f in filas), 3), pend_max=round(max(f["pend"] for f in filas), 3),
        detalle={f["id"]: dict(area=f["area"], pend=round(f["pend"], 3), ic=[round(f["lo"], 3), round(f["hi"], 3)],
                               q=round(f["q"], 4), sig=f["sig"]) for f in filas})
b = por_ageb["base"]
for nombre in por_ageb:
    if nombre == "base" or "error" in tabla[nombre]:
        continue
    o = por_ageb[nombre]
    comunes = [a for a in b if a in o]
    pt = sum(pob.get(a, 0) for a in comunes)
    tabla[nombre]["vs_base"] = dict(
        agebs_cambian_sector=round(np.mean([b[a][2] != o[a][2] for a in comunes]), 3),
        pob_cambia_estado=round(sum(pob.get(a, 0) for a in comunes if b[a][1] != o[a][1]) / pt, 3),
        cambio_pend_medio_ponderado_pob=round(sum(pob.get(a, 0) * abs(b[a][0] - o[a][0]) for a in comunes) / pt, 3),
        cambio_pend_max=round(max(abs(b[a][0] - o[a][0]) for a in comunes), 3))
(L.S / "resultados" / "a5_sensibilidad.json").write_text(json.dumps(tabla, ensure_ascii=False, indent=1), encoding="utf-8")
print(f"{'config':18s} {'n':>2s} {'sig':>4s} {'pob sig':>8s} {'rango pend':>14s} {'AGEB mueven':>11s} {'pob cambia':>10s} {'|Δpend| pob':>11s}")
for k, v in tabla.items():
    if "error" in v:
        print(k, "ERROR", v["error"]); continue
    vb = v.get("vs_base", {})
    print(f"{k:18s} {v['n_sectores']:2d} {v['significativos']:2d}/{v['n_sectores']:<2d} {v['pob_en_sector_significativo']:8.1%} "
          f"{v['pend_min']:+.2f}…{v['pend_max']:+.2f}  {vb.get('agebs_cambian_sector', 0):10.1%} {vb.get('pob_cambia_estado', 0):10.1%} "
          f"{vb.get('cambio_pend_medio_ponderado_pob', 0):11.3f}")
    print("   ", " ".join(f"{i[4:]}:{d['pend']:+.2f}{'*' if d['sig'] else ''}({d['area']:.0f})" for i, d in v["detalle"].items()))
