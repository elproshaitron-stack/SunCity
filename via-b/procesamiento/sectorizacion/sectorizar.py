"""Pasos 2 a 5, 8 y 9 del pipeline: construye los sectores analíticos a partir de las AGEB urbanas de INEGI.

    python via-b/procesamiento/sectorizacion/sectorizar.py [--ciudad hermosillo] [--salida CARPETA]

Los sectores son SECTORES ANALÍTICOS DE SUNCITY, no divisiones administrativas oficiales. Se forman
agrupando AGEB urbanas completas y contiguas (ninguna AGEB se parte), con esta regla (decisión D22):

  1. Validación: cada AGEB debe ser Polygon o MultiPolygon válido; las inválidas se reparan con
     make_valid y se registran. Se revisan traslapes y huecos entre AGEB.
  2. Normalización: de WGS84 (EPSG:4326, como llega del servicio de INEGI) a UTM de la ciudad.
  3. Filtrado territorial: solo las AGEB urbanas de la localidad urbana principal (Hermosillo, 0001).
     Su unión es la mancha urbana analizada, que no es el municipio ni el centro de población.
  4. Asignación inicial por la posición del punto interior de cada AGEB respecto al centro:
     a menos de `radio_centro_km` y al norte del río, Centro; si no, el rumbo en ocho direcciones.
     El cauce del río es barrera natural: al norte solo hay regiones del norte, el este y el oeste,
     y al sur solo Suroeste, Sur y Sureste.
  5. Contigüidad: un pedazo de sector separado del resto se une al sector vecino con el que comparte
     más borde. Las AGEB aisladas de toda la mancha se quedan con su rumbo.
  6. Ajuste a vialidades: una AGEB en el borde puede pasar al sector vecino si su rumbo cae a menos
     de `tolerancia_rumbo_grados` de esa dirección (o del anillo del Centro), si eso no rompe la
     contigüidad y si acorta el borde entre sectores que NO corre sobre una vialidad estructurante
     o el río (a menos de `tolerancia_vialidad_m`). Así los límites siguen calles principales cuando
     la geografía lo permite, sin perder el sentido del rumbo.
  7. Representatividad: un sector con menos de `area_min_km2` o menos de `celdas_min` celdas de
     MODIS se une al vecino con el que comparte más borde. Ninguna región se fuerza a existir.
  8. Validación topológica de la partición: geometrías válidas, sin traslapes, y la unión de los
     sectores igual a la mancha urbana.
  9. Exportación: geometría completa (para el cálculo) y simplificada con coverage_simplify, que
     conserva los bordes compartidos (para el mapa), más la tabla AGEB-sector y los metadatos.
"""
import argparse
import csv
import json
import math
import sys
from collections import defaultdict
from datetime import date
from pathlib import Path

import shapely
from shapely.geometry import LineString, MultiLineString, Point, mapping, shape
from shapely.ops import linemerge, polylabel
from shapely.strtree import STRtree

AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(AQUI))
from comun import RAIZ, area_geodesica_km2, cargar_ciudad, carpeta_fuentes, carpeta_salida, leer_geojson, transformadores  # noqa: E402
from celdas import area_celda_km2  # noqa: E402

NOMBRES = {"C": "Centro", "N": "Norte", "NE": "Noreste", "E": "Este", "SE": "Sureste",
           "S": "Sur", "SO": "Suroeste", "O": "Oeste", "NO": "Noroeste"}
RUMBO = {"N": 0, "NE": 45, "E": 90, "SE": 135, "S": 180, "SO": 225, "O": 270, "NO": 315}
ORDEN = ["C", "N", "NE", "E", "SE", "S", "SO", "O", "NO"]
OCTANTES = ["N", "NE", "E", "SE", "S", "SO", "O", "NO"]


def dif_angular(a, b):
    return abs((a - b + 180) % 360 - 180)


def rumbo(dx, dy):
    return math.degrees(math.atan2(dx, dy)) % 360


