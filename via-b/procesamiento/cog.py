"""Lector mínimo de GeoTIFF optimizados para la nube (COG), con la biblioteca estándar y numpy (D25).

Lee solo la cabecera y los mosaicos internos que cubren una ventana, con peticiones HTTP `Range`. Soporta lo que
publican Planetary Computer para MODIS y Copernicus DEM: TIFF clásico o BigTIFF, en mosaicos, una banda, sin comprimir
o con deflate, y predictores 1 (ninguno), 2 (horizontal) y 3 (punto flotante). Cualquier otra cosa se detiene con un
error claro en lugar de leer mal.

    ventana = leer_ventana(url, fila0, fila1, col0, col1)   # numpy, filas [fila0, fila1) y columnas [col0, col1)
"""
import struct
import time
import urllib.error
import urllib.request
import zlib

import numpy as np

AGENTE = "SunCity-procesamiento/1.0"
TIPOS = {1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8, 16: 8, 17: 8, 18: 8}
FORMATO = {1: "B", 2: "B", 3: "H", 4: "I", 6: "b", 7: "B", 8: "h", 9: "i", 11: "f", 12: "d", 16: "Q", 17: "q", 18: "Q"}


def pedir(url, desde=None, hasta=None, intentos=5):
    """Bytes [desde, hasta] (inclusivo) de la URL, o el archivo completo si no se dan."""
    for i in range(intentos):
        try:
            cab = {"User-Agent": AGENTE}
            if desde is not None:
                cab["Range"] = f"bytes={desde}-{hasta}"
            with urllib.request.urlopen(urllib.request.Request(url, headers=cab), timeout=120) as r:
                datos = r.read()
                if desde is not None and r.status == 200:  # el servidor ignoró el rango
                    datos = datos[desde:hasta + 1]
                return datos
        except urllib.error.HTTPError as e:
            if e.code in (400, 403, 404) or i == intentos - 1:
                raise
        except Exception:
            if i == intentos - 1:
                raise
        time.sleep(2 * (i + 1))


