"""Pruebas del pipeline de sectorización (unitarias, geoespaciales y de integración con el export).

    python via-b/procesamiento/sectorizacion/probar_sectorizacion.py

Unitarias: la ponderación por área de celdas.py con polígonos sintéticos de geometría conocida.
Geoespaciales: la partición guardada en via-b/datos/sectorizacion/hermosillo/ (validez, traslapes,
cobertura de la mancha, una sola asignación por AGEB, tamaño mínimo, etiquetas dentro).
Referencias (D27): bloques de desierto fuera de la mancha que cumplen los criterios congelados.
Integración: el export del producto original (D25) usa los mismos polígonos y los pesos suman el área de cada uno.
Reproducibilidad: volver a correr sectorizar.py da las mismas geometrías y la misma asignación.
"""
import csv
import json
import subprocess
import sys
from pathlib import Path

import shapely
from shapely.geometry import Point, box, shape

AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(AQUI))
from celdas import area_celda_km2, celda, celdas_ponderadas, gx_de, gy_de  # noqa: E402
from comun import area_geodesica_km2, cargar_ciudad, carpeta_fuentes, carpeta_salida  # noqa: E402

CFG = cargar_ciudad("hermosillo")
SALIDA = carpeta_salida(CFG)
EXPORT = AQUI.parent.parent / "datos" / "reales" / "export"
fallas = []


def prueba(nombre):
    def deco(fn):
        try:
            detalle = fn()
            print(f"PASA  {nombre}{f': {detalle}' if detalle else ''}")
        except AssertionError as e:
            fallas.append(nombre)
            print(f"FALLA {nombre}: {e}")
        return fn
    return deco


def leer(nombre):
    return json.loads((SALIDA / nombre).read_text(encoding="utf-8"))


# ── Unitarias: celdas.py ──
@prueba("una celda completa pesa su propia área")
def _():
    gx, gy = int(gx_de(-110.95)), int(gy_de(29.07))
    c = celda(gx, gy)
    r = celdas_ponderadas(c)
    assert len(r) == 1, f"{len(r)} celdas"
    assert abs(r[0][4] - r[0][5]) / r[0][5] < 1e-9, r[0]
    return f"{r[0][4]:.4f} km²"


@prueba("cuatro cuartos de celda: pesos iguales y suma igual al área")
def _():
    gx, gy = int(gx_de(-110.95)), int(gy_de(29.07))
    c1, c2 = celda(gx, gy), celda(gx + 1, gy + 1)
    centro = ((c1.bounds[0] + c1.bounds[2]) / 2, (c1.bounds[1] + c1.bounds[3]) / 2)
    otro = ((c2.bounds[0] + c2.bounds[2]) / 2, (c2.bounds[1] + c2.bounds[3]) / 2)
    g = box(centro[0], otro[1], otro[0], centro[1])
    r = celdas_ponderadas(g)
    assert len(r) == 4, f"{len(r)} celdas"
    pesos = [x[4] for x in r]
    assert max(pesos) / min(pesos) < 1.001, pesos
    assert abs(sum(pesos) - area_geodesica_km2(g)) < 1e-9


@prueba("polígono irregular con hueco: la suma de pesos es su área geodésica")
def _():
    g = Point(-110.96, 29.08).buffer(0.03, quad_segs=32).difference(Point(-110.955, 29.08).buffer(0.008))
    r = celdas_ponderadas(g)
    assert abs(sum(x[4] for x in r) - area_geodesica_km2(g)) / area_geodesica_km2(g) < 1e-9
    assert all(0 < x[4] <= x[5] * (1 + 1e-9) for x in r)
    return f"{len(r)} celdas, {area_geodesica_km2(g):.2f} km²"


@prueba("la celda del nivel 7 mide unos 1.07 km de lado en Hermosillo")
def _():
    a = area_celda_km2(29.07)
    assert 1.10 < a < 1.18, a
    return f"{a:.4f} km²"


# ── Geoespaciales: la partición guardada ──
completo, mapa = leer("sectores_completo.geojson"), leer("sectores_mapa.geojson")
sectores = [f for f in completo["features"] if f["properties"]["tipo"] == "sector"]
sectores_mapa = [f for f in mapa["features"] if f["properties"]["tipo"] == "sector"]
geoms = [shape(f["geometry"]) for f in sectores]


@prueba("no quedan rectángulos: ningún sector es un cuadro")
def _():
    for f, g in zip(sectores, geoms):
        assert g.area / g.envelope.area < 0.9, f"{f['properties']['id']} llena el {g.area / g.envelope.area:.0%} de su caja"
        assert shapely.get_num_coordinates(g) > 20, f["properties"]["id"]


