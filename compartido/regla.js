/*
 * SunCity · La regla
 * Una estimación con su intervalo sobre un eje común con un cero a la vista: el desierto en la Vía B, sin cambio en la
 * Vía A. La usan las listas, los resúmenes y las variantes: el mismo dibujo se lee igual en todas partes.
 */
import {crear, cifra} from './piezas.js';

/** Límites del eje: de décimas a décimas, siempre con el cero dentro y algo de aire. */
export function dominio(filas) {
  const v = filas.flatMap(f => [f.inf, f.sup, f.valor]).filter(Number.isFinite);
  const min = Math.min(0, ...v), max = Math.max(0, ...v), aire = Math.max(.04, (max - min) * .05);
  return [min - aire, max + aire];
}
const pos = (v, [a, b]) => `${((v - a) / (b - a) * 100).toFixed(2)}%`;

/** El eje de una fila: línea del cero, banda del intervalo y punto (lleno si es significativo, hueco si no). */
export function eje({valor, inf, sup, estado}, limites) {
  const e = crear('span', `regla-eje regla-eje--${estado}`);
  e.setAttribute('aria-hidden', 'true');
  e.style.setProperty('--cero', pos(0, limites));
  if (!Number.isFinite(valor)) return e;
  if (Number.isFinite(inf) && Number.isFinite(sup)) {
    const b = crear('i', 'regla-banda');
    b.style.setProperty('--desde', pos(inf, limites)); b.style.setProperty('--hasta', pos(sup, limites));
    e.append(b);
  }
  const p = crear('i', 'regla-punto');
  p.style.setProperty('--x', pos(valor, limites));
  e.append(p);
  return e;
}

/** Marcas del eje: el cero y un paso a cada lado que quepa. El paso nunca es más grande que el lado más largo del eje: así
    siempre hay al menos un número junto al cero. */
export function marcas(contenedor, limites, {cero = 'el desierto', unidad = '°C'} = {}) {
  const [a, b] = limites, caben = [.02, .05, .1, .2, .4, .5, 1, 2, 5].filter(p => p <= Math.max(b, -a)), paso = caben.find(p => (b - a) / p <= 3.4) || caben.at(-1) || .02;
  const lista = [];
  for (let v = Math.ceil(a / paso) * paso; v <= b + 1e-9; v += paso) {
    const cerca = Math.abs(v) < 1e-9;
    if (cerca && !cero) continue;
    const m = crear('span', cerca ? 'regla-marca regla-marca--cero' : 'regla-marca', cerca ? cero : `${v > 0 ? '+' : ''}${cifra(v, paso < .1 ? 2 : 1)}${v + paso > b ? ` ${unidad}` : ''}`);
    m.style.left = pos(v, limites);
    lista.push(m);
  }
  contenedor.replaceChildren(...lista);
}
