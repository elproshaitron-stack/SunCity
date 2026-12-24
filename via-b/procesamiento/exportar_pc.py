"""Export de la LST de la Vía B desde los productos MODIS v061 originales (D25), con el formato de siempre.

    python via-b/procesamiento/exportar_pc.py        # escribe en via-b/datos/reales/export/
    python via-b/procesamiento/procesar.py

Fuente: MOD11A2, MYD11A2, MOD21A2 y MYD21A2 v061 (NASA LP DAAC) servidos como COG por Microsoft Planetary Computer,
sin cuenta. Se leen solo los píxeles de la ventana de la ciudad (lector propio, `cog.py`) y se guardan en
`via-b/procesamiento/cache/`. Filtro QC de D03 (ver `modis_original.py`), escala 0.02 K.

Paso de píxeles a polígonos: en la rejilla nativa sinusoidal (926.6 m), cada píxel pesa por el área exacta de su
intersección con el polígono en esa proyección, que conserva áreas. Por píxel se promedian los compuestos válidos de
la temporada (D02) y luego se promedia el polígono con esos pesos. `pix_validos` y `pix_total` van en píxeles
equivalentes (área entre área de un píxel), así que `procesar.py` sigue calculando la cobertura como su cociente.

Columnas nuevas, además de las de `exportar_gibs.py` (procesar.py las ignora; documentan el QC):
  obs_con_valor        píxel-compuestos con LST > 0 dentro del polígono
  obs_descartadas_qc   de esos, los que el filtro QC quitó
  compuestos_catalogo  compuestos de la temporada que publica el catálogo
  temporada_completa   1 si el catálogo trae el compuesto de fines de agosto (D25); si no, el año queda sin dato
"""
import argparse
import csv
import json
import sys
from datetime import date
from pathlib import Path

import numpy as np
from shapely.geometry import shape

AQUI = Path(__file__).resolve().parent
VIA_B = AQUI.parent
sys.path.insert(0, str(AQUI))
sys.path.insert(0, str(AQUI / "sectorizacion"))
import modis_original as MO  # noqa: E402
import parametros as P  # noqa: E402
from comun import area_geodesica_km2  # noqa: E402

