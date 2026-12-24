"""Comprueba los archivos de terceros que sirve el sitio (C3), sin red ni dependencias.

    python pruebas/verificar_vendor.py [carpeta_vendor]

Compara cada archivo con la huella de compartido/vendor/manifest.json, que dice también de dónde salió. Detecta cambios
accidentales, archivos que faltan o que nadie inventarió, y hojas de estilo que pidan algo de fuera. No protege contra
quien cambie a la vez el archivo y su huella: eso se ve en la revisión del PR.
"""
import hashlib
import json
from pathlib import Path
import re
import sys

VENDOR = Path(__file__).resolve().parents[1] / 'compartido' / 'vendor'
SIN_INVENTARIO = {'manifest.json', 'LICENCIAS.md'}
TEXTO = {'.js', '.css', '.txt'}
URL_CSS = re.compile(r'''url\(\s*["']?([^"')]+)["']?\s*\)''', re.I)


def contenido(ruta):
    """Los bytes del archivo; en los de texto, con finales de línea LF: Git los cambia en Windows."""
    datos = ruta.read_bytes()
    return datos.replace(b'\r\n', b'\n') if ruta.suffix in TEXTO else datos


def revisar(carpeta=VENDOR):
    carpeta = Path(carpeta).resolve()
    errores = []
    inventario = {}
    for archivo in json.loads((carpeta / 'manifest.json').read_text(encoding='utf-8'))['archivos']:
        nombre = archivo['ruta']
        ruta = (carpeta / nombre).resolve()
        if nombre in inventario or not ruta.is_relative_to(carpeta):
            errores.append(f'ruta repetida o fuera de la carpeta: {nombre}')
            continue
        inventario[nombre] = archivo
        if not (archivo.get('origen') or archivo.get('propio')):
            errores.append(f'no dice de dónde salió: {nombre}')
        if not ruta.is_file():
            errores.append(f'falta: {nombre}')
            continue
        datos = contenido(ruta)
        if len(datos) != archivo['bytes'] or hashlib.sha256(datos).hexdigest() != archivo['sha256']:
            errores.append(f'no es el archivo inventariado: {nombre}')
    presentes = {r.relative_to(carpeta).as_posix() for r in carpeta.rglob('*') if r.is_file()}
    errores += [f'sin inventariar: {n}' for n in sorted(presentes - set(inventario) - SIN_INVENTARIO)]

    for ruta in sorted(carpeta.rglob('*.css')):
        css = ruta.read_text(encoding='utf-8')
        if re.search(r'@import\b', css, re.I):
            errores.append(f'{ruta.name} importa otra hoja de estilo')
        for url in URL_CSS.findall(css):
            if not url.startswith('data:') and not (ruta.parent / url).is_file():
                errores.append(f'{ruta.name} pide algo que no está en la carpeta: {url[:80]}')

    # Cada familia y MapLibre van con su licencia
    familias = {a['familia'] for a in inventario.values() if a['ruta'].endswith('.woff2')}
    con_licencia = {a['familia'] for n, a in inventario.items() if 'OFL-' in n and (carpeta / n).is_file()
                    and 'SIL OPEN FONT LICENSE Version 1.1' in (carpeta / n).read_text(encoding='utf-8')}
    errores += [f'falta la licencia de {f}' for f in sorted(familias - con_licencia)]
    if 'maplibre/LICENSE.txt' not in presentes & set(inventario):
        errores.append('falta la licencia de MapLibre')
    return errores, len(inventario)


def main():
    try:
        errores, total = revisar(sys.argv[1] if len(sys.argv) > 1 else VENDOR)
    except (OSError, ValueError, KeyError, TypeError) as error:
        errores, total = [f'no se pudo leer el inventario: {error!r}'], 0
    for error in errores:
        print(f'FALLA {error}')
    print(f'{total} archivos de terceros, ' + (f'{len(errores)} errores' if errores else 'todos iguales a los inventariados'))
    return 1 if errores else 0


if __name__ == '__main__':
    if hasattr(sys.stdout, 'reconfigure'):
        sys.stdout.reconfigure(encoding='utf-8')
    raise SystemExit(main())
