/*
 * SunCity · Vía B · Variantes
 * El mismo cálculo con otros años, otro satélite, otro algoritmo y otra referencia, sobre la regla del desierto.
 */
import {estadoSector, sinTendencia, ESTADOS} from './semaforo.js';
import {tablaAlternativa, cifra, cifraSigno} from './tabla-datos.js';
import {dominio, eje, marcas} from '../compartido/regla.js';
import {crear} from './formato.js';

/** Nombres de las variantes. `ultimo`: el último año con dato de la serie, que es hasta donde llega la que incluye la deriva. */
export const etiquetas = ultimo => ({
  primario: 'Primario 2001-2019',
  con_deriva: `Con deriva 2001-${ultimo}`,
  aqua: 'Aqua',
  ref_b: 'Referencia alterna',
  mod21: 'MOD21',
  sin_2001_2002: 'Sin 2001-2002 (Terra 2003-2019)'
});
const cortas = ultimo => ({primario:'Primario', con_deriva:`Hasta ${ultimo}`, aqua:'Aqua', ref_b:'Otra referencia', mod21:'MOD21', sin_2001_2002:'Desde 2003'});

export function dibujarVariantes(contenedor, resultados, orden, {ultimo, elegida = orden[0]}) {
  const ETIQUETAS = etiquetas(ultimo), CORTAS = cortas(ultimo);
  const filas = orden.map(variante => {
    const d = resultados.find(r => r.variante === variante), estado = estadoSector(d);
    return {variante, nombre:ETIQUETAS[variante] || variante, d, estado, valor:d?.pendiente_c_decada, inf:d?.ic95_inf, sup:d?.ic95_sup};
  });
  const validas = filas.filter(f => !sinTendencia(f.estado)), limites = dominio(validas);
  const suben = validas.filter(f => f.estado === 'sube').length, bajan = validas.filter(f => f.estado === 'baja').length;

  const cuadro = crear('div', 'variantes');
  cuadro.setAttribute('role', 'img');
  cuadro.setAttribute('aria-label', `Pendientes Theil–Sen e intervalos del 95 % de ${validas.length} variantes, en °C por década. ${validas.map(f => `${f.nombre}: ${cifraSigno(f.valor)}, ${ESTADOS[f.estado].texto.toLowerCase()}`).join('; ')}.`);
  for (const f of filas) {
    const fila = crear('div', `regla-fila regla-fila--${f.estado}${f.variante === elegida ? ' regla-fila--elegida' : ''}`);
    fila.append(crear('span', 'regla-nombre', CORTAS[f.variante] || f.nombre), eje(f, limites), crear('span', 'regla-valor', sinTendencia(f.estado) ? 'sin datos' : cifraSigno(f.valor)));
    cuadro.append(fila);
  }
  const escala = crear('div', 'regla-escala'); marcas(escala, limites);
  cuadro.append(escala);

  const cuenta = crear('p', 'variantes-cuenta', !validas.length ? 'Ninguna variante tiene datos para este sector.'
    : suben || bajan ? `El ${suben >= bajan ? 'aumento' : 'descenso'} es significativo en ${Math.max(suben, bajan)} de ${validas.length} variantes con datos.`
      : `En ninguna de las ${validas.length} variantes con datos el cambio es significativo.`);
  const nota = crear('p', null, 'Las variantes repiten el cálculo sobre datos que se traslapan; no son pruebas independientes.');
  const [boton, marco] = tablaAlternativa({
    titulo: 'Pendiente Theil–Sen e intervalo del 95 % de cada variante, en °C por década',
    columnas: [{texto:'Variante'}, {texto:'Pendiente', num:true}, {texto:'IC 95 % inferior', num:true}, {texto:'IC 95 % superior', num:true}, {texto:'p FDR', num:true}, {texto:'Años', num:true}, {texto:'Estado'}],
    filas: filas.map(({nombre, d, estado}) => d
      ? [nombre, cifra(d.pendiente_c_decada), cifra(d.ic95_inf), cifra(d.ic95_sup), Number.isFinite(d.p_fdr) ? d.p_fdr.toPrecision(3) : '—', String(d.n_anios ?? '—'), ESTADOS[estado].texto]
      : [nombre, '—', '—', '—', '—', '—', 'Sin datos'])
  });
  contenedor.replaceChildren(cuenta, cuadro, nota, boton, marco);
}