FILTRO_QC = {
    "MOD11": "bits 0-1 = 0, o bits 0-1 = 1 con error de LST (bits 6-7) <= 2 K",
    "MOD21": "bits 0-1 <= 1 (bueno o nominal)",
}


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--geojson", type=Path,
                    default=VIA_B / "datos" / "sectorizacion" / "hermosillo" / "sectores_completo.geojson")
    ap.add_argument("--salida", type=Path, default=VIA_B / "datos" / "reales" / "export")
    ap.add_argument("--productos", nargs="*", default=list(MO.PRODUCTOS))
    a = ap.parse_args()
    a.salida.mkdir(parents=True, exist_ok=True)

    geo = json.loads(a.geojson.read_text(encoding="utf-8"))
    poligonos = [(f["properties"]["id"], f["properties"]["tipo"], shape(f["geometry"]), f["properties"]) for f in geo["features"]]
    area_px = MO.area_pixel_m2()
    pesos = {pid: MO.pesos(g) for pid, _, g, _ in poligonos}
    print(f"Polígonos: {len(poligonos)}. Ventana {MO.TILE} filas {MO.F0}-{MO.F1}, columnas {MO.C0}-{MO.C1}.")

    filas, resumen_qc, incompletos, ids_usados = [], {}, {}, {}
    for prod in a.productos:
        col, _, b_lst, b_qc, alg, sat, paso, desde, hasta = MO.PRODUCTOS[prod]
        qc_prod = {"con_valor": 0, "descartadas": 0}
        for anio in range(P.ANIO_INICIO, P.ANIO_FIN + 1):
            t = MO.temporada(prod, anio) if desde <= anio <= hasta else None
            if t is not None:
                ids_usados.setdefault(prod, []).extend(t["ids"])
                if not t["completa"]:
                    incompletos.setdefault(prod, []).append({"anio": anio, "compuestos": t["compuestos"], "ultimo": t["fechas"][-1]})
            for pid, tipo, _, _ in poligonos:
                fila = {"poligono": pid, "tipo": tipo, "producto": prod, "algoritmo": alg, "satelite": sat, "paso": paso,
                        "anio": anio, "lst_k": "", "pix_validos": 0, "pix_total": 0, "obs_media": 0, "celdas_con_dato": 0,
                        "celdas_tocadas": len(pesos[pid]), "n_imagenes": 0, "obs_con_valor": 0, "obs_descartadas_qc": 0,
                        "compuestos_catalogo": 0, "temporada_completa": 0}
                lista = pesos[pid]
                fila["pix_total"] = round(sum(w for *_, w in lista) / area_px, 3)
                if t is not None:
                    fila["compuestos_catalogo"] = fila["n_imagenes"] = t["compuestos"]
                    fila["temporada_completa"] = int(t["completa"])
                    con = int(sum(t["n_con_valor"][f, c] for f, c, _ in lista))
                    desc = int(sum(t["n_descartadas"][f, c] for f, c, _ in lista))
                    fila["obs_con_valor"], fila["obs_descartadas_qc"] = con, desc
                    qc_prod["con_valor"] += con; qc_prod["descartadas"] += desc
                    if t["completa"]:
                        ok = [(t["media_k"][f, c], w, t["n_validas"][f, c]) for f, c, w in lista if t["n_validas"][f, c] > 0]
                        if ok:
                            v, w, n = map(np.array, zip(*ok))
                            fila["lst_k"] = round(float(np.average(v, weights=w)), 4)
                            fila["pix_validos"] = round(float(w.sum()) / area_px, 3)
                            fila["obs_media"] = round(float(np.average(n, weights=w)), 3)
                            fila["celdas_con_dato"] = len(ok)
                filas.append(fila)
            print(f"  {prod} {anio}: {t['compuestos'] if t else 0} compuestos"
                  f"{'' if t is None or t['completa'] else ' (temporada incompleta en el catálogo)'}", flush=True)
        resumen_qc[prod] = {**qc_prod, "fraccion_descartada": round(qc_prod["descartadas"] / qc_prod["con_valor"], 4)
                            if qc_prod["con_valor"] else None, "filtro": FILTRO_QC[alg]}

    with open(a.salida / "suncity_lst.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(filas[0])); w.writeheader(); w.writerows(filas)

    # NDVI de temporada 2001-2019 (MOD13Q1 v061, 250 m) por polígono, y área geodésica
    a0, a1 = P.VARIANTES["primario"]["anios"]
    ndvi = [MO.ndvi_temporada(an) for an in range(a0, a1 + 1)]
    with np.errstate(invalid="ignore"):
        ndvi_medio = np.nanmean([n for n in ndvi if n is not None], 0)
    with open(a.salida / "suncity_extra.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["poligono", "tipo", "poblacion_2020", "ndvi_temporada", "area_km2"])
        for pid, tipo, g, props in poligonos:
            v, _ = MO.media_ponderada(ndvi_medio, MO.pesos(g, 4800))
            w.writerow([pid, tipo, "", round(v, 4) if np.isfinite(v) else "", round(area_geodesica_km2(g), 3)])

    (a.salida / "origen.json").write_text(json.dumps({
        "fuente": "Productos MODIS v061 originales de NASA LP DAAC (MOD11A2, MYD11A2, MOD21A2, MYD21A2; NDVI de MOD13Q1), "
                  "COG de Microsoft Planetary Computer (D25)",
        "catalogo": "https://planetarycomputer.microsoft.com/api/stac/v1",
        "colecciones": sorted({MO.PRODUCTOS[p][0] for p in a.productos} | {"modis-13Q1-061"}),
        "tile": MO.TILE, "ventana_1km": [MO.F0, MO.F1, MO.C0, MO.C1], "escala_lst": 0.02,
        "filtro_qc": FILTRO_QC, "qc_por_producto": resumen_qc,
        "temporadas_incompletas": incompletos,
        "items_por_producto": {p: len(v) for p, v in ids_usados.items()},
        "ponderacion": "área exacta píxel ∩ polígono en la proyección sinusoidal de MODIS (de área igual); pix_* en píxeles equivalentes",
        "temporada_meses": [P.MES_INICIO, P.MES_FIN], "anios": [P.ANIO_INICIO, P.ANIO_FIN],
        "geojson": str(a.geojson.resolve().relative_to(VIA_B.parent)).replace("\\", "/"),
        "generado": date.today().isoformat(),
        "limites": ["sin población de GPW (se usa la del Censo 2020 del GeoJSON)", "sin Yale"],
    }, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"Listo: {len(filas)} filas en {a.salida / 'suncity_lst.csv'}")
    for p, r in resumen_qc.items():
        print(f"  QC {p}: {r['descartadas']} de {r['con_valor']} observaciones descartadas ({r['fraccion_descartada']})")
    for p, l in incompletos.items():
        print(f"  {p}: temporadas incompletas en el catálogo: {[x['anio'] for x in l]}")


if __name__ == "__main__":
    main()
