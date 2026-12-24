"""Referencias de desierto objetivas (D27, propuesta para cerrar D15).

    python via-b/procesamiento/sectorizacion/referencias.py      # escribe referencias.geojson y referencias.json
    python via-b/procesamiento/sectorizacion/sectorizar.py       # las incorpora a los GeoJSON de sectores

Los criterios están congelados en `ciudades/<ciudad>.json` (`referencias_objetivas`) y en DECISIONES.md (D27).
Ninguno usa valores ni tendencias de temperatura: de la LST solo se cuenta en cuántos años hay dato válido.

Unidad: el píxel de 1 km de la rejilla nativa de MODIS (h08v06), el mismo del cálculo de tendencias (D25).
Un píxel es candidato si cumple todo:
  1. Distancia: a 5-35 km de la mancha urbana (AGEB urbanas de la localidad, D22) y a más de 2 km de toda AGEB
     urbana del municipio (INEGI).
  2. Cobertura: clase IGBP de MCD12Q1 v061 en {7, 10, 16} y la misma en cada año 2001-2019. La clase del píxel
     es la mayoritaria de 16 puntos de muestra sobre la capa categórica de NASA GIBS (Planetary Computer no
     publica MCD12Q1).
  3. Agricultura: ningún píxel con clase mayoritaria 12 o 14 en ningún año a 2 píxeles o menos.
  4. Vegetación: NDVI de temporada (MOD13Q1 v061, 250 m, junio-agosto, `pixel_reliability` 0 o 1; media de los
     16 subpíxeles) con media 2001-2019 < 0.20 y |pendiente de Theil-Sen| < 0.02 por década.
  5. Elevación: Copernicus DEM GLO-90 a ±100 m de la media de los píxeles de la mancha.
  6. Disponibilidad: 17 o más de los 19 años con dato válido de MOD11 Terra de noche (≥ 3 compuestos, D03).
Los candidatos contiguos (vecindad de 4) forman bloques; cuenta todo bloque de 9 píxeles o más.
"""
import argparse
import io
import json
import math
import sys
import urllib.request
import xml.etree.ElementTree as ET
from datetime import date
from pathlib import Path

import numpy as np
import shapely
from PIL import Image
from scipy.ndimage import binary_dilation, label
from shapely.geometry import Point, mapping, shape
from shapely.ops import polylabel, unary_union

AQUI = Path(__file__).resolve().parent
sys.path.insert(0, str(AQUI))
sys.path.insert(0, str(AQUI.parent))
from comun import (RAIZ, area_geodesica_km2, cargar_ciudad, carpeta_fuentes, carpeta_salida,  # noqa: E402
                   leer_geojson, transformadores)
import modis_original as MO  # noqa: E402
import planetario as PL  # noqa: E402

GIBS = "https://gibs.earthdata.nasa.gov"
CAPA_IGBP = "MODIS_Combined_L3_IGBP_Land_Cover_Type_Annual"
PALETA_IGBP = f"{GIBS}/colormaps/v1.3/MODIS_IGBP_Land_Cover_Type.xml"
NIVEL_IGBP = 8
RUMBOS = ["N", "NE", "E", "SE", "S", "SO", "O", "NO"]


