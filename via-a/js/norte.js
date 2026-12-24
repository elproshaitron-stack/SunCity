/*
 * SunCity · Vía A · El norte, ciudad por ciudad
 * Una fila por ciudad: el cambio de la variable elegida sobre un eje común, con su rango, y al lado las cinco variables.
 */
import {$, crear, cifraSigno} from '../../compartido/piezas.js';
import {dominio, eje, marcas} from '../../compartido/regla.js';
import {ESCALAS} from './escala.js';

const COLUMNAS = {T2M:'Media', T2M_MAX:'Máxima', T2M_MIN:'Mínima', TS:'Superficie', PRECTOTCORR:'Lluvia'};
const LARGO = {sube:'significativo', baja:'significativo', neutro:'no significativo'};

export function crearTabla({ciudades, resultadoDe, alElegir, alSenalar}) {
  const cuerpo = $('ciudades');
  let elegida = null;
  const filas = new Map(ciudades.map(c => {
    const tr = crear('tr'), th = crear('th'), b = crear('button', 'norte-ciudad', c.nombre), campo = crear('td', 'norte-eje');
    tr.dataset.id = c.id; th.scope = 'row'; b.type = 'button'; b.dataset.ciudad = c.id; b.setAttribute('aria-pressed', 'false');
    b.append(crear('span', 'norte-estado', `, ${c.estado}`)); th.append(b);
    b.addEventListener('click', () => alElegir(c.id));
    tr.append(th, campo, ...Object.keys(COLUMNAS).map(v => { const td = crear('td', 'norte-celda sc-num'); td.dataset.variable = v; return td; }));
    return [c.id, tr];
  }));
  const idEn = e => e.target.closest('tr')?.dataset.id || null;
  cuerpo.addEventListener('mouseover', e => alSenalar(idEn(e))); cuerpo.addEventListener('mouseleave', () => alSenalar(null));
  cuerpo.addEventListener('focusin', e => alSenalar(idEn(e))); cuerpo.addEventListener('focusout', () => alSenalar(null));
  const marcar = () => { for (const [id, tr] of filas) { tr.querySelector('button').setAttribute('aria-pressed', String(id === elegida)); tr.toggleAttribute('data-elegida', id === elegida); } };

  return {
    pintar(variable, mes, id) {
      const datos = ciudades.map(c => ({c, r:resultadoDe(c.id, variable, mes)})), {sentido, unidad} = ESCALAS[variable];
      const limites = dominio(datos.filter(d => d.r).map(d => d.r));
      // Arriba lo que más preocupa: más calor o menos lluvia
      datos.sort((a, b) => (b.r ? b.r.valor * sentido : -Infinity) - (a.r ? a.r.valor * sentido : -Infinity));
      const cabeza = crear('tr'), uno = crear('th', null, 'Ciudad'), dos = crear('th', 'norte-eje'), escala = crear('div', 'regla-escala');
      uno.scope = dos.scope = 'col'; dos.append(crear('span', 'sc-solo-lector', 'Cambio por década con su rango del 95 %'), escala);
      marcas(escala, limites, {cero:'sin cambio', unidad}); escala.setAttribute('aria-hidden', 'true');
      cabeza.append(uno, dos, ...Object.entries(COLUMNAS).map(([v, texto]) => { const th = crear('th', 'norte-celda sc-num', texto); th.append(crear('span', 'norte-unidad', ` ${ESCALAS[v].unidad}`)); th.scope = 'col'; th.dataset.variable = v; th.toggleAttribute('data-activa', v === variable); return th; }));
      $('norte-cabeza').replaceChildren(cabeza);
      cuerpo.replaceChildren(...datos.map(({c, r}) => {
        const tr = filas.get(c.id);
        tr.querySelector('.norte-eje').replaceChildren(...(r ? [eje(r, limites), crear('span', 'sc-solo-lector', `de ${cifraSigno(r.inf)} a ${cifraSigno(r.sup)} ${unidad}`)] : []));
        for (const td of tr.querySelectorAll('.norte-celda')) {
          const v = td.dataset.variable, q = resultadoDe(c.id, v, mes);
          td.dataset.estado = q ? q.estado : 'sin-datos'; td.toggleAttribute('data-activa', v === variable);
          td.replaceChildren(q ? cifraSigno(q.valor) : '—', ...(q ? [crear('span', 'sc-solo-lector', ` ${LARGO[q.estado] || ''}`)] : []));
        }
        return tr;
      }));
      elegida = id || null; marcar();
    },
    elegir(id) { elegida = id || null; marcar(); },
    senalar(id) { for (const [k, tr] of filas) tr.toggleAttribute('data-encima', k === id); }
  };
}
