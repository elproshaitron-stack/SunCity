"""Capturas de la portada: python compartido/portada/capturar.py [dirección del servidor]

La portada enciende la escena real solo en pantallas anchas. Para celulares, navegadores sin WebGL o quien pide menos
movimiento usa estas capturas de esa misma escena, sin retoques. Se rehacen cuando cambian los datos o la escena:

    python servir.py 8000
    python compartido/portada/capturar.py http://localhost:8000/

Necesita Playwright y Pillow, solo para desarrollo (D19), y una tarjeta gráfica o SwiftShader.
"""
import io
import sys
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

AQUI = Path(__file__).resolve().parent
SITIO = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8000/"
PASOS = ("planeta", "norte", "hermosillo")
# sufijo, ventana, densidad, ancho final y calidad
TAMANOS = (("", (430, 932), 2, 860, 60), ("-ancha", (1600, 1000), 1.25, 2000, 60))
if len(sys.argv) > 2:  # solo un tamaño: celular o ancha
    TAMANOS = [t for t in TAMANOS if (t[0] == "") == (sys.argv[2] == "celular")]

with sync_playwright() as p:
    nav = p.chromium.launch(channel="msedge", args=["--ignore-gpu-blocklist", "--enable-gpu"])
    for sufijo, (ancho, alto), densidad, salida, calidad in TAMANOS:
        for paso, nombre in enumerate(PASOS):
            pagina = nav.new_page(viewport={"width": ancho, "height": alto}, device_scale_factor=densidad)
            pagina.goto(f"{SITIO}?captura={paso}")
            pagina.wait_for_selector("#viaje[data-lista]", state="attached", timeout=60000)
            pagina.wait_for_timeout(1500)
            img = Image.open(io.BytesIO(pagina.screenshot())).convert("RGB")
            img = img.resize((salida, round(img.height * salida / img.width)), Image.LANCZOS)
            destino = AQUI / f"{nombre}{sufijo}.webp"
            img.save(destino, "WEBP", quality=calidad, method=6)
            print(f"{destino.name}: {img.width} × {img.height}, {destino.stat().st_size / 1024:.0f} KB")
            pagina.close()
    nav.close()
