"""Capturas de la escena: python compartido/portada/capturar.py [dirección del servidor] [portada | via-a | via-b …]

La portada enciende la escena real solo en pantallas anchas. Para celulares, navegadores sin WebGL o quien pide menos
movimiento usa estas capturas de esa misma escena, sin retoques. Las dos vías abren igual en pantallas angostas: con la
fotografía de su escena (datos/escena/celular.webp, acostado.webp y tableta.webp), hasta que alguien la enciende
(compartido/vista.js, diferir).

    pip install playwright pillow      (solo para capturar; no hacen falta para verificar ni para usar el sitio)
    python servir.py 8000
    python compartido/portada/capturar.py http://localhost:8000/

Usa el Microsoft Edge instalado, con tarjeta gráfica. Las capturas muestran cifras, así que se rehacen cuando cambian los
datos: capturas.json guarda la huella de los que tenía cada grupo, y verificar.py falla si ya no coinciden. Para revisarlo
sin navegador:

    python compartido/portada/capturar.py --revisar
"""
import hashlib
import io
import json
import sys
from pathlib import Path

AQUI = Path(__file__).resolve().parent
RAIZ = AQUI.parents[1]
HUELLAS = AQUI / "capturas.json"

# De dónde salen los bloques, sus alturas y sus cifras
DATOS_A = [f"via-a/datos/{n}" for n in ("ciudades.json", "norte.json", "siluetas.geojson")]
DATOS_B = [f"via-b/datos/reales/{n}" for n in ("nombres.json", "resultados.csv", "sectores.geojson")]
DATOS = {"portada": DATOS_A + DATOS_B, "via-a": DATOS_A, "via-b": DATOS_B}

PASOS = ("planeta", "norte", "hermosillo")
# Sufijo del archivo, ventana, densidad, ancho final y calidad. Ventanas altas: en un monitor de escritorio se recorta por los lados, no por arriba
PORTADA = (("", (430, 932), 2, 860, 56), ("-ancha", (1440, 900), 1.5, 2000, 52))
# Con lo que abre cada vía en pantallas angostas: nombre, ventana, densidad, ancho final y calidad
VIAS = (("celular", (430, 932), 2, 760, 52), ("acostado", (844, 390), 2, 1400, 50), ("tableta", (820, 1180), 1.5, 1180, 48))
# De la página solo quedan el suelo, los bloques, su luz y sus nombres: lo demás lo pone ella encima. Sin anillo en el lugar
# elegido, porque la fotografía sirve para cualquiera
SOLO_ESCENA = """
  sc-barra, sc-pie, .lectura, .escenario > :not(#mapa, .resplandor, .rotulos), .escenario > :not(#mapa, .resplandor, .rotulos) * { visibility: hidden !important; }
  .rotulo--elegido .rotulo-pieza { box-shadow: inset 0 0 0 1px var(--linea) !important; }
"""


def huella(ruta):
    """Del contenido, sin distinguir los finales de línea que cada sistema le pone a un archivo de texto."""
    return hashlib.sha256((RAIZ / ruta).read_bytes().replace(b"\r\n", b"\n")).hexdigest()


def huellas(grupo):
    return {ruta: huella(ruta) for ruta in DATOS[grupo]}


def revisar():
    """0 si todas las capturas se hicieron con los datos que hay; 1 si alguna muestra otros."""
    guardadas = json.loads(HUELLAS.read_text(encoding="utf-8"))
    viejas = {g: [r for r, h in huellas(g).items() if guardadas.get(g, {}).get(r) != h] for g in DATOS}
    for grupo, rutas in viejas.items():
        if rutas:
            print(f"Las capturas de {grupo} se hicieron con otros datos: cambió {', '.join(rutas)}")
    if any(viejas.values()):
        print("Hay que rehacerlas: python compartido/portada/capturar.py http://localhost:8000/")
        return 1
    print(f"Capturas al día con los datos: {', '.join(DATOS)}")
    return 0


def guardar(pagina, destino, salida, calidad):
    from PIL import Image
    img = Image.open(io.BytesIO(pagina.screenshot())).convert("RGB")
    img = img.resize((salida, round(img.height * salida / img.width)), Image.LANCZOS)
    img.save(destino, "WEBP", quality=calidad, method=6)
    print(f"{destino.relative_to(RAIZ).as_posix()}: {img.width} × {img.height}, {destino.stat().st_size / 1024:.0f} KB")


def capturar(sitio, grupos):
    from playwright.sync_api import sync_playwright
    antes = {g: huellas(g) for g in grupos}
    with sync_playwright() as p:
        nav = p.chromium.launch(channel="msedge", args=["--ignore-gpu-blocklist", "--enable-gpu"])

        def abrir(ruta, ventana, densidad):
            pagina = nav.new_page(viewport={"width": ventana[0], "height": ventana[1]}, device_scale_factor=densidad)
            pagina.goto(f"{sitio}{ruta}")
            return pagina

        for grupo in grupos:
            if grupo == "portada":
                for sufijo, ventana, densidad, salida, calidad in PORTADA:
                    for paso, nombre in enumerate(PASOS):
                        pagina = abrir(f"?captura={paso}", ventana, densidad)
                        pagina.wait_for_selector("#viaje[data-lista]", state="attached", timeout=60000)
                        pagina.wait_for_timeout(1500)
                        guardar(pagina, AQUI / f"{nombre}{sufijo}.webp", salida, calidad)
                        pagina.close()
                continue
            for nombre, ventana, densidad, salida, calidad in VIAS:
                pagina = abrir(f"{grupo}/", ventana, densidad)
                pagina.click("#encender")
                pagina.wait_for_selector(".escenario[data-viva]", timeout=60000)
                pagina.wait_for_timeout(4000)  # la pasada del satélite levanta los bloques y la cámara se detiene
                pagina.add_style_tag(content=SOLO_ESCENA)
                pagina.wait_for_timeout(500)
                guardar(pagina, RAIZ / grupo / "datos" / "escena" / f"{nombre}.webp", salida, calidad)
                pagina.close()
        nav.close()
    previas = json.loads(HUELLAS.read_text(encoding="utf-8")) if HUELLAS.exists() else {}
    HUELLAS.write_text(json.dumps({g: antes.get(g) or previas.get(g, {}) for g in DATOS}, indent=2) + "\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    if "--revisar" in sys.argv:
        raise SystemExit(revisar())
    pedidos = [a for a in sys.argv[1:] if a in DATOS]
    capturar(next((a for a in sys.argv[1:] if a not in DATOS), "http://localhost:8000/"), pedidos or list(DATOS))