class Cabecera:
    """Etiquetas del primer IFD (la imagen de resolución completa en un COG)."""

    def __init__(self, url, leer=pedir):
        self.url, self._leer = url, leer
        self._buf = leer(url, 0, 16383)  # el IFD de un COG está al principio; si hace falta más, _bytes amplía
        orden = self._buf[:2]
        if orden not in (b"II", b"MM"):
            raise ValueError(f"{url}: no es un TIFF")
        self.e = "<" if orden == b"II" else ">"
        version = struct.unpack(self.e + "H", self._buf[2:4])[0]
        self.big = version == 43
        if version not in (42, 43):
            raise ValueError(f"{url}: versión TIFF {version} no soportada")
        primero = struct.unpack(self.e + ("Q" if self.big else "I"), self._buf[8:16] if self.big else self._buf[4:8])[0]
        self.etiquetas = self._ifd(primero)
        g = self.etiquetas.get
        self.ancho, self.alto = g(256)[0], g(257)[0]
        self.bits = g(258)[0]
        self.compresion = g(259, [1])[0]
        self.predictor = g(317, [1])[0]
        self.formato = g(339, [1])[0]
        self.muestras = g(277, [1])[0]
        if 322 not in self.etiquetas:
            raise ValueError(f"{url}: el TIFF no está en mosaicos")
        self.tw, self.th = g(322)[0], g(323)[0]
        self.desplaz, self.tamanos = g(324), g(325)
        nodata = g(42113)
        self.nodata = float(nodata.rstrip("\x00")) if isinstance(nodata, str) and nodata.strip("\x00") else None
        if self.muestras != 1:
            raise ValueError(f"{url}: {self.muestras} bandas; se espera 1")
        if self.compresion not in (1, 8, 32946):
            raise ValueError(f"{url}: compresión {self.compresion} no soportada")
        if self.predictor not in (1, 2, 3):
            raise ValueError(f"{url}: predictor {self.predictor} no soportado")
        clase = {1: "u", 2: "i", 3: "f"}[self.formato]
        self.dtype = np.dtype(f"{self.e}{clase}{self.bits // 8}")
        self.columnas_mosaico = -(-self.ancho // self.tw)
        # Geotransformación (si la hay): ModelTiepoint y ModelPixelScale
        self.origen = (g(33922)[3], g(33922)[4]) if 33922 in self.etiquetas else None
        self.escala = (g(33550)[0], g(33550)[1]) if 33550 in self.etiquetas else None

    def _bytes(self, desde, n):
        if desde + n > len(self._buf):
            extra = self._leer(self.url, len(self._buf), max(desde + n, len(self._buf) + 65536) - 1)
            self._buf += extra
        return self._buf[desde:desde + n]

    def _ifd(self, desde):
        e, big = self.e, self.big
        n = struct.unpack(e + ("Q" if big else "H"), self._bytes(desde, 8 if big else 2))[0]
        tam_entrada = 20 if big else 12
        base = desde + (8 if big else 2)
        etiquetas = {}
        for k in range(n):
            ent = self._bytes(base + k * tam_entrada, tam_entrada)
            if big:
                tag, tipo, cuenta = struct.unpack(e + "HHQ", ent[:12]); valor = ent[12:20]; cabe = 8
            else:
                tag, tipo, cuenta = struct.unpack(e + "HHI", ent[:8]); valor = ent[8:12]; cabe = 4
            ancho = TIPOS.get(tipo, 1) * cuenta
            if ancho > cabe:
                pos = struct.unpack(e + ("Q" if big else "I"), valor)[0]
                valor = self._bytes(pos, ancho)
            if tipo == 2:
                etiquetas[tag] = valor[:cuenta].decode("latin-1")
            elif tipo in (5, 10):
                nums = struct.unpack(e + ("I" if tipo == 5 else "i") * (2 * cuenta), valor[:8 * cuenta])
                etiquetas[tag] = [nums[2 * i] / nums[2 * i + 1] for i in range(cuenta)]
            else:
                etiquetas[tag] = list(struct.unpack(e + FORMATO.get(tipo, "B") * cuenta, valor[:ancho]))
        return etiquetas

    def bytes_mosaicos(self, claves, hueco_max=65536):
        """Bytes comprimidos de varios mosaicos {(fila, col): bytes}, juntando en una petición los que están seguidos
        en el archivo (los de una misma fila de un COG lo están). Cada petición cuesta sobre todo latencia."""
        lista = sorted(((self.desplaz[f * self.columnas_mosaico + c], self.tamanos[f * self.columnas_mosaico + c], (f, c))
                        for f, c in claves), key=lambda x: x[0])
        grupos = []
        for desde, n, clave in lista:
            if n == 0:
                continue
            if grupos and desde - grupos[-1]["fin"] <= hueco_max:
                grupos[-1]["fin"] = max(grupos[-1]["fin"], desde + n); grupos[-1]["partes"].append((desde, n, clave))
            else:
                grupos.append({"ini": desde, "fin": desde + n, "partes": [(desde, n, clave)]})
        salida = {clave: b"" for _, _, clave in lista}
        for g in grupos:
            bloque = self._leer(self.url, g["ini"], g["fin"] - 1)
            for desde, n, clave in g["partes"]:
                salida[clave] = bloque[desde - g["ini"]:desde - g["ini"] + n]
        return salida

    def decodificar(self, datos):
        if not datos:
            return np.zeros((self.th, self.tw), self.dtype.newbyteorder("="))
        if self.compresion in (8, 32946):
            datos = zlib.decompress(datos)
        if self.predictor == 3:
            # Punto flotante (TIFF Tech Note 3): diferencias sobre toda la fila de bytes; los bytes van por planos,
            # del más significativo al menos significativo, sin importar el orden del archivo
            nb = self.dtype.itemsize
            b = np.frombuffer(datos, np.uint8).reshape(self.th, nb * self.tw)
            b = np.cumsum(b, axis=1, dtype=np.uint8).reshape(self.th, nb, self.tw)
            b = np.ascontiguousarray(b.transpose(0, 2, 1))
            return b.view(np.dtype(">" + self.dtype.str[1:])).reshape(self.th, self.tw).astype(self.dtype.newbyteorder("="))
        a = np.frombuffer(datos, self.dtype).reshape(self.th, self.tw)
        if self.predictor == 2:
            a = np.cumsum(a, axis=1, dtype=a.dtype)
        return a.astype(self.dtype.newbyteorder("="))


def leer_ventana(url, f0, f1, c0, c1, cabecera=None, leer=pedir):
    """Ventana [f0, f1) × [c0, c1) de la imagen de resolución completa del COG."""
    cab = cabecera or Cabecera(url, leer)
    if not (0 <= f0 < f1 <= cab.alto and 0 <= c0 < c1 <= cab.ancho):
        raise ValueError(f"ventana fuera de la imagen de {cab.alto} × {cab.ancho}")
    salida = np.empty((f1 - f0, c1 - c0), cab.dtype.newbyteorder("="))
    claves = [(mf, mc) for mf in range(f0 // cab.th, (f1 - 1) // cab.th + 1)
              for mc in range(c0 // cab.tw, (c1 - 1) // cab.tw + 1)]
    crudos = cab.bytes_mosaicos(claves)
    for mf, mc in claves:
        m = cab.decodificar(crudos[(mf, mc)])
        a0, a1 = max(f0, mf * cab.th), min(f1, (mf + 1) * cab.th)
        b0, b1 = max(c0, mc * cab.tw), min(c1, (mc + 1) * cab.tw)
        salida[a0 - f0:a1 - f0, b0 - c0:b1 - c0] = m[a0 - mf * cab.th:a1 - mf * cab.th, b0 - mc * cab.tw:b1 - mc * cab.tw]
    return salida
