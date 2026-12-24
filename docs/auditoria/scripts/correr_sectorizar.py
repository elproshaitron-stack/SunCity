"""Corre el sectorizar.py del repo con parámetros cambiados, sin tocar su configuración.

Uso: python correr_sectorizar.py '{"radio_centro_km": 3}' CARPETA_SALIDA
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / "via-b" / "procesamiento" / "sectorizacion"))
import comun  # noqa: E402
import sectorizar  # noqa: E402

cfg = comun.cargar_ciudad("hermosillo")
cfg.update(json.loads(sys.argv[1]))
sectorizar.cargar_ciudad = lambda clave: cfg
salida = Path(sys.argv[2]); salida.mkdir(parents=True, exist_ok=True)
sys.argv = ["sectorizar.py", "--salida", str(salida)]
sectorizar.main()
