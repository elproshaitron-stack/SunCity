/*
 * SunCity · Vía A · Escala del cambio por década
 * El centro es "sin cambio". Hacia un lado, lo que preocupa en una región seca: más calor o menos lluvia (cálido);
 * hacia el otro, menos calor o más lluvia (azul). El tamaño se lee en la altura; la dirección, en el color y en el signo.
 */
import {aCss, colorCalor} from '../../compartido/lst-noche.js';

// tope: cambio por década que llega al extremo de la escala. sentido: qué signo se pinta cálido
const TEMPERATURA = {tope:.6, sentido:1, unidad:'°C'}, LLUVIA = {tope:.15, sentido:-1, unidad:'mm/día'};
export const ESCALAS = {T2M:TEMPERATURA, T2M_MAX:TEMPERATURA, T2M_MIN:TEMPERATURA, TS:TEMPERATURA, PRECTOTCORR:LLUVIA};

/** Posición de un cambio en la escala: 0 el azul extremo, 0.5 sin cambio, 1 lo más cálido. */
export const tono = (valor, variable) => { const e = ESCALAS[variable]; return Math.min(1, Math.max(0, .5 + valor * e.sentido / e.tope / 2)); };

const FRIO = [158, 211, 238], CENTRO = colorCalor(.25);
/** Color de una posición de la escala, [r, g, b]. La mitad cálida es la misma escala de calor de la Vía B desde su cero. */
export const rampa = t => t >= .5 ? colorCalor(.25 + (t - .5) * 1.5) : CENTRO.map((v, k) => Math.round(v + (FRIO[k] - v) * (1 - t * 2)));

/** La escala como degradado CSS, de menos a más: en la lluvia lo cálido queda a la izquierda, porque es menos lluvia. */
export function degradado(variable) {
  const pasos = Array.from({length:9}, (_, k) => k / 8), sentido = ESCALAS[variable].sentido;
  return `linear-gradient(90deg, ${pasos.map(p => aCss(rampa(sentido > 0 ? p : 1 - p))).join(', ')})`;
}
/** Dónde cae un valor en la barra, de 0 a 1 (siempre de menos a más). */
export const enBarra = (valor, variable) => Math.min(1, Math.max(0, .5 + valor / ESCALAS[variable].tope / 2));

/** sube: significativo y cálido; baja: significativo y azul; neutro: no significativo. Es la forma y el color del dato.
    `direccion` es el signo del estadístico S de Mann-Kendall, que es lo que resultó significativo: con muchos meses sin
    lluvia la pendiente puede ser 0.00 y la tendencia, aun así, ir hacia abajo. */
export function estadoDe(direccion, p, variable) {
  if (!Number.isFinite(direccion)) return 'sin-datos';
  return !(p < .05) ? 'neutro' : direccion * ESCALAS[variable].sentido > 0 ? 'sube' : 'baja';
}
