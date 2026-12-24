"""Ciudades del norte de la Vía A y su silueta real: python via-a/procesamiento/ciudades.py

Regla de selección, fija y sin mirar ninguna tendencia del clima (D30): todas las manchas urbanas con
250 mil habitantes o más en el Censo 2020 en los nueve estados del norte de México (Baja California,
Baja California Sur, Sonora, Chihuahua, Coahuila, Durango, Nuevo León, Tamaulipas y Sinaloa).

Una mancha urbana es el conjunto de AGEB urbanas contiguas (separadas menos de 300 m) alrededor de una
localidad de 100 mil habitantes o más, sin importar el municipio o el estado. Lleva el nombre de su
localidad más poblada. La silueta es la unión de esas AGEB, tal como las publica INEGI, con las rendijas de
calles y arroyos cerradas y simplificada a 60 m. No se dibuja nada a mano. Las ciudades fronterizas muestran
solo su lado mexicano: INEGI no cubre el otro.

El dato del clima sale de la celda de MERRA-2 que contiene el punto que INEGI da a la localidad. El punto va a dos
decimales, que es como se consulta NASA POWER, y el redondeo nunca lo saca de su celda. `en_celda` dice qué parte de la
mancha cae en ella: una ciudad grande, o una junto a la orilla, reparte su superficie entre varias.

Escribe en via-a/datos/:
  ciudades.json      nombre, estado, punto, población (Censo 2020), superficie y parte en su celda de cada mancha, y la procedencia
  siluetas.geojson   su contorno
"""
import hashlib
import json
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from itertools import product
from math import ceil, cos, floor, radians
from pathlib import Path

from pyproj import Transformer
from shapely import make_valid, transform
from shapely.geometry import MultiPolygon, Point, Polygon, box, mapping, shape
from shapely.ops import unary_union

VIA_A = Path(__file__).resolve().parents[1]
CACHE = VIA_A / "procesamiento" / "cache" / "inegi"
SERVICIO = "https://gaia.inegi.org.mx/wscatgeo/v2"
AGENTE = "SunCity-procesamiento/1.0"
ESTADOS = {"02": "Baja California", "03": "Baja California Sur", "26": "Sonora", "08": "Chihuahua", "05": "Coahuila",
           "10": "Durango", "19": "Nuevo León", "28": "Tamaulipas", "25": "Sinaloa"}
MINIMO, SEMILLA = 250_000, 100_000
SEPARACION, CIERRE, TOLERANCIA = 300, 110, 60    # metros
RADIO_VECINOS = 45                               # km: hasta dónde se buscan municipios conurbados
# Puntos que ya usaban la página, sus copias guardadas y las demos (D09, D12): no se mueven
PUNTOS_FIJOS = {"260300001": ("hermosillo", 29.07, -110.97), "020020001": ("mexicali", 32.62, -115.45)}
# INEGI nombra la localidad con su nombre oficial; aquí, el de uso
NOMBRES = {"Heroica Nogales": "Nogales", "Heroica Matamoros": "Matamoros", "Culiacán Rosales": "Culiacán",
           "Victoria de Durango": "Durango", "Juárez": "Ciudad Juárez"}


def pedir(ruta):
    archivo = CACHE / (ruta.replace("/", "_") + ".json")
    if archivo.exists():
        return json.loads(archivo.read_bytes())
    for i in range(5):
        try:
            peticion = urllib.request.Request(f"{SERVICIO}/{ruta}", headers={"User-Agent": AGENTE})
            with urllib.request.urlopen(peticion, timeout=120) as r:
                crudo = r.read()
            datos = json.loads(crudo)
            archivo.write_bytes(crudo)
            return datos
        except Exception as error:
            if i == 4:
                raise RuntimeError(f"INEGI no respondió {ruta}: {error}") from error
            time.sleep(3 * (i + 1))


def en_paralelo(rutas):
    with ThreadPoolExecutor(6) as ex:
        return list(ex.map(pedir, rutas))


def entero(v):
    return int(v) if str(v or "").isdigit() else 0


def lejos(a, b):
    return ((float(a["latitud"]) - float(b["latitud"])) ** 2 +
            ((float(a["longitud"]) - float(b["longitud"])) * cos(radians(float(a["latitud"])))) ** 2) ** .5 * 111.2


D_LAT, D_LON = 0.5, 0.625    # rejilla de MERRA-2, la misma de via-a/js/ciudades3d.js


