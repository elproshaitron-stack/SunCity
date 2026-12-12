"""Paso 1 del pipeline de sectorización: baja las fuentes geoespaciales y registra su procedencia.

    python via-b/procesamiento/sectorizacion/adquirir.py [--ciudad hermosillo]

Escribe en via-b/datos/fuentes/<ciudad>/:
  inegi_agebu.geojson        AGEB urbanas de la localidad (INEGI, Marco Geoestadístico), tal como llegan
  inegi_agebu_municipio.geojson  AGEB urbanas de todas las localidades del municipio (referencias, D27)
  inegi_municipio.geojson    límite del municipio (solo para distinguir municipio y mancha urbana)
  osm_barreras.geojson       cauce del río y vialidades estructurantes (OpenStreetMap)
  osm_lugares.geojson        nombres de colonias, barrios y fraccionamientos como puntos (OpenStreetMap,
                             referencia): nodos `place` y punto interior de áreas residenciales con nombre
  procedencia.json           dirección, fecha, versión, licencia y huella SHA-256 de cada archivo

Las fuentes se guardan en el repositorio para que el resto del pipeline sea reproducible sin red:
el servicio de INEGI publica siempre la versión vigente del Marco Geoestadístico y OpenStreetMap
cambia a diario. Volver a correr este paso es una decisión, no un detalle: cambia los sectores.
"""
import argparse
import hashlib
import json
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

from shapely.geometry import Polygon

AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(AQUI))
from comun import RAIZ, cargar_ciudad, carpeta_fuentes  # noqa: E402

AGENTE = "SunCity-procesamiento/1.0"
INEGI = "https://gaia.inegi.org.mx/wscatgeo/v2/geo"
OVERPASS = "https://overpass-api.de/api/interpreter"
LICENCIA_INEGI = "Términos de libre uso de la información del INEGI (https://www.inegi.org.mx/inegi/terminos.html)"
LICENCIA_OSM = "Open Database License 1.0, © colaboradores de OpenStreetMap (https://www.openstreetmap.org/copyright)"


def bajar(url, datos=None, intentos=4):
    for i in range(intentos):
        try:
            req = urllib.request.Request(url, data=datos, headers={"User-Agent": AGENTE})
            with urllib.request.urlopen(req, timeout=180) as r:
                return r.read()
        except Exception:
            if i == intentos - 1:
                raise
            time.sleep(5 * (i + 1))


def huella(contenido):
    return hashlib.sha256(contenido).hexdigest()


def overpass(caja, vialidades):
    s, o, n, e = caja
    b = f"({s},{o},{n},{e})"
    tipos = "|".join(vialidades)
    q = (f'[out:json][timeout:180];('
         f'way["highway"~"^({tipos})$"]{b};'
         f'way["waterway"="river"]{b};'
         f'node["place"~"^(suburb|neighbourhood|quarter)$"]{b};'
         f'way["place"~"^(suburb|neighbourhood|quarter)$"]{b};'
         f'way["landuse"="residential"]["name"]{b};'
         f');out geom tags;')
    crudo = bajar(OVERPASS, urllib.parse.urlencode({"data": q}).encode())
    return q, json.loads(crudo)


