"""¿Son comparables MOD11 y MOD21? (D25, D26). Comprobaciones temporales y espaciales sobre MODIS Terra de noche.

    python via-b/procesamiento/comparar_algoritmos.py     # escribe via-b/datos/reales/comparabilidad_mod11_mod21.json

Usa la misma caché que exportar_pc.py. Comprueba:
  1. Rejilla: misma geotransformación y tamaño en las cabeceras de los COG de las dos colecciones.
  2. Fechas: los mismos compuestos de 8 días en cada año de 2001-2019.
  3. Muestreo: en la mancha y las referencias, qué fracción de píxel-compuestos es válida en ambos, solo en MOD11 o
     solo en MOD21 (los filtros QC y las nubes no tienen por qué coincidir).
  4. Consistencia temporal: por polígono, correlación de las series anuales de los dos algoritmos y tendencia de la
     diferencia MOD21 − MOD11 (si la tiene, los dos algoritmos no envejecen igual).
  5. Sensibilidad: tendencia de sector − referencia principal usando solo píxel-compuestos válidos en ambos.
"""
import json
import math
import sys
from pathlib import Path

import numpy as np
from shapely.geometry import shape

AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parent.parent
sys.path.insert(0, str(RAIZ)); sys.path.insert(0, str(AQUI))
import cog  # noqa: E402
import modis_original as MO  # noqa: E402
import planetario as PL  # noqa: E402
from compartido.tendencia import tendencia  # noqa: E402
from procesar import referencias_de  # noqa: E402

ANIOS = list(range(2001, 2020))
P11, P21 = "MOD11_Terra_noche", "MOD21_Terra_noche"


def cabecera(producto):
    col, pref, banda = MO.PRODUCTOS[producto][:3]
    it = next(it for _, it in MO.compuestos(producto, 2010))
    href = it["assets"][banda]["href"]
    c = cog.Cabecera(href, leer=lambda u, a=None, b=None: cog.pedir(PL.firmar(href), a, b))
    return {"ancho": c.ancho, "alto": c.alto, "origen": c.origen, "escala": c.escala}


def pilas(producto, anio):
    """(fechas, K con NaN donde no pasa QC) de la temporada, desde la caché."""
    col, pref, b_lst, b_qc, alg = MO.PRODUCTOS[producto][:5]
    fechas, capas = [], []
    for f, it in MO.compuestos(producto, anio):
        lst = PL.ventana(it, b_lst, MO.F0, MO.F1, MO.C0, MO.C1).astype(float)
        qc = PL.ventana(it, b_qc, MO.F0, MO.F1, MO.C0, MO.C1).astype(np.int64)
        ok = (lst > 0) & MO.calidad_ok(qc, alg)
        fechas.append(f); capas.append(np.where(ok, lst * .02, np.nan))
    return fechas, np.array(capas)


def serie(pesos, medias):
    out = []
    for m in medias:
        v, cob = MO.media_ponderada(m, pesos)
        out.append(v - 273.15 if cob >= .5 else math.nan)
    return np.array(out)


