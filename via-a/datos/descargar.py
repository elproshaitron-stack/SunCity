"""Descarga una vez los JSON de NASA POWER de las ciudades de la Vía A.

La Vía A los usa como respaldo si la API no responde y para comparar las ciudades entre sí (norte.json, que
hace via-a/procesamiento/resumir.cjs). La lista sale de ciudades.json (via-a/procesamiento/ciudades.py).
Corre en cualquier máquina con internet; solo usa la biblioteca estándar.

Uso:  python via-a/datos/descargar.py              las que falten
      python via-a/datos/descargar.py --todas      todas otra vez
      python via-a/datos/descargar.py mexicali     solo esas
"""
from concurrent.futures import ThreadPoolExecutor
import json, pathlib, sys, time, urllib.request

PARAMS = "T2M_MIN,T2M_MAX,T2M,TS,PRECTOTCORR"
URL = ("https://power.larc.nasa.gov/api/temporal/monthly/point?parameters={p}"
       "&community=AG&longitude={lon:.2f}&latitude={lat:.2f}&format=JSON&start=1981&end=2025")

aqui = pathlib.Path(__file__).resolve().parent
ciudades = json.loads((aqui / "ciudades.json").read_text(encoding="utf-8"))["ciudades"]


def bajar(c):
    for intento in range(4):
        try:
            with urllib.request.urlopen(URL.format(p=PARAMS, lat=c["lat"], lon=c["lon"]), timeout=90) as r:
                datos = json.load(r)
            break
        except Exception as error:
            if intento == 3:
                raise SystemExit(f"{c['id']}: POWER no respondió ({error})")
            time.sleep(4 * (intento + 1))
    faltan = set(PARAMS.split(",")) - set(datos["properties"]["parameter"])
    if faltan:
        raise SystemExit(f"{c['id']}: POWER no trajo {faltan}")
    (aqui / f"{c['id']}.json").write_text(json.dumps(datos, separators=(",", ":")), encoding="utf-8")
    return f"{c['id']}.json guardado"


pedidas = [a for a in sys.argv[1:] if not a.startswith("--")]
if desconocidas := set(pedidas) - {c["id"] for c in ciudades}:
    raise SystemExit(f"No están en ciudades.json: {', '.join(sorted(desconocidas))}")
lista = [c for c in ciudades if c["id"] in pedidas] if pedidas else [c for c in ciudades if "--todas" in sys.argv or not (aqui / f"{c['id']}.json").exists()]
with ThreadPoolExecutor(4) as ex:
    for linea in ex.map(bajar, lista):
        print(linea)
print(f"{len(lista)} descargadas, {len(ciudades)} en total")
