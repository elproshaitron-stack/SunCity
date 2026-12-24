/*
 * SunCity · Temperatura de la superficie de noche (MODIS Terra, MOD11A2) desde NASA GIBS
 *
 * GIBS publica el compuesto de 8 días de MOD11A2 como mosaicos PNG abiertos, sin clave y con CORS.
 * Cada color de esos mosaicos corresponde a un intervalo de 0.6 K según la paleta oficial de GIBS,
 * así que leer el color de un píxel da la temperatura con ±0.3 K. El mosaico de nivel 7 tiene
 * píxeles de unos 1.1 km en Hermosillo: la misma escala que el producto.
 *
 * Es una lectura descriptiva de un periodo, no la serie del cálculo de tendencia (eso lo hace
 * via-b/procesamiento con Earth Engine y los filtros de calidad de docs/04-DATOS-Y-APIS.md).
 *
 *   import * as LST from '../compartido/lst-noche.js';
 *   LST.CAPA, LST.urlMosaicos(fecha), LST.periodos(anio, meses), LST.paleta()
 *   await LST.valorEn(fecha, lon, lat)        → °C o null
 *   await LST.rejilla(fecha, area)            → valores crudos de las celdas del área
 *   await LST.imagen(fecha, area, {color})    → una celda por píxel, lista para el mapa
 *   await LST.mediaEn(fecha, geometriaGeoJSON) → {media, n, total, cobertura} (media ponderada por área, D23)
 */

export const CAPA = 'MODIS_Terra_L3_Land_Surface_Temp_8Day_Night';
export const NIVEL = 7; // GoogleMapsCompatible_Level7
const RAIZ = 'https://gibs.earthdata.nasa.gov';
const PALETA = `${RAIZ}/colormaps/v1.3/MODIS_Land_Surface_Temp.xml`;
export const ATRIBUCION = '<a href="https://nasa-gibs.github.io/gibs-api-docs/" target="_blank" rel="noopener">NASA GIBS</a> · MODIS Terra MOD11A2';

export function urlMosaicos(fecha) {
  return `${RAIZ}/wmts/epsg3857/best/${CAPA}/default/${fecha}/GoogleMapsCompatible_Level${NIVEL}/{z}/{y}/{x}.png`;
}

const iso = d => d.toISOString().slice(0, 10);

/* Nada espera sin fin a un servidor que no contesta, y lo que falla no se guarda: al reintentar se vuelve a pedir.
   GIBS responde 404 de vez en cuando a una semana que sí tiene, así que se pide una segunda vez antes de darla por perdida.
   El error lleva `estado` (404, 500…) cuando el servidor sí contestó. */
const ESPERA = 20000;
async function pedir(url, que) {
  for (let intento = 1; ; intento++) {
    try {
      const r = await fetch(url, {signal: AbortSignal.timeout(ESPERA), cache: intento > 1 ? 'reload' : 'default'});
      if (r.ok) return r;
      throw Object.assign(new Error(`${que}: ${r.status}`), {estado: r.status});
    } catch (error) {
      if (intento === 2 || error.name === 'TimeoutError') throw error;
      await new Promise(seguir => setTimeout(seguir, 700));
    }
  }
}

/* Periodos de 8 días de MOD11A2: empiezan el día 1, 9, 17… de cada año (el último es más corto).
   Devuelve los que empiezan en los meses pedidos (1 a 12). */
export function periodos(anio, meses = [6, 7, 8]) {
  const lista = [];
  for (let dia = 1; dia <= 366; dia += 8) {
    const inicio = new Date(Date.UTC(anio, 0, dia));
    if (inicio.getUTCFullYear() !== anio) break;
    const fin = new Date(Math.min(Date.UTC(anio, 0, dia + 7), Date.UTC(anio, 11, 31)));
    if (meses.includes(inicio.getUTCMonth() + 1)) lista.push({inicio: iso(inicio), fin: iso(fin)});
  }
  return lista;
}

