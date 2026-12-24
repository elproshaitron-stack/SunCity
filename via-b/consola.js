/*
 * SunCity · Vía B · Consola de tiempo
 * Qué muestra la escena (una semana o el cambio por década), el año, la semana de la temporada y la escala.
 * La pista de años lleva los datos encima: cada punto es un sector en la temporada completa (serie.csv).
 */
import {$, crear, svg, quieto, nombrePeriodo, mesDe, fmtC, ponerIcono} from './formato.js';
import {ESCALA, aEscala} from './escenario.js';
import {calorCss, periodos} from '../compartido/lst-noche.js';

const PRIMER_ANIO = 2001, FIN_PRIMARIO = 2019;
const PERILLA = 28;            // ancho de la perilla de las pistas, igual que en estilos.css

export function crearConsola({series, inicial, alPeriodo, alLente}) {
  const anio = $('lst-anio'), semana = $('lst-periodo'), boton = $('reproducir');
  const hoy = new Date();
  // La temporada de un año (junio a agosto, D14) está completa desde septiembre
  const ultimoAnio = hoy.getUTCMonth() >= 8 ? hoy.getUTCFullYear() : hoy.getUTCFullYear() - 1;
  anio.min = PRIMER_ANIO; anio.max = ultimoAnio;
  // Al abrir: el último año del periodo primario, antes de la deriva de Terra, y la primera semana de su temporada
  anio.value = inicial.anio >= PRIMER_ANIO && inicial.anio <= ultimoAnio ? inicial.anio : FIN_PRIMARIO;
  let lista = periodos(Number(anio.value)), elegido = null, tocando = false;
  semana.max = lista.length - 1;
  semana.value = Math.max(0, lista.findIndex(p => p.inicio === inicial.periodo));

  const periodo = () => lista[Number(semana.value)];
  const lente = () => document.querySelector('input[name="lente"]:checked').value;

  const deInicio = periodos(FIN_PRIMARIO)[0].inicio;
  function escribir() {
    const p = periodo();
    $('fecha-anio').textContent = anio.value;
    $('fecha-periodo').textContent = nombrePeriodo(p);
    anio.setAttribute('aria-valuetext', `${anio.value}${Number(anio.value) > FIN_PRIMARIO ? ', con la órbita de Terra a la deriva' : ''}`);
    semana.setAttribute('aria-valuetext', nombrePeriodo(p));
    [...$('pista-semanas').children].forEach((c, k) => c.classList.toggle('en-curso', k === Number(semana.value)));
  }

  /* ── Pistas ── */
  // Centro de la perilla para una posición de 0 a 1 en una pista de ancho w
  const centro = (t, w) => PERILLA / 2 + t * (w - PERILLA);
  function dibujarAnios() {
    const lienzo = $('pista-anios'), {width:w, height:h} = lienzo.getBoundingClientRect();
    if (!w) return;
    lienzo.setAttribute('viewBox', `0 0 ${w} ${h}`);
    const piso = h - 17, x = a => centro((a - PRIMER_ANIO) / (ultimoAnio - PRIMER_ANIO), w), paso = x(PRIMER_ANIO + 1) - x(PRIMER_ANIO);
    const valores = series.map(s => s.valor).filter(Number.isFinite), min = Math.min(0, ...valores), max = Math.max(...valores, .1);
    const y = v => piso - 5 - (v - min) / (max - min) * (piso - 12), nodos = [];
    // Desde 2020 la órbita de Terra deriva: fondo rayado y puntos huecos
    const trama = svg('pattern', {id:'trama-deriva', width:6, height:6, patternUnits:'userSpaceOnUse', patternTransform:'rotate(45)'});
    trama.append(svg('rect', {width:1, height:6, fill:'var(--linea)'}));
    const defs = svg('defs'); defs.append(trama);
    nodos.push(defs, svg('rect', {x:x(FIN_PRIMARIO + 1) - paso / 2, y:0, width:w - x(FIN_PRIMARIO + 1) + paso / 2, height:piso, fill:'url(#trama-deriva)'}));
    nodos.push(svg('line', {x1:0, x2:w, y1:y(0), y2:y(0), stroke:'var(--borde)'}));
    for (let a = PRIMER_ANIO; a <= ultimoAnio; a++) {
      const delAnio = series.filter(s => s.anio === a && Number.isFinite(s.valor));
      if (delAnio.length) {
        const vs = delAnio.map(s => s.valor);
        nodos.push(svg('line', {x1:x(a), x2:x(a), y1:y(Math.min(...vs)), y2:y(Math.max(...vs)), stroke:'var(--linea)', 'stroke-width':1}));
      }
      for (const s of delAnio) {
        const c = calorCss(aEscala(s.valor, ESCALA.semana)), suyo = s.sector === elegido, r = elegido ? suyo ? 3.2 : 1.5 : 2;
        const p = svg('circle', {cx:x(a), cy:y(s.valor), r, 'fill-opacity':elegido && !suyo ? .4 : 1});
        p.style.fill = a > FIN_PRIMARIO ? 'var(--superficie)' : c; p.style.stroke = c; p.style.strokeOpacity = elegido && !suyo ? .4 : 1;
        nodos.push(p);
      }
      if (a % 5 === 0 || a === PRIMER_ANIO) nodos.push(svg('text', {x:x(a), y:h - 3, 'text-anchor':'middle', fill:'var(--texto-2)'}, a));
    }
    lienzo.replaceChildren(...nodos);
  }
  function dibujarSemanas() {
    $('pista-semanas').replaceChildren(...lista.map((p, k) => {
      const c = crear('span', 'pista-semana');
      c.style.setProperty('--t', k / (lista.length - 1));
      const nuevo = !k || mesDe(lista[k - 1].inicio) !== mesDe(p.inicio);
      if (nuevo) c.append(crear('span', 'pista-mes', mesDe(p.inicio)));
      return c;
    }));
  }
  new ResizeObserver(dibujarAnios).observe($('pista-anios'));

  /* ── Cambios de la persona ── */
  let espera = 0;
  const avisar = () => { clearTimeout(espera); espera = setTimeout(() => alPeriodo(periodo()), 130); };
  function ponerAnio(a) {
    anio.value = a; lista = periodos(a); semana.max = lista.length - 1; escribir();
  }
  anio.addEventListener('input', () => { detener(); ponerAnio(Number(anio.value)); avisar(); });
  semana.addEventListener('input', () => { detener(); escribir(); avisar(); });
  for (const r of document.querySelectorAll('input[name="lente"]')) r.addEventListener('change', () => { detener(); mostrarLente(); alLente(lente()); });

  /* ── Reproducir: un año tras otro, la misma semana ── */
  let ciclo = 0;   // cada vuelta sabe si sigue siendo la suya: pausar y reproducir rápido no deja dos corriendo
  function detener() {
    if (!tocando) return;
    tocando = false; ciclo++;
    boton.setAttribute('aria-pressed', 'false'); boton.setAttribute('aria-label', 'Reproducir año por año'); boton.title = 'Reproducir año por año';
    ponerIcono(boton, 'reproducir');
  }
  async function reproducir() {
    const mio = ++ciclo;
    tocando = true;
    boton.setAttribute('aria-pressed', 'true'); boton.setAttribute('aria-label', 'Detener'); boton.title = 'Detener';
    ponerIcono(boton, 'pausa');
    let a = Number(anio.value) >= ultimoAnio ? PRIMER_ANIO : Number(anio.value) + 1, fallas = 0;
    // Una semana que NASA GIBS no entrega no corta el recorrido; dos seguidas, sí
    while (mio === ciclo && a <= ultimoAnio && fallas < 2) {
      ponerAnio(a++);
      const [bien] = await Promise.all([alPeriodo(periodo(), {dura:900}), new Promise(f => setTimeout(f, quieto ? 1200 : 1150))]);
      fallas = bien === false ? fallas + 1 : 0;
    }
    if (mio === ciclo) detener();
  }
  boton.addEventListener('click', () => tocando ? detener() : reproducir());

  /* ── Lente y escala ── */
  function mostrarLente() {
    const t = lente() === 'tendencia';
    $('consola-semana').hidden = t; $('consola-tendencia').hidden = !t;
    document.querySelector('.escenario').dataset.lente = lente();
  }
  /** Rotula la escala: de cuánto a cuánto va y qué temperatura tiene su cero. */
  function escala(desierto) {
    const t = lente() === 'tendencia', E = ESCALA[lente()];
    $('termometro-cero').style.left = $('lst-cero').style.left = `${aEscala(0, E) * 100}%`;
    $('lst-min').textContent = t ? '−0.2' : '−2';
    $('lst-max').textContent = t ? '+0.6 °C por década' : '+6 °C';
    $('lst-cero').textContent = t || desierto == null ? 'el desierto' : `el desierto, ${fmtC(desierto)}`;
  }
  /** Marca un valor en la escala (o lo quita con null). */
  function marca(v) {
    const m = $('termometro-marca');
    m.hidden = v == null;
    if (v != null) m.style.left = `${aEscala(v, ESCALA[lente()]) * 100}%`;
  }

  dibujarSemanas(); escribir(); escala(null);
  // Una dirección que trae semana abre en esa semana; sin nada, el cambio por década (el resultado del estudio). Si "Una semana" ya
  // está marcada, la persona la eligió mientras llegaban los datos: se respeta
  const abre = lente() === 'semana' || inicial.periodo && inicial.lente !== 'tendencia' ? 'semana' : 'tendencia';
  document.querySelector(`input[name="lente"][value="${abre}"]`).checked = true;
  mostrarLente(); escala(null);

  return {
    periodo, lente, escala, marca, detener, esDeInicio:() => periodo().inicio === deInicio,
    marcarSector(id) { elegido = id; dibujarAnios(); }
  };
}
