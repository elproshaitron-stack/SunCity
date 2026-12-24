/*
 * SunCity · Vía B · Reloj térmico
 * Las cuatro horas en que pasan Terra y Aqua, sobre un reloj de 24 horas con el mediodía arriba. El círculo es el
 * desierto: hacia adentro el sector está más fresco que él; hacia afuera, más caliente.
 */
import {tablaAlternativa, cifra, vacio} from './tabla-datos.js';
import {crear, svg, fmtDif} from './formato.js';

const PASOS = [
  ['terra_1030', 10.5, '10:30', 'Terra'], ['aqua_1330', 13.5, '13:30', 'Aqua'],
  ['terra_2230', 22.5, '22:30', 'Terra'], ['aqua_0130', 1.5, '1:30', 'Aqua']
];
const LADO = 400, C = LADO / 2, FUERA = 146;
// Punto a una hora (0 a 24, mediodía arriba, avanza como un reloj) y a una distancia del centro
const punto = (hora, r) => { const a = (hora - 12) / 24 * 2 * Math.PI; return [C + Math.sin(a) * r, C - Math.cos(a) * r]; };
const n2 = v => v.toFixed(1);
// Sector de anillo entre dos horas y dos radios
function gajo(h, ancho, r1, r2) {
  const [a, b] = [Math.max(6, Math.min(r1, r2)), Math.max(6, Math.max(r1, r2))], d = ancho / 2;
  const [p, q, s, t] = [punto(h - d, a), punto(h - d, b), punto(h + d, b), punto(h + d, a)].map(x => x.map(n2).join(' '));
  return `M${p}L${q}A${n2(b)} ${n2(b)} 0 0 1 ${s}L${t}A${n2(a)} ${n2(a)} 0 0 0 ${p}Z`;
}