/* Paleta: color "r,g,b" → °C (centro del intervalo). También la lista ordenada, para la leyenda. */
let paletaPromesa = null;
export function paleta() {
  if (paletaPromesa) return paletaPromesa;
  paletaPromesa = pedir(PALETA, 'Paleta de GIBS').then(r => r.text()).then(texto => {
    const xml = new DOMParser().parseFromString(texto, 'text/xml');
    const porColor = new Map(), lista = [];
    xml.querySelectorAll('ColorMap[title="Land Surface Temperature"] ColorMapEntry').forEach(e => {
      const [a, b] = (e.getAttribute('value').match(/[\d.]+/g) || []).map(Number);
      if (!Number.isFinite(a) || !Number.isFinite(b)) return;
      const c = (a + b) / 2 - 273.15;
      porColor.set(e.getAttribute('rgb'), c);
      lista.push({rgb: e.getAttribute('rgb'), c});
    });
    if (!porColor.size) throw new Error('La paleta de GIBS vino vacía.');
    return {porColor, lista};
  });
  paletaPromesa.catch(() => { paletaPromesa = null; });
  return paletaPromesa;
}

/* Mosaicos decodificados, por fecha y posición */
const mosaicos = new Map();
function mosaico(fecha, x, y) {
  const clave = `${fecha}/${x}/${y}`;
  if (!mosaicos.has(clave)) {
    const url = urlMosaicos(fecha).replace('{z}', NIVEL).replace('{y}', y).replace('{x}', x);
    const leido = Promise.all([pedir(url, 'Mosaico de GIBS').then(r => r.blob()).then(b => createImageBitmap(b)), paleta()]).then(([img, {porColor}]) => {
      const lienzo = document.createElement('canvas');
      lienzo.width = img.width; lienzo.height = img.height;
      const ctx = lienzo.getContext('2d', {willReadFrequently: true});
      ctx.drawImage(img, 0, 0);
      const px = ctx.getImageData(0, 0, img.width, img.height).data;
      const valores = new Float32Array(img.width * img.height).fill(NaN);
      for (let i = 0, k = 0; i < px.length; i += 4, k++) {
        if (px[i + 3] === 0) continue;
        const c = porColor.get(`${px[i]},${px[i + 1]},${px[i + 2]}`);
        if (c !== undefined) valores[k] = c;
      }
      return {ancho: img.width, valores};
    });
    mosaicos.set(clave, leido);
    leido.catch(() => mosaicos.delete(clave));
  }
  return mosaicos.get(clave);
}

// Coordenadas de mosaico (fraccionarias) en el nivel fijo
function aMosaico(lon, lat) {
  const n = 2 ** NIVEL, r = lat * Math.PI / 180;
  return [(lon + 180) / 360 * n, (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n];
}
function aLonLat(tx, ty) {
  const n = 2 ** NIVEL;
  return [tx / n * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - 2 * ty / n))) * 180 / Math.PI];
}

export async function valorEn(fecha, lon, lat) {
  const [tx, ty] = aMosaico(lon, lat);
  const x = Math.floor(tx), y = Math.floor(ty);
  const m = await mosaico(fecha, x, y);
  const v = m.valores[Math.floor((ty - y) * m.ancho) * m.ancho + Math.floor((tx - x) * m.ancho)];
  return Number.isFinite(v) ? v : null;
}

/* Escala propia para ver diferencias de pocos grados: de noche fresca (azul) a noche caliente (rojo).
   Colores de dato, no de interfaz; legibles para daltonismo rojo-verde porque varían también en luz. */
export const ESCALA = ['#253a7a', '#4a6fb0', '#9bbad1', '#f1e6c2', '#f3b166', '#de6a35', '#a5261b'];
const rgbDe = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const PARADAS = ESCALA.map(rgbDe);
// El mismo color como texto CSS, para quien pinta con atributos (SVG del zoom de ECOSTRESS)
export const colorCss = t => `rgb(${colorPara(t).join(',')})`;
const enParadas = (paradas, t) => {
  const x = Math.min(1, Math.max(0, t)) * (paradas.length - 1), i = Math.min(paradas.length - 2, Math.floor(x)), f = x - i;
  return paradas[i].map((v, k) => Math.round(v + (paradas[i + 1][k] - v) * f));
};
export const colorPara = t => enParadas(PARADAS, t);