def main():
    geo = json.loads((RAIZ / "via-b/datos/sectorizacion/hermosillo/sectores_completo.geojson").read_text(encoding="utf-8"))
    pols = {f["properties"]["id"]: shape(f["geometry"]) for f in geo["features"]}
    principal, _ = referencias_de(geo)
    pesos = {k: MO.pesos(g) for k, g in pols.items()}
    zona = np.zeros((MO.F1 - MO.F0, MO.C1 - MO.C0), bool)
    for lista in pesos.values():
        for f, c, _ in lista:
            zona[f, c] = True

    salida = {"rejilla": {P11: cabecera(P11), P21: cabecera(P21)}}
    r11, r21 = salida["rejilla"][P11], salida["rejilla"][P21]
    dif_m = max(abs(x - y) for x, y in zip(r11["origen"] + r11["escala"], r21["origen"] + r21["escala"]))
    salida["rejilla"]["diferencia_max_m"] = round(dif_m, 4)
    salida["rejilla"]["igual"] = r11["ancho"] == r21["ancho"] and r11["alto"] == r21["alto"] and dif_m < 0.01  # redondeo de cabecera
    fechas_dif, ambos, solo11, solo21, ninguno = {}, 0, 0, 0, 0
    med11, med21, medj11, medj21 = [], [], [], []
    for an in ANIOS:
        f11, k11 = pilas(P11, an)
        f21, k21 = pilas(P21, an)
        if f11 != f21:
            fechas_dif[an] = {"solo_mod11": sorted(set(f11) - set(f21)), "solo_mod21": sorted(set(f21) - set(f11))}
        comunes = sorted(set(f11) & set(f21))
        a = k11[[f11.index(f) for f in comunes]]; b = k21[[f21.index(f) for f in comunes]]
        v11, v21 = np.isfinite(a[:, zona]), np.isfinite(b[:, zona])
        ambos += int((v11 & v21).sum()); solo11 += int((v11 & ~v21).sum()); solo21 += int((~v11 & v21).sum())
        ninguno += int((~v11 & ~v21).sum())
        with np.errstate(invalid="ignore"):
            med11.append(np.nanmean(k11, 0)); med21.append(np.nanmean(k21, 0))
            conj = np.isfinite(a) & np.isfinite(b)
            medj11.append(np.nanmean(np.where(conj, a, np.nan), 0)); medj21.append(np.nanmean(np.where(conj, b, np.nan), 0))
    total = ambos + solo11 + solo21 + ninguno
    salida["fechas"] = {"anios_con_compuestos_distintos": fechas_dif, "iguales_en_todos": not fechas_dif}
    salida["muestreo"] = {"pixel_compuestos": total, "validos_en_ambos": round(ambos / total, 4),
                          "solo_mod11": round(solo11 / total, 4), "solo_mod21": round(solo21 / total, 4),
                          "en_ninguno": round(ninguno / total, 4)}
    clim11 = np.nanmean(med11, 0)[zona]; clim21 = np.nanmean(med21, 0)[zona]
    ok = np.isfinite(clim11) & np.isfinite(clim21)
    salida["espacial"] = {"pixeles": int(ok.sum()),
                          "r_climatologia_2001_2019": round(float(np.corrcoef(clim11[ok], clim21[ok])[0, 1]), 4),
                          "desfase_medio_mod21_menos_mod11_k": round(float(np.mean(clim21[ok] - clim11[ok])), 3),
                          "desfase_p5_p95_k": [round(float(np.percentile(clim21[ok] - clim11[ok], q)), 3) for q in (5, 95)]}
    poligonos, sensibilidad = {}, {}
    ref = {}
    for nombre, (m11, m21) in (("todos", (med11, med21)), ("conjuntos", (medj11, medj21))):
        s11 = {k: serie(pesos[k], m11) for k in pols}; s21 = {k: serie(pesos[k], m21) for k in pols}
        r11 = np.array([np.mean([s11[m][i] for m in principal]) if all(np.isfinite(s11[m][i]) for m in principal) else np.nan for i in range(len(ANIOS))])
        r21 = np.array([np.mean([s21[m][i] for m in principal]) if all(np.isfinite(s21[m][i]) for m in principal) else np.nan for i in range(len(ANIOS))])
        ref[nombre] = (s11, s21, r11, r21)
    s11, s21, _, _ = ref["todos"]
    for k in pols:
        ok = np.isfinite(s11[k]) & np.isfinite(s21[k])
        dif = tendencia(ANIOS, s21[k] - s11[k], min_anios=15)
        poligonos[k] = {"r_anual": round(float(np.corrcoef(s11[k][ok], s21[k][ok])[0, 1]), 3) if ok.sum() > 2 else None,
                        "desfase_medio_c": round(float(np.mean(s21[k][ok] - s11[k][ok])), 3) if ok.any() else None,
                        "tendencia_diferencia_c_decada": round(float(dif["pendiente_c_decada"]), 3),
                        "ic95": [round(float(dif["ic95_inf"]), 3), round(float(dif["ic95_sup"]), 3)], "p": round(float(dif["p"]), 4)}
    sectores = [f["properties"]["id"] for f in geo["features"] if f["properties"]["tipo"] == "sector"]
    for k in sectores:
        fila = {}
        for nombre in ("todos", "conjuntos"):
            a11, a21, r11, r21 = ref[nombre]
            for alg, s, r in (("MOD11", a11[k], r11), ("MOD21", a21[k], r21)):
                t = tendencia(ANIOS, s - r, min_anios=15)
                fila[f"{alg}_{nombre}"] = {"pendiente": round(float(t["pendiente_c_decada"]), 3),
                                           "ic95": [round(float(t["ic95_inf"]), 3), round(float(t["ic95_sup"]), 3)], "p": round(float(t["p"]), 4)}
        sensibilidad[k] = fila
    salida["por_poligono"] = poligonos
    salida["sensibilidad_sector_menos_referencia"] = sensibilidad
    salida["nota"] = ("'todos': cada algoritmo con sus propias observaciones válidas (como el cálculo publicado); 'conjuntos': solo "
                      "píxel-compuestos válidos en los dos, para separar la diferencia de algoritmo de la diferencia de muestreo")
    destino = RAIZ / "via-b/datos/reales/comparabilidad_mod11_mod21.json"
    destino.write_text(json.dumps(salida, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps({k: v for k, v in salida.items() if k not in ("por_poligono", "sensibilidad_sector_menos_referencia")}, ensure_ascii=False, indent=1))
    for k, v in poligonos.items():
        print(f"  {k:8s} r {v['r_anual']}  desfase {v['desfase_medio_c']:+.2f} °C  tendencia MOD21−MOD11 {v['tendencia_diferencia_c_decada']:+.3f} "
              f"[{v['ic95'][0]:+.3f}, {v['ic95'][1]:+.3f}] p {v['p']}")
    for k, f in sensibilidad.items():
        print(f"  {k:8s} " + "  ".join(f"{n}: {v['pendiente']:+.2f} [{v['ic95'][0]:+.2f},{v['ic95'][1]:+.2f}]" for n, v in f.items()))


if __name__ == "__main__":
    main()
