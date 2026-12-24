"""Utilidades compartidas del pipeline de sectorización: rutas, configuración, proyecciones y áreas.

Sistemas de referencia:
  - Las fuentes (INEGI wscatgeo, OpenStreetMap) llegan en WGS84 geográficas (EPSG:4326).
  - Distancias, rumbos, adyacencias y simplificación se calculan en la proyección UTM de la ciudad
    (`epsg_proyectado` en la configuración; Hermosillo: EPSG:32612, UTM 12 N).
  - Las áreas que se reportan son geodésicas sobre el elipsoide WGS84 (pyproj.Geod), no planas.
"""
import json
from pathlib import Path

from pyproj import Geod, Transformer
from shapely import ops

AQUI = Path(__file__).resolve().parent
VIA_B = AQUI.parent.parent
RAIZ = VIA_B.parent
GEOD = Geod(ellps="WGS84")


def cargar_ciudad(clave):
    ruta = AQUI / "ciudades" / f"{clave}.json"
    if not ruta.exists():
        raise SystemExit(f"No existe la configuración {ruta}")
    return json.loads(ruta.read_text(encoding="utf-8"))


def carpeta_fuentes(cfg):
    return VIA_B / "datos" / "fuentes" / cfg["clave"]


def carpeta_salida(cfg):
    return VIA_B / "datos" / "sectorizacion" / cfg["clave"]


def transformadores(cfg):
    """(a_utm, a_geo): funciones para shapely.ops.transform entre EPSG:4326 y la proyección de la ciudad."""
    ida = Transformer.from_crs(4326, cfg["epsg_proyectado"], always_xy=True)
    vuelta = Transformer.from_crs(cfg["epsg_proyectado"], 4326, always_xy=True)
    return (lambda g: ops.transform(ida.transform, g)), (lambda g: ops.transform(vuelta.transform, g))


def area_geodesica_km2(geom_geo):
    """Área geodésica (WGS84) de una geometría en grados, en km²."""
    if geom_geo.is_empty:
        return 0.0
    return abs(GEOD.geometry_area_perimeter(geom_geo)[0]) / 1e6


def leer_geojson(ruta):
    return json.loads(Path(ruta).read_text(encoding="utf-8"))