/* Escala de la escena nocturna (D29): de la pizarra del desierto frío a la brasa y lo incandescente. La luz sube
   de forma pareja de un extremo al otro, así que se lee igual con daltonismo o en gris. */
export const ESCALA_CALOR = ['#24404f', '#47505f', '#84505e', '#c95a49', '#f58550', '#ffbc85', '#fff0df'];
const PARADAS_CALOR = ESCALA_CALOR.map(rgbDe);
export const colorCalor = t => enParadas(PARADAS_CALOR, t);
export const aCss = rgb => `rgb(${rgb.join(',')})`;   // [r, g, b] como texto CSS
export const calorCss = t => aCss(colorCalor(t));

/* Valores en °C de las celdas que cubren [oeste, sur, este, norte], sin tocar la rejilla. Devuelve
   {i0, j0, ancho, alto, valores}: i0 y j0 son la columna y la fila globales (nivel 7, 32768 por vuelta) de la
   celda noroeste; valores va por filas y trae NaN donde no hay dato (nubes o hueco del compuesto). */
export async function rejilla(fecha, [oeste, sur, este, norte]) {
  const lado = 256, [x0, y0] = aMosaico(oeste, norte), [x1, y1] = aMosaico(este, sur);
  const i0 = Math.floor(x0 * lado), j0 = Math.floor(y0 * lado), i1 = Math.floor(x1 * lado), j1 = Math.floor(y1 * lado);
  const ancho = i1 - i0 + 1, alto = j1 - j0 + 1, valores = new Float32Array(ancho * alto).fill(NaN);
  const pedidos = [];
  for (let mx = Math.floor(i0 / lado); mx <= Math.floor(i1 / lado); mx++) for (let my = Math.floor(j0 / lado); my <= Math.floor(j1 / lado); my++) {
    pedidos.push(mosaico(fecha, mx, my).then(m => {
      for (let j = Math.max(j0, my * lado); j <= Math.min(j1, my * lado + lado - 1); j++) for (let i = Math.max(i0, mx * lado); i <= Math.min(i1, mx * lado + lado - 1); i++) {
        valores[(j - j0) * ancho + i - i0] = m.valores[(j - my * lado) * m.ancho + i - mx * lado];
      }
    }));
  }
  await Promise.all(pedidos);
  return {i0, j0, ancho, alto, valores};
}

/* Imagen del área [oeste, sur, este, norte], una celda por píxel. Sin opciones usa ESCALA entre los percentiles 2 y 98
   del periodo; con `color` (°C → [r, g, b, a] o null), los colores que diga quien llama.
   Devuelve {url, coordenadas (esquinas para una fuente image de MapLibre), rango: [min, max], n} */
export async function imagen(fecha, area, {color = null} = {}) {
  const {i0, j0, ancho, alto, valores} = await rejilla(fecha, area);
  const validos = Array.from(valores).filter(Number.isFinite).sort((a, b) => a - b);
  if (!validos.length) return {url: null, coordenadas: null, rango: null, n: 0};
  const pct = q => validos[Math.min(validos.length - 1, Math.floor(q * validos.length))];
  let min = Math.floor(pct(.02)), max = Math.ceil(pct(.98));
  if (max - min < 2) { min -= 1; max += 1; }
  const lienzo = document.createElement('canvas');
  lienzo.width = ancho; lienzo.height = alto;
  const ctx = lienzo.getContext('2d'), datos = ctx.createImageData(ancho, alto);
  valores.forEach((v, k) => {
    if (!Number.isFinite(v)) return;
    const c = color ? color(v) : colorPara((v - min) / (max - min));
    if (c) datos.data.set([c[0], c[1], c[2], c[3] ?? 255], k * 4);
  });
  ctx.putImageData(datos, 0, 0);
  const esquina = (i, j) => aLonLat((i0 + i) / 256, (j0 + j) / 256);
  return {
    url: lienzo.toDataURL('image/png'),
    coordenadas: [esquina(0, 0), esquina(ancho, 0), esquina(ancho, alto), esquina(0, alto)],
    rango: [min, max],
    n: validos.length
  };
}