def lado_del_rio(p, rio):
    """'norte' o 'sur' según la posición del punto respecto al cauce, en la vertical del punto."""
    minx, miny, maxx, maxy = rio.bounds
    vertical = LineString([(p.x, miny - 1e5), (p.x, maxy + 1e5)])
    cruces = rio.intersection(vertical)
    ys = [g.y for g in getattr(cruces, "geoms", [cruces]) if not g.is_empty and g.geom_type == "Point"]
    if not ys:  # fuera del tramo cartografiado: el punto del cauce más cercano
        ys = [shapely.ops.nearest_points(rio, p)[0].y]
    y = sorted(ys, key=lambda v: abs(v - p.y))[0]
    return "norte" if p.y > y else "sur"


def permitida(region, lado, cfg):
    return region == "C" and lado == "norte" or region in cfg["regiones_permitidas"][f"{lado}_del_rio"]


def octante_permitido(b, lado, dx, cfg):
    o = OCTANTES[int(((b + 22.5) % 360) // 45)]
    if permitida(o, lado, cfg):
        return o
    if lado == "norte":
        return {"SE": "E", "SO": "O"}.get(o, "E" if dx >= 0 else "O")
    return {"NE": "SE", "E": "SE", "NO": "SO", "O": "SO"}.get(o, "SE" if dx >= 0 else "SO")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--ciudad", default="hermosillo")
    ap.add_argument("--salida", type=Path, help="carpeta de salida (por omisión via-b/datos/sectorizacion/<ciudad>/)")
    a = ap.parse_args()
    cfg = cargar_ciudad(a.ciudad)
    fuentes, salida = carpeta_fuentes(cfg), a.salida or carpeta_salida(cfg)
    salida.mkdir(parents=True, exist_ok=True)
    a_utm, a_geo = transformadores(cfg)
    reporte = {"reparadas": [], "avisos": []}

    # ── 1-3. Validación, normalización y filtrado territorial ──
    crudo = leer_geojson(fuentes / "inegi_agebu.geojson")
    c = cfg["inegi"]
    agebs = []
    for f in crudo["features"]:
        p = f["properties"]
        if (p["cve_ent"], p["cve_mun"], p["cve_loc"]) != (c["entidad"], c["municipio"], c["localidad"]):
            continue
        g = shape(f["geometry"])
        if g.geom_type not in ("Polygon", "MultiPolygon"):
            raise SystemExit(f"AGEB {p['cvegeo']}: geometría {g.geom_type}")
        if not g.is_valid:
            reporte["reparadas"].append({"cvegeo": p["cvegeo"], "motivo": shapely.is_valid_reason(g)})
            g = shapely.make_valid(g)
        pob = p.get("pob_total")
        agebs.append({"cvegeo": p["cvegeo"], "cve_ageb": p["cve_ageb"], "geo": g, "utm": a_utm(g),
                      "poblacion": int(pob) if str(pob).isdigit() else None,
                      "viviendas": int(p["total_viviendas_habitadas"]) if str(p.get("total_viviendas_habitadas")).isdigit() else None})
    agebs.sort(key=lambda x: x["cvegeo"])
    n = len(agebs)
    if len(set(x["cvegeo"] for x in agebs)) != n:
        raise SystemExit("Claves de AGEB repetidas")
    print(f"AGEB urbanas de la localidad: {n}")

    geoms = [x["utm"] for x in agebs]
    arbol = STRtree(geoms)
    pares = arbol.query(geoms, predicate="intersects")
    vecinos = defaultdict(dict)
    traslape_total = 0.0
    for i, j in zip(*pares):
        if i >= j:
            continue
        inter = geoms[i].intersection(geoms[j])
        traslape_total += inter.area if inter.geom_type in ("Polygon", "MultiPolygon", "GeometryCollection") else 0
        frontera = geoms[i].boundary.intersection(geoms[j].boundary)
        largo = frontera.length
        if largo > 1.0:
            vecinos[i][j] = vecinos[j][i] = {"largo": largo, "frontera": frontera}
    mancha_utm = shapely.union_all(geoms)
    huecos = [h for p in getattr(mancha_utm, "geoms", [mancha_utm]) for h in p.interiors]
    reporte["topologia_agebs"] = {
        "traslape_entre_agebs_m2": round(traslape_total, 1),
        "huecos_interiores": len(huecos),
        "huecos_menores_a_1000_m2": sum(1 for h in huecos if shapely.Polygon(h).area < 1000),
        "partes_de_la_mancha": len(getattr(mancha_utm, "geoms", [mancha_utm])),
    }

    # ── Barreras: río y vialidades estructurantes (OpenStreetMap) ──
    barreras = leer_geojson(fuentes / "osm_barreras.geojson")["features"]
    lineas_rio = [a_utm(shape(f["geometry"])) for f in barreras
                  if f["properties"]["clase"] == "rio" and f["properties"]["name"] in cfg["rio"]["nombres"]]
    if not lineas_rio:
        raise SystemExit("No se encontró el cauce del río en osm_barreras.geojson")
    rio = linemerge(MultiLineString(lineas_rio)) if len(lineas_rio) > 1 else lineas_rio[0]
    vialidades = [a_utm(shape(f["geometry"])) for f in barreras if f["properties"]["clase"] == "vialidad"]
    estructura = shapely.union_all(vialidades + [rio]).buffer(cfg["tolerancia_vialidad_m"])
    for i, vs in vecinos.items():
        for j, v in vs.items():
            if "en_vialidad" not in v:
                v["en_vialidad"] = v["frontera"].intersection(estructura).length
                v["costo"] = v["largo"] - v["en_vialidad"]

    # ── 4. Asignación inicial ──
    centro = Point(*a_utm(Point(cfg["centro"]["lon"], cfg["centro"]["lat"])).coords[0])
    r_centro = cfg["radio_centro_km"] * 1000
    for x in agebs:
        p = x["utm"].point_on_surface()
        dx, dy = p.x - centro.x, p.y - centro.y
        x.update(punto=p, dx=dx, dy=dy, dist=math.hypot(dx, dy), rumbo=rumbo(dx, dy), lado=lado_del_rio(p, rio))
        x["region"] = "C" if x["dist"] <= r_centro and x["lado"] == "norte" else octante_permitido(x["rumbo"], x["lado"], dx, cfg)
        x["inicial"] = x["region"]

    def opciones(x):
        """Regiones a las que puede pertenecer la AGEB según su rumbo, su distancia y su lado del río."""
        tol = cfg["tolerancia_rumbo_grados"]
        ops = {x["inicial"]}
        if x["lado"] == "norte" and x["dist"] <= r_centro * 1.25:
            ops.add("C")
        if x["dist"] >= r_centro * 0.75 or x["lado"] == "sur":
            for o in OCTANTES:
                if permitida(o, x["lado"], cfg) and dif_angular(x["rumbo"], RUMBO[o]) <= 22.5 + tol:
                    ops.add(o)
        return ops

    def componentes(miembros):
        miembros, vistos, comps = set(miembros), set(), []
        for m in sorted(miembros):
            if m in vistos:
                continue
            pila, comp = [m], []
            vistos.add(m)
            while pila:
                k = pila.pop()
                comp.append(k)
                for v in vecinos[k]:
                    if v in miembros and v not in vistos:
                        vistos.add(v)
                        pila.append(v)
            comps.append(comp)
        return comps

    def por_region():
        d = defaultdict(list)
        for i, x in enumerate(agebs):
            d[x["region"]].append(i)
        return d

    # ── 5. Contigüidad ──
    def reparar_contiguidad():
        cambios = 0
        for _ in range(10):
            hubo = False
            for reg, miembros in sorted(por_region().items()):
                comps = sorted(componentes(miembros), key=lambda cc: -sum(agebs[k]["utm"].area for k in cc))
                for comp in comps[1:]:
                    frontera = defaultdict(float)
                    for k in comp:
                        for v, e in vecinos[k].items():
                            if agebs[v]["region"] != reg:
                                frontera[agebs[v]["region"]] += e["largo"]
                    if frontera:
                        destino = max(sorted(frontera), key=frontera.get)
                        for k in comp:
                            agebs[k]["region"] = destino
                        cambios += len(comp)
                        hubo = True
            if not hubo:
                break
        return cambios

    reporte["reasignadas_por_contiguidad"] = reparar_contiguidad()

    def costo_total():
        return sum(e["costo"] for i, vs in vecinos.items() for j, e in vs.items()
                   if i < j and agebs[i]["region"] != agebs[j]["region"])

    def largo_entre_sectores():
        return sum(e["largo"] for i, vs in vecinos.items() for j, e in vs.items()
                   if i < j and agebs[i]["region"] != agebs[j]["region"])

    # ── 6. Ajuste de bordes hacia vialidades estructurantes ──
    costo_antes, largo_antes = costo_total(), largo_entre_sectores()
    movidas = 0
    for _ in range(50):
        mejoras = 0
        for i, x in enumerate(agebs):
            origen = x["region"]
            vecinas = {agebs[v]["region"] for v in vecinos[i]} - {origen}
            for destino in sorted(vecinas & opciones(x)):
                delta = sum((e["costo"] if agebs[v]["region"] != destino else 0)
                            - (e["costo"] if agebs[v]["region"] != origen else 0) for v, e in vecinos[i].items())
                if delta >= -1.0:
                    continue
                resto = [k for k in por_region()[origen] if k != i]
                if not resto or len(componentes(resto)) > len(componentes(resto + [i])):
                    continue
                x["region"] = destino
                movidas += 1
                mejoras += 1
                break
        if not mejoras:
            break
    reporte["ajuste_vialidades"] = {
        "agebs_movidas": movidas,
        "borde_entre_sectores_km": [round(largo_antes / 1000, 2), round(largo_entre_sectores() / 1000, 2)],
        "borde_fuera_de_vialidad_km": [round(costo_antes / 1000, 2), round(costo_total() / 1000, 2)],
    }

    # ── 7. Representatividad: área y celdas de MODIS ──
    celda = area_celda_km2(cfg["centro"]["lat"])
    fusiones = []
    while True:
        regiones = por_region()
        areas = {r: sum(area_geodesica_km2(agebs[k]["geo"]) for k in ms) for r, ms in regiones.items()}
        chicas = sorted((r for r in regiones if areas[r] < cfg["area_min_km2"] or areas[r] / celda < cfg["celdas_min"]),
                        key=areas.get)
        if not chicas:
            break
        r = chicas[0]
        frontera = defaultdict(float)
        for k in regiones[r]:
            for v, e in vecinos[k].items():
                if agebs[v]["region"] != r:
                    frontera[agebs[v]["region"]] += e["largo"]
        if not frontera:
            reporte["avisos"].append(f"{r}: {areas[r]:.1f} km², sin vecinos para unirse")
            break
        destino = max(sorted(frontera), key=frontera.get)
        fusiones.append({"region": r, "area_km2": round(areas[r], 2), "se_une_a": destino})
        for k in regiones[r]:
            agebs[k]["region"] = destino
    reporte["fusiones_por_tamano"] = fusiones

    # ── 8. Disolución y validación topológica ──
    lugares = [(f["properties"]["name"], f["properties"]["place"], a_utm(shape(f["geometry"])))
               for f in leer_geojson(fuentes / "osm_lugares.geojson")["features"]]
    prefijo = cfg["prefijo_id"]
    sectores = []
    for r in [r for r in ORDEN if r in por_region()]:
        ms = por_region()[r]
        g_utm = shapely.make_valid(shapely.union_all([agebs[k]["utm"] for k in ms]))
        g_utm = shapely.union_all([p for p in getattr(g_utm, "geoms", [g_utm]) if p.geom_type in ("Polygon", "MultiPolygon")])
        pobs = [agebs[k]["poblacion"] for k in ms]
        sectores.append({"region": r, "id": f"{prefijo}-{r}", "utm": g_utm, "miembros": ms,
                         "poblacion": sum(p for p in pobs if p is not None),
                         "agebs_sin_poblacion": sum(1 for p in pobs if p is None),
                         "colonias": sorted({nm for nm, _, pt in lugares if g_utm.covers(pt)})})
    union = shapely.union_all([s["utm"] for s in sectores])
    traslapes = []
    for i in range(len(sectores)):
        for j in range(i + 1, len(sectores)):
            ar = sectores[i]["utm"].intersection(sectores[j]["utm"]).area
            if ar > 1.0:
                traslapes.append({"sectores": [sectores[i]["id"], sectores[j]["id"]], "m2": round(ar, 1)})
    reporte["topologia_sectores"] = {
        "validos": all(s["utm"].is_valid for s in sectores),
        "traslapes_m2_mayores_a_1": traslapes,
        "diferencia_con_la_mancha_m2": round(union.symmetric_difference(mancha_utm).area, 1),
        "coverage_is_valid": bool(shapely.coverage_is_valid([s["utm"] for s in sectores])),
    }
    if not reporte["topologia_sectores"]["validos"] or traslapes:
        raise SystemExit(f"Partición inválida: {reporte['topologia_sectores']}")

    # ── 9. Exportación ──
    simples = shapely.coverage_simplify([s["utm"] for s in sectores], cfg["simplificacion_m"], simplify_boundary=True)
    reporte["topologia_simplificada"] = {
        "tolerancia_m": cfg["simplificacion_m"],
        "validos": bool(all(g.is_valid for g in simples)),
        "coverage_is_valid": bool(shapely.coverage_is_valid(list(simples))),
        "vertices": [int(sum(shapely.get_num_coordinates(s["utm"]) for s in sectores)),
                     int(sum(shapely.get_num_coordinates(g) for g in simples))],
    }
    if not reporte["topologia_simplificada"]["validos"]:
        raise SystemExit("La simplificación produjo geometrías inválidas")

    procedencia = leer_geojson(fuentes / "procedencia.json")
    version_inegi = procedencia["fuentes"]["inegi_agebu.geojson"]["version"]
    fuente_txt = (f"Sector analítico de SunCity: agrupación de AGEB urbanas de INEGI ({version_inegi}); "
                  "barreras de OpenStreetMap. No es una división administrativa oficial")

    def rasgo(s, g_utm, completo):
        g_geo = a_geo(g_utm)
        if not completo:
            g_geo = shapely.set_precision(g_geo, 1e-6)
        mayor = max(getattr(s["utm"], "geoms", [s["utm"]]), key=lambda p: p.area)
        etq = a_geo(polylabel(mayor, tolerance=10))
        area = area_geodesica_km2(a_geo(s["utm"]))
        props = {"id": s["id"], "tipo": "sector", "clase": "sector_analitico", "nombre": NOMBRES[s["region"]],
                 "rumbo": s["region"], "area_km2": round(area, 2), "celdas_modis_equivalentes": round(area / celda, 1),
                 "poblacion_2020": s["poblacion"], "poblacion_fuente": "INEGI, Censo de Población y Vivienda 2020, por AGEB",
                 "n_agebs": len(s["miembros"]), "partes": len(getattr(s["utm"], "geoms", [s["utm"]])),
                 "etiqueta": [round(etq.x, 5), round(etq.y, 5)], "colonias_osm": s["colonias"],
                 "fuente_cartografica": fuente_txt}
        if completo:
            props["agebs"] = [agebs[k]["cvegeo"] for k in sorted(s["miembros"], key=lambda k: agebs[k]["cvegeo"])]
        return {"type": "Feature", "properties": props, "geometry": mapping(g_geo)}

    referencias = [f for f in leer_geojson(RAIZ / cfg["referencias"])["features"] if f["properties"]["tipo"] == "referencia"]
    for f in referencias:
        g = shape(f["geometry"])
        dist = a_utm(g).distance(mancha_utm) / 1000
        if f["properties"].get("clase") == "referencia_desierto_objetiva":  # D27: referencias.py ya trae sus propiedades
            f["properties"]["distancia_a_la_mancha_km"] = round(dist, 2)
            if g.intersects(a_geo(mancha_utm)):
                raise SystemExit(f"La referencia {f['properties']['id']} toca la mancha urbana")
            continue
        f["properties"] = {"id": f["properties"]["id"], "tipo": "referencia", "clase": "referencia_desierto",
                           "nombre": {"RA": "Referencia A", "RB": "Referencia B"}.get(f["properties"]["id"], f["properties"]["id"]),
                           "area_km2": round(area_geodesica_km2(g), 2), "distancia_a_la_mancha_km": round(dist, 2),
                           "fuente_cartografica": "Cuadro esquemático de desierto (D15); se conserva sin cambios"}
        if g.intersects(a_geo(mancha_utm)):
            raise SystemExit(f"La referencia {f['properties']['id']} toca la mancha urbana")

    for nombre, completo, gs in (("sectores_completo.geojson", True, [s["utm"] for s in sectores]),
                                 ("sectores_mapa.geojson", False, list(simples))):
        fc = {"type": "FeatureCollection",
              "metadatos": {"ciudad": cfg["ciudad"], "generado": date.today().isoformat(), "crs": "EPSG:4326",
                            "geometria": "completa, para el cálculo" if completo else
                                         f"simplificada a {cfg['simplificacion_m']} m con coverage_simplify, solo para el mapa",
                            "metodo": "via-b/procesamiento/sectorizacion/sectorizar.py (D22)"},
              "features": [rasgo(s, g, completo) for s, g in zip(sectores, gs)] + referencias}
        (salida / nombre).write_text(json.dumps(fc, ensure_ascii=False, separators=(",", ":") if not completo else None,
                                                indent=None), encoding="utf-8")

    with open(salida / "ageb_sector.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["cvegeo", "cve_ageb", "sector_id", "region_inicial", "lado_del_rio", "distancia_centro_km",
                    "rumbo_grados", "poblacion_2020", "area_km2"])
        for x in agebs:
            w.writerow([x["cvegeo"], x["cve_ageb"], f"{prefijo}-{x['region']}", x["inicial"], x["lado"],
                        round(x["dist"] / 1000, 3), round(x["rumbo"], 1),
                        "" if x["poblacion"] is None else x["poblacion"], round(area_geodesica_km2(x["geo"]), 4)])

    municipio = shape(leer_geojson(fuentes / "inegi_municipio.geojson")["features"][0]["geometry"])
    reporte.update({
        "ciudad": cfg["ciudad"], "generado": date.today().isoformat(), "parametros": cfg,
        "territorio": {"municipio_km2": round(area_geodesica_km2(municipio), 1),
                       "mancha_urbana_km2": round(area_geodesica_km2(a_geo(mancha_utm)), 2),
                       "agebs": n, "poblacion_2020_mancha": sum(x["poblacion"] or 0 for x in agebs),
                       "nota": ("La mancha urbana es la unión de las AGEB urbanas de la localidad 0001. No es el "
                                "municipio ni el centro de población del programa de desarrollo urbano")},
        "celda_modis_km2": round(celda, 4),
        "sectores": [{"id": s["id"], "nombre": NOMBRES[s["region"]], "agebs": len(s["miembros"]),
                      "area_km2": round(area_geodesica_km2(a_geo(s["utm"])), 2),
                      "celdas_modis_equivalentes": round(area_geodesica_km2(a_geo(s["utm"])) / celda, 1),
                      "poblacion_2020": s["poblacion"], "agebs_sin_poblacion": s["agebs_sin_poblacion"],
                      "partes": len(getattr(s["utm"], "geoms", [s["utm"]])),
                      "colonias_osm": len(s["colonias"])} for s in sectores],
        "regiones_evaluadas": ORDEN,
        "regiones_ausentes": [NOMBRES[r] for r in ORDEN if r not in {s["region"] for s in sectores}],
    })
    (salida / "sectorizacion.json").write_text(json.dumps(reporte, ensure_ascii=False, indent=1), encoding="utf-8")
    for s in reporte["sectores"]:
        print(f"  {s['id']:7} {s['nombre']:9} {s['agebs']:4} AGEB {s['area_km2']:7.2f} km² "
              f"{s['celdas_modis_equivalentes']:6.1f} celdas {s['poblacion_2020']:8d} hab. {s['partes']} partes")
    for k in ("topologia_agebs", "reasignadas_por_contiguidad", "ajuste_vialidades", "fusiones_por_tamano",
              "topologia_sectores", "topologia_simplificada", "regiones_ausentes"):
        print(f"  {k}: {reporte[k]}")


if __name__ == "__main__":
    main()