def bajar(url):
    req = urllib.request.Request(url, headers={"User-Agent": "SunCity-procesamiento/1.0"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.read()


def en_cache(nombre, url):
    ruta = PL.CACHE / "gibs" / nombre
    if not ruta.exists():
        ruta.parent.mkdir(parents=True, exist_ok=True)
        ruta.write_bytes(bajar(url))
    return ruta.read_bytes()


def subpuntos(n=4):
    """Lon y lat de n × n puntos de muestra dentro de cada píxel de 1 km de la ventana: (filas, cols, n*n)."""
    x0, y0, t = MO.geotransformacion(1200)
    filas = np.arange(MO.F0, MO.F1); cols = np.arange(MO.C0, MO.C1)
    off = (np.arange(n) + .5) / n
    X = x0 + (cols[None, :, None, None] + off[None, None, None, :]) * t
    Y = y0 - (filas[:, None, None, None] + off[None, None, :, None]) * t
    X, Y = np.broadcast_arrays(X, Y)
    lon, lat = MO._de_sin.transform(X.ravel(), Y.ravel())
    forma = (len(filas), len(cols), n * n)
    return np.asarray(lon).reshape(forma), np.asarray(lat).reshape(forma)


def clases_igbp(anios, lon, lat):
    """Clase mayoritaria de MCD12Q1 por píxel y año: arreglo (años, filas, cols); 0 si no hay dato."""
    mapa = {}
    for cm in ET.fromstring(en_cache("MODIS_IGBP_Land_Cover_Type.xml", PALETA_IGBP)).iter("ColorMap"):
        for e in cm.iter("ColorMapEntry"):
            if e.get("nodata") == "true" or e.get("sourceValue") is None:
                continue
            r, g, b = (int(c) for c in e.get("rgb").split(","))
            mapa[(r << 16) | (g << 8) | b] = int(e.get("sourceValue").split(",")[-1])
    n = 256 * 2 ** NIVEL_IGBP
    gx = ((lon + 180) / 360 * n).astype(int)
    gy = ((1 - np.log(np.tan(np.radians(lat)) + 1 / np.cos(np.radians(lat))) / math.pi) / 2 * n).astype(int)
    salida = []
    for anio in anios:
        clase = np.zeros(lon.shape, int)
        for tx in range(gx.min() // 256, gx.max() // 256 + 1):
            for ty in range(gy.min() // 256, gy.max() // 256 + 1):
                url = (f"{GIBS}/wmts/epsg3857/best/{CAPA_IGBP}/default/{anio}-01-01/"
                       f"GoogleMapsCompatible_Level{NIVEL_IGBP}/{NIVEL_IGBP}/{ty}/{tx}.png")
                img = np.asarray(Image.open(io.BytesIO(en_cache(f"igbp_{anio}_{ty}_{tx}.png", url))).convert("RGBA")).astype(np.int64)
                clave = (img[..., 0] << 16) | (img[..., 1] << 8) | img[..., 2]
                tabla = np.vectorize(lambda k: mapa.get(int(k), 0))(clave)
                tabla[img[..., 3] == 0] = 0
                m = (gx // 256 == tx) & (gy // 256 == ty)
                clase[m] = tabla[gy[m] % 256, gx[m] % 256]
        # mayoritaria de los 16 puntos de cada píxel
        conteo = np.stack([(clase == k).sum(-1) for k in range(18)], -1)
        conteo[..., 0] = -1  # sin dato nunca gana si hay alguna clase
        salida.append(conteo.argmax(-1))
    return np.array(salida)


def elevacion(lon, lat):
    """Media por píxel de Copernicus DEM GLO-90 en los 16 puntos de muestra."""
    caja = [float(lon.min()) - .01, float(lat.min()) - .01, float(lon.max()) + .01, float(lat.max()) + .01]
    z = np.full(lon.shape, np.nan)
    for it in PL.buscar_caja("cop-dem-glo-90", caja):
        import cog
        href = it["assets"]["data"]["href"]
        cab = cog.Cabecera(href, leer=lambda u, a=None, b=None, h=href: cog.pedir(PL.firmar(h), a, b))
        dem = PL.ventana(it, "data", 0, cab.alto, 0, cab.ancho).astype(float)
        (ox, oy), (sx, sy) = cab.origen, cab.escala
        c = np.floor((lon - ox) / sx).astype(int); f = np.floor((oy - lat) / sy).astype(int)
        m = (c >= 0) & (c < cab.ancho) & (f >= 0) & (f < cab.alto)
        z[m] = dem[f[m], c[m]]
    with np.errstate(invalid="ignore"):
        return np.nanmean(z, -1)


def pendiente_decada(serie_3d, anios):
    """Theil-Sen por píxel sobre el eje 0 (años), en unidades por década; NaN con menos de 15 años."""
    x = np.asarray(anios, float)
    i, j = np.triu_indices(len(x), 1)
    pend = (serie_3d[j] - serie_3d[i]) / (x[j] - x[i])[:, None, None]
    with np.errstate(invalid="ignore"):
        med = np.nanmedian(pend, 0) * 10
    med[np.isfinite(serie_3d).sum(0) < 15] = np.nan
    return med


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--ciudad", default="hermosillo")
    ap.add_argument("--salida", type=Path)
    a = ap.parse_args()
    cfg = cargar_ciudad(a.ciudad)
    K = cfg["referencias_objetivas"]
    salida = a.salida or carpeta_salida(cfg)
    salida.mkdir(parents=True, exist_ok=True)
    fuentes = carpeta_fuentes(cfg)
    a_utm, a_geo = transformadores(cfg)
    anios = list(range(K["anios"][0], K["anios"][1] + 1))

    # Mancha urbana (D22) y AGEB urbanas de todo el municipio
    loc = cfg["inegi"]["localidad"]
    mancha = unary_union([shapely.make_valid(shape(f["geometry"])) for f in leer_geojson(fuentes / "inegi_agebu.geojson")["features"]
                          if f["properties"].get("cve_loc", loc) == loc])
    municipio = unary_union([shapely.make_valid(shape(f["geometry"]))
                             for f in leer_geojson(fuentes / "inegi_agebu_municipio.geojson")["features"]])
    mancha_u, municipio_u = a_utm(mancha), a_utm(municipio)

    lon_c, lat_c = MO.centros_pixeles(1200)
    forma = lon_c.shape
    from pyproj import Transformer
    tr = Transformer.from_crs(4326, cfg["epsg_proyectado"], always_xy=True)
    ux, uy = tr.transform(lon_c, lat_c)
    puntos = shapely.points(np.asarray(ux).ravel(), np.asarray(uy).ravel())
    dist_mancha = shapely.distance(puntos, mancha_u).reshape(forma) / 1000
    dist_mun = shapely.distance(puntos, municipio_u).reshape(forma) / 1000
    dentro = shapely.contains_xy(mancha_u, np.asarray(ux).ravel(), np.asarray(uy).ravel()).reshape(forma)

    lon_s, lat_s = subpuntos(4)
    igbp = clases_igbp(anios, lon_s, lat_s)
    dem = elevacion(lon_s, lat_s)
    elev_mancha = float(np.nanmean(dem[dentro]))

    ndvi = []
    for an in anios:
        v = MO.ndvi_temporada(an)
        with np.errstate(invalid="ignore"):
            ndvi.append(np.nanmean(v.reshape(forma[0], 4, forma[1], 4), axis=(1, 3)) if v is not None else np.full(forma, np.nan))
    ndvi = np.array(ndvi)
    with np.errstate(invalid="ignore"):
        ndvi_medio = np.nanmean(ndvi, 0)

    anios_lst = np.zeros(forma, int)
    for an in anios:
        t = MO.temporada("MOD11_Terra_noche", an)
        if t is not None and t["completa"]:
            anios_lst += (t["n_validas"] >= K["obs_min_pixel"])

    c1 = (dist_mancha >= K["distancia_km"][0]) & (dist_mancha <= K["distancia_km"][1]) & ~dentro \
        & (dist_mun > K["distancia_min_agebs_municipio_km"])
    c2 = np.all(igbp == igbp[0], 0) & np.isin(igbp[0], K["clases_igbp"])
    agricola = np.isin(igbp, K["clases_agricolas"]).any(0)
    estructura = np.ones((3, 3), bool)
    c3 = ~binary_dilation(agricola, structure=estructura, iterations=K["radio_agricola_pixeles"])
    base = c1 & c2 & c3
    ndvi_pend = np.full(forma, np.nan)
    ndvi_pend[base] = pendiente_decada(ndvi[:, base][:, :, None], anios)[:, 0]
    c4 = (ndvi_medio < K["ndvi_max"]) & (np.abs(ndvi_pend) < K["ndvi_pendiente_max_decada"])
    c5 = np.abs(dem - elev_mancha) <= K["elevacion_tolerancia_m"]
    c6 = anios_lst >= K["anios_lst_min"]
    criterios = [("1 distancia", c1), ("2 cobertura estable", c2), ("3 lejos de agricultura", c3),
                 ("4 NDVI bajo y estable", c4), ("5 elevación", c5), ("6 disponibilidad de LST", c6)]
    acumulado, embudo = np.ones(forma, bool), []
    for nombre, c in criterios:
        acumulado &= c
        embudo.append({"criterio": nombre, "pixeles_que_cumplen_solo_este": int((c & c1).sum()) if nombre != "1 distancia" else int(c1.sum()),
                       "pixeles_acumulados": int(acumulado.sum())})

    estructura4 = np.array([[0, 1, 0], [1, 1, 1], [0, 1, 0]], bool)
    etiquetas, n = label(acumulado, structure=estructura4 if K["vecindad"] == 4 else np.ones((3, 3), bool))
    bloques = []
    centro_u = Point(tr.transform(cfg["centro"]["lon"], cfg["centro"]["lat"]))
    for k in range(1, n + 1):
        m = etiquetas == k
        if m.sum() < K["pixeles_min_bloque"]:
            continue
        geom = unary_union([MO.pixel_poligono(f, c) for f, c in zip(*np.where(m))])
        geom = shapely.set_precision(geom, 1e-7)
        gu = a_utm(geom)
        rumbo = (math.degrees(math.atan2(gu.centroid.x - centro_u.x, gu.centroid.y - centro_u.y)) + 360) % 360
        clases, cuentas = np.unique(igbp[0][m], return_counts=True)
        bloques.append({"geom": geom, "pixeles": int(m.sum()), "dist": gu.distance(mancha_u) / 1000,
                        "rumbo": RUMBOS[int((rumbo + 22.5) // 45) % 8], "rumbo_grados": round(rumbo, 1),
                        "elev": float(np.nanmean(dem[m])), "ndvi": float(np.nanmean(ndvi_medio[m])),
                        "ndvi_pend": float(np.nanmean(ndvi_pend[m])), "clase": int(clases[cuentas.argmax()]),
                        "anios_lst_min": int(anios_lst[m].min())})
    bloques.sort(key=lambda b: b["dist"])
    nombres_igbp = {7: "matorral abierto", 10: "pastizal", 16: "suelo desnudo"}
    features = []
    for i, b in enumerate(bloques, 1):
        g = b["geom"]
        etq = polylabel(max(getattr(g, "geoms", [g]), key=lambda p: p.area), 1e-5)
        features.append({"type": "Feature", "geometry": mapping(g), "properties": {
            "id": f"{cfg['prefijo_id']}-R{i:02d}", "tipo": "referencia", "clase": "referencia_desierto_objetiva",
            "nombre": f"Desierto R{i} ({round(b['dist'])} km al {b['rumbo']})",
            "ensamble": True, "alterna": i == 1 and len(bloques) > 1,  # D27: con un solo bloque, ref_b queda sin dato
            "pixeles_modis": b["pixeles"], "area_km2": round(area_geodesica_km2(g), 2),
            "distancia_a_la_mancha_km": round(b["dist"], 2), "rumbo": b["rumbo"], "rumbo_grados": b["rumbo_grados"],
            "elevacion_m": round(b["elev"]), "ndvi_temporada_2001_2019": round(b["ndvi"], 3),
            "ndvi_pendiente_decada": round(b["ndvi_pend"], 4), "clase_igbp": b["clase"],
            "clase_igbp_nombre": nombres_igbp.get(b["clase"], str(b["clase"])), "anios_lst_min": b["anios_lst_min"],
            "etiqueta": [round(etq.x, 5), round(etq.y, 5)],
            "fuente_cartografica": ("Bloque de píxeles de MODIS que cumple los criterios congelados de D27: MCD12Q1 (GIBS), "
                                    "MOD13Q1 y Copernicus DEM GLO-90 (Planetary Computer), AGEB de INEGI"),
        }})
    fc = {"type": "FeatureCollection", "metadatos": {
        "decision": K["decision"], "generado": date.today().isoformat(), "crs": "EPSG:4326",
        "criterios": K, "elevacion_media_mancha_m": round(elev_mancha, 1)}, "features": features}
    (salida / "referencias.geojson").write_text(json.dumps(fc, ensure_ascii=False), encoding="utf-8")
    reporte = {"decision": K["decision"], "generado": date.today().isoformat(), "ventana_1km": [MO.F0, MO.F1, MO.C0, MO.C1],
               "pixeles_en_ventana": int(np.prod(forma)), "embudo": embudo,
               "elevacion_media_mancha_m": round(elev_mancha, 1), "bloques": len(features),
               "bloques_descartados_por_tamano": int(n - len(features)),
               "detalle": [f["properties"] for f in features],
               "fuentes": {"IGBP": f"{CAPA_IGBP} (NASA GIBS, nivel {NIVEL_IGBP}, paleta {PALETA_IGBP})",
                           "NDVI": "MOD13Q1 v061 (Planetary Computer, modis-13Q1-061)",
                           "elevacion": "Copernicus DEM GLO-90 (Planetary Computer, cop-dem-glo-90)",
                           "LST": "MOD11A2 v061 Terra de noche (Planetary Computer), solo disponibilidad",
                           "AGEB": "INEGI wscatgeo v2, localidad y municipio"}}
    (salida / "referencias.json").write_text(json.dumps(reporte, ensure_ascii=False, indent=1), encoding="utf-8")
    np.savez_compressed(PL.CACHE / "referencias_campos.npz", ndvi_medio=ndvi_medio, ndvi_pend=ndvi_pend, dem=dem,
                        igbp=igbp, dist=dist_mancha, dentro=dentro, anios_lst=anios_lst, candidatos=acumulado,
                        lon=lon_c, lat=lat_c)
    print(f"Elevación media de la mancha: {elev_mancha:.0f} m")
    for e in embudo:
        print(f"  {e['criterio']:26s} solo este (dentro de la distancia): {e['pixeles_que_cumplen_solo_este']:6d}   acumulado: {e['pixeles_acumulados']:6d}")
    print(f"Bloques de {K['pixeles_min_bloque']} píxeles o más: {len(features)} (descartados por tamaño: {n - len(features)})")
    for f in features:
        p = f["properties"]
        print(f"  {p['id']} {p['nombre']:28s} {p['pixeles_modis']:4d} px  {p['area_km2']:7.1f} km²  elev {p['elevacion_m']} m  "
              f"NDVI {p['ndvi_temporada_2001_2019']:.3f} ({p['ndvi_pendiente_decada']:+.4f}/déc)  IGBP {p['clase_igbp']}")


if __name__ == "__main__":
    main()