@prueba("geometrías Polygon o MultiPolygon válidas, identificadores únicos y estables")
def _():
    ids = [f["properties"]["id"] for f in sectores]
    assert len(set(ids)) == len(ids)
    assert all(i.startswith(CFG["prefijo_id"] + "-") for i in ids), ids
    for f, g in zip(sectores + sectores_mapa, geoms + [shape(x["geometry"]) for x in sectores_mapa]):
        assert g.geom_type in ("Polygon", "MultiPolygon") and g.is_valid, f["properties"]["id"]
    return ", ".join(ids)


@prueba("partición: sin traslapes y unión igual a la mancha urbana de INEGI")
def _():
    from comun import transformadores
    a_utm, _ = transformadores(CFG)
    utm = [a_utm(g) for g in geoms]
    for i in range(len(utm)):
        for j in range(i + 1, len(utm)):
            assert utm[i].intersection(utm[j]).area < 1.0, (sectores[i]["properties"]["id"], sectores[j]["properties"]["id"])
    agebs = json.loads((carpeta_fuentes(CFG) / "inegi_agebu.geojson").read_text(encoding="utf-8"))["features"]
    mancha = shapely.union_all([a_utm(shape(f["geometry"])) for f in agebs])
    dif = shapely.union_all(utm).symmetric_difference(mancha).area
    assert dif < 1.0, f"{dif:.1f} m²"
    assert shapely.coverage_is_valid(utm)
    return f"diferencia {dif:.2f} m²"


@prueba("la versión del mapa también es una partición válida")
def _():
    from comun import transformadores
    a_utm, _ = transformadores(CFG)
    utm = [a_utm(shape(f["geometry"])) for f in sectores_mapa]
    traslape = sum(utm[i].intersection(utm[j]).area for i in range(len(utm)) for j in range(i + 1, len(utm)))
    assert traslape < 50.0, f"{traslape:.1f} m²"
    for f, g in zip(sectores_mapa, geoms):
        a, b = area_geodesica_km2(shape(f["geometry"])), area_geodesica_km2(g)
        assert abs(a - b) / b < 0.01, (f["properties"]["id"], a, b)
    return f"traslape total {traslape:.1f} m² tras redondear a 6 decimales"


@prueba("cada AGEB está en un solo sector y ninguna se parte")
def _():
    filas = list(csv.DictReader(open(SALIDA / "ageb_sector.csv", encoding="utf-8")))
    claves = [r["cvegeo"] for r in filas]
    assert len(claves) == len(set(claves))
    por_sector = {f["properties"]["id"]: set(f["properties"]["agebs"]) for f in sectores}
    assert sum(len(v) for v in por_sector.values()) == len(claves)
    for r in filas:
        assert r["cvegeo"] in por_sector[r["sector_id"]], r["cvegeo"]
    return f"{len(claves)} AGEB"


@prueba("representatividad: cada sector con 9 km² o más y 9 celdas de MODIS o más")
def _():
    for f, g in zip(sectores, geoms):
        a = area_geodesica_km2(g)
        assert a >= CFG["area_min_km2"], (f["properties"]["id"], a)
        assert a / area_celda_km2(CFG["centro"]["lat"]) >= CFG["celdas_min"], f["properties"]["id"]
        assert abs(f["properties"]["area_km2"] - a) < 0.01


@prueba("el río separa: ningún sector del sur tiene AGEB al norte del cauce ni al revés")
def _():
    filas = list(csv.DictReader(open(SALIDA / "ageb_sector.csv", encoding="utf-8")))
    norte = {f"{CFG['prefijo_id']}-{r}" for r in CFG["regiones_permitidas"]["norte_del_rio"] + ["C"]}
    malas = [r["cvegeo"] for r in filas if (r["sector_id"] in norte) != (r["lado_del_rio"] == "norte")]
    assert not malas, malas[:5]


@prueba("etiquetas dentro de su polígono")
def _():
    for f, g in zip(sectores_mapa, [shape(x["geometry"]) for x in sectores_mapa]):
        assert g.contains(Point(f["properties"]["etiqueta"])), f["properties"]["id"]


