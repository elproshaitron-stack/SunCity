"""Caché de NDVI, cobertura y elevación en una caja amplia para buscar referencias de desierto."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import cache_gibs as C
C.CAJA = (-111.45, 28.75, -110.55, 29.45)
raiz = Path(sys.argv[1])
tr = []
for anio in range(2001, 2020):
    for f in C.compuestos16(anio):
        for x, y in C.mosaicos(9):
            tr.append(("MODIS_Terra_L3_NDVI_16Day", 9, f, x, y))
for anio in range(2001, 2020):
    for x, y in C.mosaicos(8):
        tr.append(("MODIS_Combined_L3_IGBP_Land_Cover_Type_Annual", 8, f"{anio}-01-01", x, y))
for x, y in C.mosaicos(10):
    tr.append(("SRTM_Color_Index", 10, "default", x, y))
from concurrent.futures import ThreadPoolExecutor
def hacer(t):
    capa, z, f, x, y = t
    dest = raiz / capa / f"{f}_{z}_{y}_{x}.png"
    if dest.exists(): return "ya"
    url = (f"{C.GIBS}/{capa}/default/{f}/GoogleMapsCompatible_Level{z if capa!='SRTM_Color_Index' else 12}/{z}/{y}/{x}.png" if f != "default"
           else f"{C.GIBS}/{capa}/default/GoogleMapsCompatible_Level12/{z}/{y}/{x}.png")
    d = C.bajar(url); dest.parent.mkdir(parents=True, exist_ok=True)
    if not d: return "falla"
    dest.write_bytes(d); return "ok"
cuenta = {}
with ThreadPoolExecutor(8) as ex:
    for r in ex.map(hacer, tr): cuenta[r] = cuenta.get(r, 0) + 1
print(len(tr), cuenta)
