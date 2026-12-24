"""Caché local de mosaicos de GIBS para la auditoría (no toca el repositorio).

Baja, para la caja de Hermosillo, los mosaicos de las capas pedidas y los guarda tal cual (PNG).
Uso: python cache_gibs.py CARPETA
"""
import math
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from pathlib import Path

GIBS = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best"
AGENTE = "SunCity-procesamiento/1.0"
CAJA = (-111.12, 28.95, -110.86, 29.22)  # lon0, lat0, lon1, lat1 (caja_osm de hermosillo.json)


def mosaicos(nivel):
    n = 2 ** nivel
    def tx(lon): return int((lon + 180) / 360 * n)
    def ty(lat):
        r = math.radians(lat)
        return int((1 - math.log(math.tan(r) + 1 / math.cos(r)) / math.pi) / 2 * n)
    return [(x, y) for x in range(tx(CAJA[0]), tx(CAJA[2]) + 1) for y in range(ty(CAJA[3]), ty(CAJA[1]) + 1)]


def compuestos8(anio, meses=(6, 8)):
    out = []
    for dia in range(1, 367, 8):
        f = date(anio, 1, 1) + timedelta(days=dia - 1)
        if f.year == anio and meses[0] <= f.month <= meses[1]:
            out.append(f.isoformat())
    return out


def compuestos16(anio, meses=(6, 8)):
    out = []
    for dia in range(1, 367, 16):
        f = date(anio, 1, 1) + timedelta(days=dia - 1)
        if f.year == anio and meses[0] <= f.month <= meses[1]:
            out.append(f.isoformat())
    return out


def bajar(url, intentos=5):
    for i in range(intentos):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": AGENTE})
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code in (400, 404):
                return None
        except Exception:
            pass
        time.sleep(1.5 * (i + 1))
    return b""


def main():
    raiz = Path(sys.argv[1])
    trabajos = []
    lst = ["MODIS_Terra_L3_Land_Surface_Temp_8Day_Night", "MODIS_Terra_L3_Land_Surface_Temp_8Day_Night_TES",
           "MODIS_Aqua_L3_Land_Surface_Temp_8Day_Night", "MODIS_Aqua_L3_Land_Surface_Temp_8Day_Night_TES",
           "MODIS_Terra_L3_Land_Surface_Temp_8Day_Day"]
    for capa in lst:
        for anio in range(2001, 2026):
            for f in compuestos8(anio):
                for x, y in mosaicos(7):
                    trabajos.append((capa, 7, f, x, y))
    for anio in range(2001, 2026):
        for f in compuestos16(anio):
            for x, y in mosaicos(9):
                trabajos.append(("MODIS_Terra_L3_NDVI_16Day", 9, f, x, y))
    for anio in range(2001, 2025):
        for x, y in mosaicos(8):
            trabajos.append(("MODIS_Combined_L3_IGBP_Land_Cover_Type_Annual", 8, f"{anio}-01-01", x, y))
    for x, y in mosaicos(12):
        trabajos.append(("Landsat_Human_Built-up_And_Settlement_Extent", 12, "default", x, y))

    def hacer(t):
        capa, z, f, x, y = t
        dest = raiz / capa / f"{f}_{z}_{y}_{x}.png"
        if dest.exists() or (raiz / capa / f"{f}_{z}_{y}_{x}.404").exists():
            return "ya"
        url = (f"{GIBS}/{capa}/default/{f}/GoogleMapsCompatible_Level{z}/{z}/{y}/{x}.png" if f != "default"
               else f"{GIBS}/{capa}/default/GoogleMapsCompatible_Level{z}/{z}/{y}/{x}.png")
        d = bajar(url)
        dest.parent.mkdir(parents=True, exist_ok=True)
        if d is None:
            dest.with_suffix(".404").write_text(url)
            return "404"
        if d == b"":
            return "error"
        dest.write_bytes(d)
        return "ok"

    t0 = time.time()
    cuenta = {}
    with ThreadPoolExecutor(8) as ex:
        for n, r in enumerate(ex.map(hacer, trabajos), 1):
            cuenta[r] = cuenta.get(r, 0) + 1
            if n % 300 == 0:
                print(n, len(trabajos), cuenta, f"{time.time() - t0:.0f}s", flush=True)
    print("fin", cuenta, f"{time.time() - t0:.0f}s")


if __name__ == "__main__":
    main()
