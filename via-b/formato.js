/*
 * SunCity · Vía B · Cifras y fechas de la página. Las piezas generales vienen de compartido/piezas.js
 */
export {$, crear, svg, token, tokenPx, tokenRGB, quieto, ancha, conCursor, ponerIcono, fmtPersonas, hojaDeMapLibre, notaDeUbicacion} from '../compartido/piezas.js';
import {crear} from '../compartido/piezas.js';

const signo = v => v > 0 ? '+' : v < 0 ? '−' : '';
export const fmtC = v => `${v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)} °C`;
export const fmtDif = v => { const r = Math.round(v * 10) / 10; return `${signo(r)}${Math.abs(r).toFixed(1)} °C`; };
export const fmtKm2 = v => `${v.toLocaleString('es-MX', {minimumFractionDigits:1, maximumFractionDigits:1})} km²`;
export const fmtPct = v => `${Math.round(v * 100)} %`;
export const fmtP = p => Number.isFinite(p) ? (p < 0.001 ? 'menor que 0.001' : p.toPrecision(2)) : '—';
// Una diferencia contra el desierto, dicha con palabras
export const contraDesierto = d => {
  const r = Math.round(d * 10) / 10;
  return r > 0 ? `${r.toFixed(1)} °C más que el desierto` : r < 0 ? `${Math.abs(r).toFixed(1)} °C menos que el desierto` : 'igual que el desierto';
};

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const mesDe = fecha => MESES[Number(fecha.slice(5, 7)) - 1];
export function nombrePeriodo({inicio, fin}) {
  const [, m1, d1] = inicio.split('-').map(Number), [, m2, d2] = fin.split('-').map(Number);
  return m1 === m2 ? `${d1} al ${d2} de ${MESES[m1 - 1]}` : `${d1} de ${MESES[m1 - 1]} al ${d2} de ${MESES[m2 - 1]}`;
}
export const periodoConAnio = p => `${nombrePeriodo(p)} de ${p.inicio.slice(0, 4)}`;

// Esqueleto con la forma de lo que viene (sc-esqueleto); el contenedor lleva aria-busy mientras espera
export function esqueleto(contenedor, lineas = 3) {
  contenedor.setAttribute('aria-busy', 'true');
  contenedor.replaceChildren(...Array.from({length:lineas}, () => {
    const s = crear('span', 'sc-esqueleto sc-esqueleto--linea'); s.setAttribute('aria-hidden', 'true'); return s;
  }), crear('span', 'sc-solo-lector', 'Cargando…'));
}