def celda(lat, lon):
    """Centro de la celda de MERRA-2 que contiene un punto: la que devuelve NASA POWER, sin interpolar."""
    return floor((lat + 90) / D_LAT + .5) * D_LAT - 90, floor((lon + 180) / D_LON + .5) * D_LON - 180


def a_dos_decimales(lat, lon):
    """El punto a dos decimales más cercano que sigue en su celda. Ciudad Juárez está en 31.7465: redondeada a 31.75 ya
    caería en la celda de junto, donde queda apenas una orilla de la ciudad."""
    opciones = product((floor(lat * 100) / 100, ceil(lat * 100) / 100), (floor(lon * 100) / 100, ceil(lon * 100) / 100))
    return next((round(a, 2), round(b, 2)) for a, b in sorted(opciones, key=lambda p: (p[0] - lat) ** 2 + (p[1] - lon) ** 2)
                if celda(round(a, 2), round(b, 2)) == celda(lat, lon))


def identificador(nombre):
    import unicodedata
    plano = unicodedata.normalize("NFD", nombre.lower())
    return "-".join("".join(c if c.isalnum() else " " for c in plano if not unicodedata.combining(c)).split())


def partes(g):
    return list(g.geoms) if hasattr(g, "geoms") else [g]


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    municipios = [m for d in en_paralelo([f"mgem/{e}" for e in ESTADOS]) for m in d["datos"]]
    listas = en_paralelo([f"localidades/{m['cve_ent']}/{m['cve_mun']}" for m in municipios])
    urbanas = {x["cvegeo"]: x for d in listas for x in d.get("datos", []) if x.get("ambito", "").upper().startswith("U") and x.get("latitud")}
    print(f"{len(municipios)} municipios, {len(urbanas)} localidades urbanas")
    semillas = sorted((x for x in urbanas.values() if entero(x.get("pob_total")) >= SEMILLA), key=lambda x: -entero(x["pob_total"]))
    vecinos = {s["cvegeo"]: sorted({x["cvegeo"][:5] for x in urbanas.values() if lejos(s, x) <= RADIO_VECINOS} | {s["cvegeo"][:5]}) for s in semillas}
    claves = sorted({m for v in vecinos.values() for m in v})
    print(f"{len(semillas)} localidades de {SEMILLA:,} o más; se leen las AGEB de {len(claves)} municipios")
    mapas = dict(zip(claves, en_paralelo([f"geo/agebu/{c[:2]}/{c[2:]}" for c in claves])))
    fuente = next(m["metadatos"] for m in mapas.values() if m.get("metadatos"))

    ciudades, usadas = [], set()
    for s in semillas:
        if s["cvegeo"] in usadas:
            continue
        lat, lon = float(s["latitud"]), float(s["longitud"])
        ida = Transformer.from_crs("EPSG:4326", f"+proj=laea +lat_0={lat} +lon_0={lon} +units=m", always_xy=True).transform
        vuelta = Transformer.from_crs(f"+proj=laea +lat_0={lat} +lon_0={lon} +units=m", "EPSG:4326", always_xy=True).transform
        agebs = []
        for m in vecinos[s["cvegeo"]]:
            for f in mapas[m].get("features", []):
                if f.get("geometry"):
                    agebs.append((f["properties"]["cvegeo"][:9], transform(make_valid(shape(f["geometry"])), ida, interleaved=False), entero(f["properties"].get("pob_total"))))
        # La mancha es la que contiene (o tiene más cerca) el punto que INEGI da a la localidad: el origen de esta proyección.
        # Una localidad puede tener partes sueltas, y la más extensa no siempre es la ciudad
        mancha = min(partes(unary_union([g.buffer(SEPARACION / 2) for _, g, _ in agebs])), key=lambda g: g.distance(Point(0, 0)))
        dentro = [(loc, g) for loc, g, _ in agebs if mancha.contains(g.representative_point())]
        porloc = {}
        for loc, g, pob in agebs:
            if mancha.contains(g.representative_point()):
                porloc[loc] = porloc.get(loc, 0) + pob
        locs = sorted(porloc, key=lambda c: -porloc[c])
        # Una localidad que cae casi entera cuenta con su total del Censo; de una partida, solo sus AGEB de adentro (INEGI
        # reserva la cifra de algunas AGEB, así que sumarlas todas se queda un poco corto)
        total = {c: entero(urbanas.get(c, {}).get("pob_total")) for c in locs}
        enteras = {c for c in locs if porloc[c] >= .8 * total[c]}
        usadas.update(enteras)
        poblacion = sum(total[c] if c in enteras else porloc[c] for c in locs)
        if poblacion < MINIMO:
            continue
        union = unary_union([g for _, g in dentro])
        limpia = union.buffer(CIERRE, join_style="mitre").buffer(-CIERRE, join_style="mitre").simplify(TOLERANCIA)
        poligonos = [Polygon(p.exterior, [h for h in p.interiors if Polygon(h).area > 4e5]) for p in partes(make_valid(limpia)) if p.geom_type == "Polygon" and p.area > 2e5]
        # A 5 decimales (1 m); el redondeo puede cruzar una punta muy fina y buffer(0) la limpia
        grados = transform(MultiPolygon(poligonos), lambda x, y: tuple(v.round(5) for v in vuelta(x, y)), interleaved=False).buffer(0)
        silueta = MultiPolygon([p for p in partes(grados) if p.area > 1e-5])
        principal = urbanas[locs[0]]
        nombre = NOMBRES.get(principal["nomgeo"], principal["nomgeo"])
        ident, lat, lon = PUNTOS_FIJOS.get(principal["cvegeo"], (identificador(nombre), *a_dos_decimales(float(principal["latitud"]), float(principal["longitud"]))))
        c_lat, c_lon = celda(lat, lon)
        suya = silueta.intersection(box(c_lon - D_LON / 2, c_lat - D_LAT / 2, c_lon + D_LON / 2, c_lat + D_LAT / 2))
        en_celda = transform(suya, ida, interleaved=False).area / transform(silueta, ida, interleaved=False).area
        ciudades.append({"id": ident, "nombre": nombre, "estado": ESTADOS[principal["cve_ent"]], "lat": lat, "lon": lon,
                         "poblacion": poblacion, "area_km2": round(union.area / 1e6, 1), "en_celda": round(en_celda, 2), "altitud_m": entero(principal.get("altitud")),
                         "clave_inegi": principal["cvegeo"], "agebs": len(dentro),
                         "localidades": [urbanas[c]["nomgeo"] for c in locs if c in urbanas], "silueta": silueta})
        print(f"  {nombre}, {ESTADOS[principal['cve_ent']]}: {poblacion:,} hab, {union.area / 1e6:.0f} km², {len(locs)} localidades, {en_celda:.0%} en su celda, "
              f"{sum(len(p.exterior.coords) for p in silueta.geoms)} vértices")

    ciudades.sort(key=lambda c: -c["poblacion"])
    destino = VIA_A / "datos"
    siluetas = json.dumps({"type": "FeatureCollection", "features": [
        {"type": "Feature", "properties": {"id": c["id"]}, "geometry": mapping(c.pop("silueta"))} for c in ciudades]}, separators=(",", ":"))
    (destino / "siluetas.geojson").write_text(siluetas, encoding="utf-8")
    ficha = {"que_es": "Manchas urbanas de 250 mil habitantes o más en los nueve estados del norte de México (D30)",
             "regla": {"poblacion_minima": MINIMO, "censo": 2020, "estados": list(ESTADOS.values()), "separacion_maxima_m": SEPARACION,
                       "simplificacion_m": TOLERANCIA, "no_usa": "ninguna variable ni tendencia del clima"},
             "fuente": {"productor": "Instituto Nacional de Estadística y Geografía (INEGI)", "servicio": f"{SERVICIO} (Catálogo Único de Claves Geoestadísticas)",
                        "geometria": fuente["Fuente_informacion_vectorial"], "poblacion": fuente["Fuente_informacion_estadistica"],
                        "licencia": "Términos de libre uso de la información del INEGI (https://www.inegi.org.mx/inegi/terminos.html)",
                        "descargado": datetime.now(timezone.utc).isoformat(timespec="seconds")},
             "siluetas": {"archivo": "siluetas.geojson", "bytes": len(siluetas.encode()), "sha256": hashlib.sha256(siluetas.encode()).hexdigest()},
             "ciudades": ciudades}
    (destino / "ciudades.json").write_text(json.dumps(ficha, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{len(ciudades)} ciudades; siluetas.geojson: {len(siluetas) / 1024:.0f} KB")


if __name__ == "__main__":
    sys.exit(main())