// Recorte de un anillo con un rectángulo (Sutherland-Hodgman). El rectángulo es convexo, así que el área
// del resultado es exacta aunque queden aristas sobre el borde del rectángulo.
function recortar(anillo, [x0, y0, x1, y1]) {
  let puntos = anillo;
  const lados = [[p => p[0] >= x0, (a, b) => [x0, a[1] + (b[1] - a[1]) * (x0 - a[0]) / (b[0] - a[0])]],
    [p => p[0] <= x1, (a, b) => [x1, a[1] + (b[1] - a[1]) * (x1 - a[0]) / (b[0] - a[0])]],
    [p => p[1] >= y0, (a, b) => [a[0] + (b[0] - a[0]) * (y0 - a[1]) / (b[1] - a[1]), y0]],
    [p => p[1] <= y1, (a, b) => [a[0] + (b[0] - a[0]) * (y1 - a[1]) / (b[1] - a[1]), y1]]];
  for (const [dentroDe, cruce] of lados) {
    const entrada = puntos; puntos = [];
    for (let k = 0; k < entrada.length; k++) {
      const a = entrada[(k + entrada.length - 1) % entrada.length], b = entrada[k];
      if (dentroDe(b)) { if (!dentroDe(a)) puntos.push(cruce(a, b)); puntos.push(b); }
      else if (dentroDe(a)) puntos.push(cruce(a, b));
    }
    if (!puntos.length) return 0;
  }
  let area = 0;
  for (let k = 0; k < puntos.length; k++) {
    const [xa, ya] = puntos[k], [xb, yb] = puntos[(k + 1) % puntos.length];
    area += xa * yb - xb * ya;
  }
  return Math.abs(area) / 2;
}

/* Media ponderada por área (D23): cada píxel de la rejilla de GIBS pesa por la parte de su superficie
   que cae dentro del polígono (Polygon o MultiPolygon, con huecos). La rejilla no se modifica.
   Devuelve la media, las celdas con dato y tocadas, y la cobertura: fracción del área con dato. */
export async function mediaEn(fecha, geometria) {
  const poligonos = geometria.type === 'MultiPolygon' ? geometria.coordinates : [geometria.coordinates];
  const pesos = new Map();
  for (const anillos of poligonos) {
    const xs = anillos[0].map(p => p[0]), ys = anillos[0].map(p => p[1]);
    const [x0, y0] = aMosaico(Math.min(...xs), Math.max(...ys));
    const [x1, y1] = aMosaico(Math.max(...xs), Math.min(...ys));
    const a = 256;
    for (let gx = Math.floor(x0 * a); gx <= Math.floor(x1 * a); gx++) for (let gy = Math.floor(y0 * a); gy <= Math.floor(y1 * a); gy++) {
      const [oeste, norte] = aLonLat(gx / a, gy / a), [este, sur] = aLonLat((gx + 1) / a, (gy + 1) / a);
      const caja = [oeste, sur, este, norte];
      // Fracción de la celda dentro del polígono (área en grados; dentro de una celda la escala es constante)
      const w = (recortar(anillos[0], caja) - anillos.slice(1).reduce((s, h) => s + recortar(h, caja), 0)) / ((este - oeste) * (norte - sur));
      if (w > 1e-9) pesos.set(`${gx},${gy}`, (pesos.get(`${gx},${gy}`) || 0) + w);
    }
  }
  let suma = 0, pesoDato = 0, pesoTotal = 0, n = 0;
  for (const [clave, w] of pesos) {
    const [gx, gy] = clave.split(',').map(Number);
    const m = await mosaico(fecha, Math.floor(gx / 256), Math.floor(gy / 256));
    const v = m.valores[((gy % 256) * m.ancho / 256 | 0) * m.ancho + ((gx % 256) * m.ancho / 256 | 0)];
    pesoTotal += w;
    if (Number.isFinite(v)) { suma += w * v; pesoDato += w; n++; }
  }
  return {media: pesoDato ? suma / pesoDato : null, n, total: pesos.size, cobertura: pesoTotal ? pesoDato / pesoTotal : 0,
    celdasEquivalentes: pesoTotal};
}