export function dibujarCicloDiario(contenedor, filas, pasosAqua = 'solo_mod11') {
  contenedor.replaceChildren();
  const datos = PASOS.map(([paso, hora, texto, satelite]) => {
    const lista = filas.filter(f => f.paso === paso);
    const rango = satelite === 'Terra' || pasosAqua === 'rango';
    return {hora, texto, satelite, dia:hora > 6 && hora < 18, mod11:lista.find(f => f.producto === 'MOD11'),
      mod21:rango ? lista.find(f => f.producto === 'MOD21') : undefined, yale:lista.find(f => f.yale_signo)?.yale_signo || ''};
  });
  if (datos.some(d => !d.mod11)) {
    contenedor.append(vacio('Sin ciclo diario para este sector', 'Faltan pasos de MOD11 en ciclo_diario.csv. El resto del expediente no depende de esta gráfica; vuelve a generar los datos con via-b/procesamiento para verla.'));
    return;
  }
  // El radio del desierto deja lugar a lo más fresco hacia adentro y a lo más caliente hacia afuera, con una sola escala
  const valores = datos.flatMap(d => [d.mod11.valor, ...(d.mod21 ? [d.mod21.valor] : [])]);
  const frio = Math.max(1, -Math.min(0, ...valores)), calor = Math.max(1, Math.max(0, ...valores));
  const escala = (FUERA - 22) / (frio + calor), cero = 22 + frio * escala, r = v => cero + v * escala;

  const g = svg('svg', {viewBox:`0 0 ${LADO} ${LADO}`, role:'img', class:'reloj',
    'aria-label':`Diferencia con el desierto en los cuatro pasos del satélite. ${datos.map(d => `${d.texto}: ${fmtDif(d.mod11.valor)}${d.mod21 ? ` a ${fmtDif(d.mod21.valor)}` : ''}`).join('; ')}.`});
  const el = (...a) => { const nodo = svg(...a); g.append(nodo); return nodo; };
  // La mitad de la noche (18 a 6 h), apenas más oscura
  const [n1, n6] = [punto(18, FUERA + 6), punto(6, FUERA + 6)].map(p => p.map(n2).join(' '));
  el('path', {d:`M${n1}A${FUERA + 6} ${FUERA + 6} 0 0 1 ${n6}Z`, class:'reloj-noche'});
  for (let h = 0; h < 24; h++) {
    const [x1, y1] = punto(h, FUERA + 6), [x2, y2] = punto(h, FUERA + (h % 6 ? 10 : 15));
    el('line', {x1:n2(x1), y1:n2(y1), x2:n2(x2), y2:n2(y2), stroke:'var(--borde)', 'stroke-opacity':h % 6 ? .5 : 1});
  }
  // Círculos de referencia cada 2 °C, y el del desierto
  for (let v = -8; v <= 8; v += 2) if (v && r(v) > 14 && r(v) < FUERA + 2) el('circle', {cx:C, cy:C, r:n2(r(v)), fill:'none', stroke:'var(--graf-rejilla)'});
  for (const d of datos) {
    const a = d.mod11.valor, b = d.mod21?.valor, clase = d.dia ? 'reloj-dia' : 'reloj-calor';
    // El gajo llega del desierto al valor de MOD11; con dos productos, la parte tenue es la distancia entre ambos
    if (b !== undefined) el('path', {d:gajo(d.hora, 1.7, r(a), r(b)), class:`${clase} reloj-rango`});
    el('path', {d:gajo(d.hora, 1.7, cero, r(a)), class:clase});
    const valor = b === undefined ? a : Math.abs(b) > Math.abs(a) ? b : a, [tx, ty] = punto(d.hora, Math.max(FUERA + 30, r(valor) + 14));
    const izq = tx < C, t = el('text', {x:n2(tx), y:n2(ty), 'text-anchor':izq ? 'end' : 'start', class:'reloj-hora'}, d.texto);
    t.append(svg('title', {}, `${d.texto} ${d.satelite}: MOD11 ${cifra(a)} °C${b === undefined ? '' : `; MOD21 ${cifra(b)} °C`}`));
    el('text', {x:n2(tx), y:n2(ty + 17), 'text-anchor':izq ? 'end' : 'start', class:'reloj-valor'}, fmtDif(a));
    if (d.dia && (d.yale === '+' || d.yale === '-')) el('text', {x:n2(tx), y:n2(ty + 32), 'text-anchor':izq ? 'end' : 'start', class:'reloj-yale'}, `Yale: ${d.yale === '-' ? '−' : '+'}`);
  }
  el('circle', {cx:C, cy:C, r:n2(cero), class:'reloj-desierto'});
  el('text', {x:C, y:n2(C - cero - 7), 'text-anchor':'middle', class:'reloj-rotulo'}, 'el desierto');
  el('text', {x:C, y:n2(C - FUERA - 22), 'text-anchor':'middle', class:'reloj-rotulo'}, 'mediodía');
  el('text', {x:C, y:n2(C + FUERA + 32), 'text-anchor':'middle', class:'reloj-rotulo'}, 'medianoche');

  const hayMod21 = datos.some(d => d.mod21), hayYale = datos.some(d => d.yale);
  const nota = crear('p', 'nota-ciclo', `Las cifras son de MOD11.${hayMod21 ? ' La parte tenue llega hasta MOD21, que usa otro algoritmo.' : ''}${hayYale ? ' Yale es un cotejo del signo de día, no otro sensor.' : ''}`);
  const [boton, marco] = tablaAlternativa({
    titulo: 'Diferencia sector menos referencia de desierto por hora de paso, media 2003-2019, en °C',
    columnas: [{texto:'Hora'}, {texto:'Satélite'}, {texto:'MOD11 (°C)', num:true}, ...(hayMod21 ? [{texto:'MOD21 (°C)', num:true}] : []), ...(hayYale ? [{texto:'Signo de Yale'}] : [])],
    filas: datos.map(d => [d.texto, d.satelite, cifra(d.mod11.valor), ...(hayMod21 ? [d.mod21 ? cifra(d.mod21.valor) : '—'] : []), ...(hayYale ? [d.yale || '—'] : [])])
  });
  contenedor.append(g, nota, boton, marco);
}
