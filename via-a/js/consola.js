/*
 * SunCity · Vía A · Consola
 * La variable, la temporada y la escala. La pista de meses lleva los datos encima: cada barra es el cambio por década de
 * ese mes en el lugar elegido, con la misma regla de forma (llena: significativa; hueca: no).
 */
import {$, crear} from '../../compartido/piezas.js';
import {ESCALAS, degradado, enBarra} from './escala.js';

const {Power} = window;
const ETIQUETAS = {T2M:'Media del aire', T2M_MAX:'Máxima del aire', T2M_MIN:'Mínima del aire', TS:'Superficie', PRECTOTCORR:'Precipitación'};

export function crearConsola({alVariable, alTemporada}) {
  $('variables').replaceChildren(...Object.entries(ETIQUETAS).map(([k, texto]) => {
    const l = crear('label', 'sc-segmento__opcion'), i = Object.assign(crear('input'), {type:'radio', name:'variable', value:k});
    l.append(i, texto);
    return l;
  }));
  $('variables').addEventListener('change', e => alVariable(e.target.value));

  $('temporada').replaceChildren(...Array.from({length:13}, (_, m) => {
    const nombre = m ? Power.MESES[m - 1] : '', l = crear('label', `mes${m ? '' : ' mes--anio'}`), i = Object.assign(crear('input'), {type:'radio', name:'temporada', value:m});
    const barra = crear('span', 'mes-campo'), texto = crear('span', 'mes-nombre', m ? nombre.slice(0, 3) : 'Año completo');
    barra.setAttribute('aria-hidden', 'true'); barra.append(crear('i', 'mes-barra'));
    if (m) { i.setAttribute('aria-label', `Solo ${nombre} de cada año`); l.title = `Solo ${nombre} de cada año`; texto.setAttribute('aria-hidden', 'true'); }
    l.append(i, barra, texto);
    return l;
  }));
  $('temporada').addEventListener('change', e => alTemporada(Number(e.target.value)));

  let variable = 'T2M';
  return {
    /** Marca la variable y la temporada elegidas, con su definición y su escala. */
    poner(v, m) {
      variable = v;
      document.querySelector(`input[name="variable"][value="${v}"]`).checked = true;
      document.querySelector(`input[name="temporada"][value="${m}"]`).checked = true;
      const d = Power.VARIABLES[v], {tope, unidad} = ESCALAS[v];
      $('definicion').replaceChildren(crear('strong', null, d.nombre), `. ${d.definicion}`);
      $('lst-gradiente').style.background = degradado(v);
      $('termometro-cero').style.left = $('lst-cero').style.left = '50%';
      $('escala-min').textContent = `−${tope}`;
      $('escala-max').textContent = `+${tope} ${unidad}`;
    },
    /** Marca un valor en la escala (o lo quita con null). */
    marca(valor) {
      const m = $('termometro-marca'), hay = Number.isFinite(valor);
      m.hidden = !hay;
      if (hay) m.style.left = `${enBarra(valor, variable) * 100}%`;
    },
    /** Cambio por década de las 13 temporadas del lugar: [{valor, estado}]. Sin lista, la pista queda vacía: mientras llega
        otro lugar no debe seguir a la vista el anterior. */
    temporadas(lista) {
      lista ||= Array(13).fill({valor:NaN, estado:'sin-datos'});
      const v = lista.map(t => t.valor).filter(Number.isFinite), max = Math.max(0, ...v), min = Math.min(0, ...v), rango = max - min || 1;
      [...$('temporada').children].forEach((l, k) => {
        const {valor, estado} = lista[k], campo = l.querySelector('.mes-campo');
        campo.style.setProperty('--cero', `${-min / rango * 100}%`);
        campo.style.setProperty('--desde', `${((Number.isFinite(valor) ? Math.min(0, valor) : 0) - min) / rango * 100}%`);
        campo.style.setProperty('--alto', `${Number.isFinite(valor) ? Math.abs(valor) / rango * 100 : 0}%`);
        campo.dataset.estado = estado;
      });
    }
  };
}