def a_geojson_osm(osm):
    barreras, lugares = [], []
    for e in osm["elements"]:
        t = e.get("tags", {})
        if e["type"] == "node":
            lugares.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [e["lon"], e["lat"]]},
                            "properties": {"osm_id": f"node/{e['id']}", "place": t.get("place"), "name": t.get("name")}})
        elif e["type"] == "way" and "geometry" in e and (t.get("place") or t.get("landuse") == "residential"):
            puntos = [(p["lon"], p["lat"]) for p in e["geometry"]]
            area = Polygon(puntos) if len(puntos) >= 4 else None
            if area is not None and area.is_valid:
                c = area.representative_point()
                lugares.append({"type": "Feature", "geometry": {"type": "Point", "coordinates": [round(c.x, 6), round(c.y, 6)]},
                                "properties": {"osm_id": f"way/{e['id']}", "place": t.get("place") or "residential",
                                               "name": t.get("name")}})
        elif e["type"] == "way" and "geometry" in e:
            clase = "rio" if t.get("waterway") == "river" else "vialidad"
            barreras.append({"type": "Feature",
                             "geometry": {"type": "LineString", "coordinates": [[p["lon"], p["lat"]] for p in e["geometry"]]},
                             "properties": {"osm_id": f"way/{e['id']}", "clase": clase,
                                            "highway": t.get("highway"), "waterway": t.get("waterway"), "name": t.get("name")}})
    lugares = [f for f in lugares if f["properties"]["name"]]
    return ({"type": "FeatureCollection", "features": barreras},
            {"type": "FeatureCollection", "features": lugares})


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--ciudad", default="hermosillo")
    a = ap.parse_args()
    cfg = cargar_ciudad(a.ciudad)
    destino = carpeta_fuentes(cfg)
    destino.mkdir(parents=True, exist_ok=True)
    ahora = datetime.now(timezone.utc).isoformat(timespec="seconds")
    c = cfg["inegi"]
    registro = {}

    for nombre, url in (("inegi_agebu.geojson", f"{INEGI}/agebu/{c['entidad']}/{c['municipio']}/{c['localidad']}"),
                        ("inegi_agebu_municipio.geojson", f"{INEGI}/agebu/{c['entidad']}/{c['municipio']}"),
                        ("inegi_municipio.geojson", f"{INEGI}/mgem/{c['entidad']}/{c['municipio']}")):
        crudo = bajar(url)
        meta = json.loads(crudo).get("metadatos", {})
        (destino / nombre).write_bytes(crudo)
        registro[nombre] = {"url": url, "descargado": ahora, "sha256": huella(crudo), "licencia": LICENCIA_INEGI,
                            "version": meta.get("Fuente_informacion_vectorial"),
                            "estadistica": meta.get("Fuente_informacion_estadistica"),
                            "productor": "Instituto Nacional de Estadística y Geografía (INEGI)",
                            "servicio": "Servicio Web del Catálogo Único de Claves Geoestadísticas (wscatgeo v2)"}
        print(f"{nombre}: {len(crudo)} bytes, {meta.get('Fuente_informacion_vectorial')}")

    q, osm = overpass(cfg["caja_osm"], cfg["vialidades_estructurantes"])
    barreras, lugares = a_geojson_osm(osm)
    for nombre, fc in (("osm_barreras.geojson", barreras), ("osm_lugares.geojson", lugares)):
        crudo = json.dumps(fc, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        (destino / nombre).write_bytes(crudo)
        registro[nombre] = {"url": OVERPASS, "consulta_overpass": q, "descargado": ahora, "sha256": huella(crudo),
                            "version": f"Base de OpenStreetMap al {osm.get('osm3s', {}).get('timestamp_osm_base')}",
                            "licencia": LICENCIA_OSM, "productor": "OpenStreetMap (fuente complementaria, no oficial)"}
        print(f"{nombre}: {len(fc['features'])} elementos")

    (destino / "procedencia.json").write_text(json.dumps({
        "ciudad": cfg["ciudad"], "fuentes": registro,
        "no_disponible": {
            "IMPLAN Hermosillo": ("No se encontró una descarga vectorial pública de sectores o distritos de planeación "
                                  "(revisado el 11 dic 2026). Los programas de desarrollo urbano se publican en PDF en el "
                                  "Boletín Oficial de Sonora; sus límites no se digitalizan a mano para no inventar geometrías."),
            "INEGI DCAH (colonias)": ("La Delimitación de Colonias y otros Asentamientos Humanos no tiene un servicio por "
                                      "localidad equivalente al de las AGEB; las colonias se listan como referencia con "
                                      "los nombres de OpenStreetMap."),
            "Centro de población": ("El polígono del centro de población del programa de desarrollo urbano no está en un "
                                    "formato vectorial abierto; el análisis usa la mancha urbana de INEGI (AGEB urbanas de "
                                    "la localidad 0001)."),
        },
        "ruta_relativa": str(destino.relative_to(RAIZ)).replace("\\", "/"),
    }, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"Procedencia en {destino / 'procedencia.json'}")


if __name__ == "__main__":
    main()
