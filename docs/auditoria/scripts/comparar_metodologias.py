"""Comparación cuantitativa: línea base (GIBS, RA) frente a la metodología nueva (producto original v061, ensamble D27).

    python docs/auditoria/scripts/comparar_metodologias.py      # escribe docs/auditoria/resultados/comparacion_metodologias.json

Lee `via-b/datos/linea_base/2026-12-11_gibs_ra/` y `via-b/datos/reales/`. Imprime tablas en Markdown.
"""
import csv
import json
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[3]
BASE = RAIZ / "via-b/datos/linea_base/2026-12-11_gibs_ra"
NUEVA = RAIZ / "via-b/datos/reales"
NOMBRES = {"HMO-C": "Centro", "HMO-N": "Norte", "HMO-NE": "Noreste", "HMO-SE": "Sureste", "HMO-S": "Sur",
           "HMO-SO": "Suroeste", "HMO-O": "Oeste", "HMO-NO": "Noroeste"}


def num(v):
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def resultados(carpeta):
    out = {}
    for r in csv.DictReader(open(carpeta / "resultados.csv", encoding="utf-8")):
        out[(r["sector_id"], r["variante"])] = {k: num(v) for k, v in r.items() if k not in ("sector_id", "variante")}
    return out


def estado(r):
    """Semáforo D16, igual que via-b/semaforo.js."""
    if not r or r.get("n_anios") in (None, 0):
        return "sin datos"
    if r.get("pendiente_c_decada") is None:
        return "insuficiente"
    if r.get("p_fdr") is None or r["p_fdr"] >= .05:
        return "n.s."
    if r["pendiente_c_decada"] > 0 and r["ic95_inf"] > 0:
        return "aumento"
    if r["pendiente_c_decada"] < 0 and r["ic95_sup"] < 0:
        return "descenso"
    return "n.s."


def props(carpeta):
    g = json.loads((carpeta / "sectores.geojson").read_text(encoding="utf-8"))
    return {f["properties"]["id"]: f["properties"] for f in g["features"]}


def fmt(v, d=2, signo=True):
    return "—" if v is None else (f"{v:+.{d}f}" if signo else f"{v:.{d}f}")


def main():
    rb, rn = resultados(BASE), resultados(NUEVA)
    pb, pn = props(BASE), props(NUEVA)
    origen_n = json.loads((NUEVA / "export/origen.json").read_text(encoding="utf-8"))
    resumen_n = json.loads((NUEVA / "resumen.json").read_text(encoding="utf-8"))
    sectores = list(NOMBRES)
    salida = {"sectores": {}, "variantes": {}, "referencias": {}, "qc": origen_n.get("qc_por_producto"),
              "temporadas_incompletas": origen_n.get("temporadas_incompletas")}
    print("| Sector | Antes: pendiente [IC 95 %] | Antes: p FDR | Antes | Ahora: pendiente [IC 95 %] | Ahora: p FDR | Ahora | "
          "Contra cada referencia | IC con la referencia (bootstrap) | Cobertura antes / ahora | Años | MDE antes / ahora |")
    print("|---|---|---|---|---|---|---|---|---|---|---|---|")
    for s in sectores:
        a, b = rb.get((s, "primario")), rn.get((s, "primario"))
        ir = pn[s].get("incertidumbre_referencia") or {}
        fila = {"antes": a, "ahora": b, "estado_antes": estado(a), "estado_ahora": estado(b),
                "cobertura_antes": pb[s].get("cobertura_media_primario"), "cobertura_ahora": pn[s].get("cobertura_media_primario"),
                "mde_antes": pb[s].get("pendiente_min_detectable_c_decada"), "mde_ahora": pn[s].get("pendiente_min_detectable_c_decada"),
                "incertidumbre_referencia": ir}
        salida["sectores"][s] = fila
        rango = f"{fmt(ir.get('pendiente_min'))} a {fmt(ir.get('pendiente_max'))}" if ir.get("pendiente_min") is not None else "—"
        bt = ir.get("ic95_bootstrap")
        print(f"| {NOMBRES[s]} | {fmt(a['pendiente_c_decada'])} [{fmt(a['ic95_inf'])}, {fmt(a['ic95_sup'])}] | {fmt(a['p_fdr'], 3, False)} | {fila['estado_antes']} "
              f"| {fmt(b['pendiente_c_decada']) if b else '—'} [{fmt(b['ic95_inf']) if b else '—'}, {fmt(b['ic95_sup']) if b else '—'}] "
              f"| {fmt(b['p_fdr'], 3, False) if b else '—'} | {fila['estado_ahora']} | {rango} | {f'{fmt(bt[0])} a {fmt(bt[1])}' if bt else '—'} "
              f"| {fmt(fila['cobertura_antes'], 3, False)} / {fmt(fila['cobertura_ahora'], 3, False)} "
              f"| {int(a['n_anios'])} / {int(b['n_anios']) if b else 0} | {fmt(fila['mde_antes'], 2, False)} / {fmt(fila['mde_ahora'], 2, False)} |")
    print()
    variantes = ["primario", "con_deriva", "aqua", "ref_b", "mod21", "sin_2001_2002"]
    print("| Variante | Antes: aumento / n.s. / sin dato | Ahora: aumento / n.s. / sin dato |")
    print("|---|---|---|")
    for v in variantes:
        conteo = {}
        for nombre, res in (("antes", rb), ("ahora", rn)):
            e = [estado(res.get((s, v))) for s in sectores]
            conteo[nombre] = {"aumento": e.count("aumento"), "descenso": e.count("descenso"), "n.s.": e.count("n.s."),
                              "sin dato": e.count("sin datos") + e.count("insuficiente"),
                              "por_sector": dict(zip(sectores, e))}
        salida["variantes"][v] = conteo
        f = lambda c: f"{c['aumento']} / {c['n.s.'] + c['descenso']} / {c['sin dato']}"  # noqa: E731
        print(f"| {v} | {f(conteo['antes'])} | {f(conteo['ahora'])} |")
    print()
    for pid, p in pn.items():
        if p.get("tipo") == "referencia":
            salida["referencias"][pid] = {k: p.get(k) for k in ("nombre", "area_km2", "distancia_a_la_mancha_km", "elevacion_m",
                                                                  "ndvi_temporada_2001_2019", "ndvi_pendiente_decada", "clase_igbp_nombre",
                                                                  "ensamble", "alterna", "ndvi_temporada")}
    salida["referencias_antes"] = {pid: {"ndvi_auditoria": {"RA": 0.229, "RB": 0.243}[pid]} for pid in ("RA", "RB")}
    salida["avisos_nuevos"] = resumen_n.get("avisos")
    destino = RAIZ / "docs/auditoria/resultados/comparacion_metodologias.json"
    destino.write_text(json.dumps(salida, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"Escrito {destino.relative_to(RAIZ)}")


if __name__ == "__main__":
    main()