@prueba("referencias de desierto objetivas (D27): fuera de la mancha y con los criterios congelados")
def _():
    K = CFG["referencias_objetivas"]
    refs = [f for f in completo["features"] if f["properties"]["tipo"] == "referencia"]
    assert refs, "no hay referencias"
    union = shapely.union_all(geoms)
    for f in refs:
        p = f["properties"]
        assert p["clase"] == "referencia_desierto_objetiva", p["id"]
        assert not shape(f["geometry"]).intersects(union), p["id"]
        assert p["pixeles_modis"] >= K["pixeles_min_bloque"], p["id"]
        assert p["ndvi_temporada_2001_2019"] < K["ndvi_max"], (p["id"], p["ndvi_temporada_2001_2019"])
        assert abs(p["ndvi_pendiente_decada"]) < K["ndvi_pendiente_max_decada"], p["id"]
        assert p["clase_igbp"] in K["clases_igbp"], p["id"]
        assert p["anios_lst_min"] >= K["anios_lst_min"], p["id"]
        # el centro de cada píxel está a 5 km o más; el borde del bloque, a medio píxel menos
        assert K["distancia_km"][0] - 0.7 <= p["distancia_a_la_mancha_km"] <= K["distancia_km"][1], p["id"]
        assert p["ensamble"] is True, p["id"]
    alternas = [f["properties"]["id"] for f in refs if f["properties"]["alterna"]]
    # D27: la alterna es el bloque más cercano, y no hay alterna si solo hay un bloque
    assert len(alternas) == (1 if len(refs) > 1 else 0), alternas
    if len(refs) > 1:
        cercana = min(refs, key=lambda f: f["properties"]["distancia_a_la_mancha_km"])["properties"]["id"]
        assert alternas == [cercana], (alternas, cercana)
    return ", ".join(f"{f['properties']['id']} a {f['properties']['distancia_a_la_mancha_km']} km" for f in refs)


# ── Integración con el export del producto original (D25) ──
@prueba("el export usa estos polígonos y sus pesos suman el área de cada polígono")
def _():
    sys.path.insert(0, str(AQUI.parent))
    import planetario
    origen = json.loads((EXPORT / "origen.json").read_text(encoding="utf-8"))
    assert origen["geojson"].endswith("sectorizacion/hermosillo/sectores_completo.geojson"), origen["geojson"]
    assert "sinusoidal" in origen.get("ponderacion", ""), "el export no es el del producto original (D25)"
    assert origen.get("filtro_qc"), "el export no documenta el filtro QC"
    filas = list(csv.DictReader(open(EXPORT / "suncity_lst.csv", encoding="utf-8")))
    extra = {r["poligono"]: float(r["area_km2"]) for r in csv.DictReader(open(EXPORT / "suncity_extra.csv", encoding="utf-8"))}
    ids = {f["properties"]["id"] for f in completo["features"]}
    assert {r["poligono"] for r in filas} == ids, "el export no corresponde a estos polígonos"
    celda_km2 = planetario.rejilla(CFG["modis"]["tile_h"], CFG["modis"]["tile_v"], 1200)[2] ** 2 / 1e6
    for f in completo["features"]:
        pid = f["properties"]["id"]
        total = next(float(r["pix_total"]) for r in filas if r["poligono"] == pid)
        a = area_geodesica_km2(shape(f["geometry"]))
        assert abs(extra[pid] - a) < 0.01, (pid, extra[pid], a)
        assert abs(total * celda_km2 - a) / a < 0.01, (pid, total, a)


# ── Reproducibilidad ──
@prueba("volver a correr sectorizar.py da las mismas geometrías y asignación")
def _():
    import tempfile

    def partes(carpeta):
        g = json.loads((carpeta / "sectores_completo.geojson").read_text(encoding="utf-8"))
        g.pop("metadatos", None)
        geometrias = [shape(f.pop("geometry")) for f in g["features"]]
        # Como texto, no como bytes: Git guarda el CSV con los fines de línea de cada sistema y el programa lo escribe con CRLF
        return g, geometrias, (carpeta / "ageb_sector.csv").read_text(encoding="utf-8")

    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run([sys.executable, str(AQUI / "sectorizar.py"), "--salida", tmp], check=True, capture_output=True)
        (nuevo, geos_nuevas, tabla_nueva), (guardado, geos, tabla) = partes(Path(tmp)), partes(SALIDA)
    assert tabla_nueva == tabla, "la asignación guardada (ageb_sector.csv) no es la que produce el pipeline"
    assert nuevo == guardado, "las propiedades guardadas no son las que produce el pipeline"
    # Vértice por vértice, con 1e-9 grados de margen (una décima de milímetro): Windows y Linux difieren en el último
    # dígito de algunas coordenadas, unos 2e-14 grados
    iguales = shapely.equals_exact(geos_nuevas, geos, tolerance=1e-9)
    assert iguales.all(), f"cambió la geometría de {[f['properties']['id'] for f, ok in zip(guardado['features'], iguales) if not ok]}"


print(f"\n{'Todo pasa' if not fallas else f'{len(fallas)} fallas: ' + '; '.join(fallas)}")
sys.exit(1 if fallas else 0)
