/*
 * SunCity · Piezas comunes de las páginas con escena (tema térmico, D29)
 * DOM, cifras y preferencias de quien mira. Sin dependencias.
 */
export const $ = id => document.getElementById(id);
export const crear = (etiqueta, clase, texto) => {
  const el = document.createElement(etiqueta);
  if (clase) el.className = clase;
  if (texto != null) el.textContent = texto;
  return el;
};
// Los colores salen de tokens.css (MapLibre y WebGL necesitan el valor, no var()). El tema va en <body>
export const token = nombre => getComputedStyle(document.body).getPropertyValue(nombre).trim();
/** Un tamaño de letra en px, para los nombres del mapa: MapLibre no lee CSS. Sigue a la letra que cada quien puso en su navegador. */
export const tokenPx = nombre => parseFloat(token(nombre)) * parseFloat(getComputedStyle(document.documentElement).fontSize);
/** El mismo token como [r, g, b] de 0 a 1, para WebGL. */
export const tokenRGB = nombre => { const h = token(nombre).slice(1); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255); };
export const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
// Con 900 px o más las piezas flotan sobre la escena; con menos, suben por encima de ella
export const ancha = () => matchMedia('(min-width: 900px)').matches;
export const conCursor = matchMedia('(hover: hover)').matches;

// Cifra con signo menos tipográfico y decimales fijos; sin dato, una raya. Redondea la mitad hacia arriba, y antes se queda con
// diez dígitos: un 0.385 calculado aquí (0.38499999999999995) y el mismo leído de un archivo dan 0.39 los dos
const fijar = (v, decimales) => { const k = 10 ** decimales; return (Math.sign(v) * Math.round(Number((Math.abs(v) * k).toPrecision(10))) / k).toFixed(decimales); };
export const cifra = (v, decimales = 2) => Number.isFinite(v) ? (v < 0 && Number(fijar(v, decimales)) !== 0 ? '−' : '') + fijar(Math.abs(v), decimales) : '—';
export const cifraSigno = (v, decimales = 2) => Number.isFinite(v) ? (v > 0 && Number(fijar(v, decimales)) !== 0 ? '+' : '') + cifra(v, decimales) : '—';
export const fmtPersonas = v => new Intl.NumberFormat('es-MX').format(v);

/** La nota bajo "Usar mi ubicación". Informa encima del panel, así que se retira sola (`dura`, en ms) o al elegir otro lugar. */
export function notaDeUbicacion(nota) {
  const original = nota.textContent;
  let reloj = 0;
  const quitar = () => {
    clearTimeout(reloj);
    if (nota.textContent === original) return;
    nota.setAttribute('aria-live', 'off');   // volver al texto de siempre no es una noticia
    nota.classList.remove('ubicar-nota--visible', 'ubicar-nota--error'); nota.textContent = original;
  };
  return {
    quitar,
    decir(texto, {error = false, dura = 0} = {}) {
      clearTimeout(reloj);
      nota.setAttribute('aria-live', 'polite');
      nota.textContent = texto; nota.classList.add('ubicar-nota--visible'); nota.classList.toggle('ubicar-nota--error', error);
      if (dura) reloj = setTimeout(quitar, dura);
    }
  };
}

// Cambia el ícono de un botón (compartido/iconos.svg)
export function ponerIcono(boton, nombre) {
  const uso = boton.querySelector('use');
  uso.setAttribute('href', uso.getAttribute('href').replace(/#.*$/, `#${nombre}`));
}

const NS = 'http://www.w3.org/2000/svg';
/** Elemento SVG. Los colores que son var(--…) van como estilo; los demás atributos, tal cual. */
export function svg(etiqueta, atributos = {}, contenido) {
  const nodo = document.createElementNS(NS, etiqueta);
  for (const [k, v] of Object.entries(atributos)) {
    if ((k === 'fill' || k === 'stroke') && String(v).startsWith('var(')) nodo.style[k] = v; else nodo.setAttribute(k, v);
  }
  if (contenido !== undefined) nodo.textContent = contenido;
  return nodo;
}

/** La hoja de estilos de MapLibre solo hace falta cuando ya hay mapa: así no retrasa el primer dibujo de la página. */
export function hojaDeMapLibre() {
  if (document.querySelector('link[href*="maplibre-gl.css"]')) return;
  document.head.append(Object.assign(document.createElement('link'), {rel:'stylesheet', href:new URL('vendor/maplibre/maplibre-gl.css', import.meta.url).href}));
}
