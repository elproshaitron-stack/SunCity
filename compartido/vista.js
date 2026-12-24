/*
 * SunCity · Lo que las dos escenas comparten alrededor del motor (escena.js)
 *   diferir()         crea la escena cuando hace falta: al abrir en pantallas anchas, al pedirla en celular
 *   camara()          centro y zoom para que unos puntos quepan en la parte libre de la pantalla, con la cámara inclinada
 *   crearResplandor() copia chica del lienzo, que CSS desenfoca y suma encima (.resplandor)
 *   crearRotulos()    nombres con un tallo hasta su bloque; si dos chocan, el de atrás sube o se guarda
 *   avisarEnEscena()  un aviso sobre la escena; sinMapa(), lo que se ve y se dice cuando el navegador no tiene WebGL
 *   montar()          agrega la capa de bloques y la repone si el navegador suelta la GPU y la recupera
 */
import {ancha, crear, quieto} from './piezas.js';

/* La proyección se calcula de verdad (perspectiva incluida) y el zoom se busca por bisección: con la cámara inclinada
   no hay una fórmula directa. `techo(zoom)` son los píxeles que sobresale lo más alto de la escena. */
export function camara(mapa, puntos, {pitch, bearing}, margen, {techo = () => 0, min = 8.6, max = 13.4} = {}) {
  const {width:W, height:H} = mapa.getContainer().getBoundingClientRect();
  const b = bearing * Math.PI / 180, p = pitch * Math.PI / 180, cb = Math.cos(b), sb = Math.sin(b);
  const D = H / 2 / Math.tan((mapa.getVerticalFieldOfView?.() ?? 36.87) * Math.PI / 360);
  const base = puntos.map(q => { const m = maplibregl.MercatorCoordinate.fromLngLat(q), x = m.x * 512, y = m.y * 512; return [x * cb + y * sb, -x * sb + y * cb]; });
  const w = Math.max(120, W - margen.left - margen.right), h = Math.max(120, H - margen.top - margen.bottom);
  const inicio = [0, 1].map(e => (Math.min(...base.map(q => q[e])) + Math.max(...base.map(q => q[e]))) / 2);
  const probar = zoom => {
    const e = 2 ** zoom; let [u, v] = inicio, c;
    for (let k = 0; k < 8; k++) {
      c = [Infinity, Infinity, -Infinity, -Infinity];
      for (const q of base) {
        const du = (q[0] - u) * e, dv = (q[1] - v) * e, f = D / Math.max(D * .2, D - dv * Math.sin(p)), X = du * f, Y = dv * Math.cos(p) * f;
        c = [Math.min(c[0], X), Math.min(c[1], Y), Math.max(c[2], X), Math.max(c[3], Y)];
      }
      c[1] -= techo(zoom) * Math.sin(p);
      u += (c[0] + c[2]) / 2 / e; v += (c[1] + c[3]) / 2 / e / Math.cos(p);
    }
    return {cabe:c[2] - c[0] <= w && c[3] - c[1] <= h, u, v};
  };
  let bajo = min, alto = max;
  for (let k = 0; k < 14; k++) { const m = (bajo + alto) / 2; if (probar(m).cabe) bajo = m; else alto = m; }
  const {u, v} = probar(bajo), x = u * cb - v * sb, y = u * sb + v * cb;
  return {center:new maplibregl.MercatorCoordinate(x / 512, y / 512).toLngLat(), zoom:bajo, pitch, bearing, padding:margen};
}

/** Mueve la cámara: de golpe si se pidió menos movimiento, con una frenada suave si no. */
export function llevar(mapa, destino, dura) {
  if (quieto || !dura) mapa.jumpTo(destino);
  else mapa.easeTo({...destino, duration:dura, essential:false, easing:t => 1 - (1 - t) ** 3});
}

let biblioteca = null;
/** MapLibre pesa 270 kB comprimido: se baja cuando una página va a encender su escena, y una sola vez. */
export const traerMapLibre = () => biblioteca ||= new Promise((bien, mal) => {
  if (window.maplibregl) { bien(); return; }
  const guion = Object.assign(document.createElement('script'), {src:new URL('vendor/maplibre/maplibre-gl.js', import.meta.url).href, onload:bien,
    onerror:() => { guion.remove(); biblioteca = null; mal(new Error('MapLibre no se pudo descargar')); }});
  document.head.append(guion);
});

/** La escena 3D cuesta: MapLibre, la geometría y los sombreadores son varios segundos de un celular (C8). Por eso se crea cuando
    hace falta. En pantallas anchas, al abrir. En las angostas la página abre con una fotografía de esa misma escena
    (datos/escena/celular.webp) y se enciende con su botón, al tocarla o al pedir algo que la fotografía no muestra.

    `datos` baja lo que solo la escena usa y `crear(datos)` la devuelve. Las `ordenes` se pueden dar antes de que exista: se
    guarda la última de cada clase y se cumplen, en su orden, en cuanto está. `boton` es el que la enciende.
    Si no se puede bajar, encender() falla con el motivo, la página ya lo avisó y el botón deja intentarlo otra vez. */
export function diferir({datos = () => null, crear:crearla, ordenes, boton}) {
  const escenario = document.querySelector('.escenario'), guardadas = new Map();
  let viva = null, encendido = null, aviso = null;
  async function prender() {
    aviso?.remove(); aviso = null;
    escenario.setAttribute('data-encendiendo', ''); window.SC?.cargando(boton, true);
    try {
      const [d] = await Promise.all([datos(), traerMapLibre()]);
      viva = crearla(d);
      for (const [orden, valores] of guardadas) viva[orden](...valores);
      guardadas.clear();
      await viva.listo;
      if (!ancha()) await viva.fondoListo();   // la fotografía se queda hasta que hay con qué relevarla
      return viva;
    } catch (error) {
      if (!viva) {
        encendido = null;
        escenario.setAttribute('data-fallo', '');
        aviso = avisarEnEscena('No se pudo cargar la escena 3D. Revisa la conexión y vuelve a intentarlo; los resultados no dependen de ella.');
      }
      throw error;
    } finally {
      const conFoco = document.activeElement === boton;
      escenario.removeAttribute('data-encendiendo'); window.SC?.cargando(boton, false);
      if (viva) {   // el botón se va: quien lo activó con el teclado sigue en la escena
        escenario.setAttribute('data-viva', '');
        if (conFoco) document.querySelector('#mapa canvas')?.focus({preventScroll:true});
      }
    }
  }
  const encender = () => encendido ||= prender();
  const tocar = () => { encender().catch(e => console.warn(e.message)); };
  boton.addEventListener('click', tocar);
  document.getElementById('mapa').addEventListener('click', () => { if (!viva && !ancha()) tocar(); });
  // Al girar una tableta o agrandar la ventana, la página pasa a la versión en vivo
  matchMedia('(min-width: 900px)').addEventListener('change', e => { if (e.matches) tocar(); });
  escenario.setAttribute('data-encendible', '');   // el botón sale cuando ya responde
  if (ancha()) queueMicrotask(tocar);
  return {
    encender, viva:() => viva,
    ...Object.fromEntries(ordenes.map(orden => [orden, (...valores) => {
      if (viva) return viva[orden](...valores);
      guardadas.delete(orden); guardadas.set(orden, valores);
    }]))
  };
}
/** Se cumple cuando esas fuentes del mapa ya cargaron, o a los `tope` milisegundos. */
export const fuentesListas = (mapa, ids, tope = 1500) => new Promise(fin => {
  const ver = () => { if (mapa.style && ids.every(f => mapa.getSource(f) && mapa.isSourceLoaded(f))) { mapa.off('sourcedata', ver); fin(); } };
  mapa.on('sourcedata', ver); ver(); setTimeout(fin, tope);
});

/** Agrega una capa propia. Cuando el navegador suelta la GPU (al dormir el equipo, con muchas pestañas o en un celular) y la
    recupera, MapLibre rehace su estilo, pero deja fuera las capas que no son suyas. `encima`: la capa que va arriba de ella. */
export function montar(mapa, capa, encima) {
  const poner = () => { if (!mapa.getLayer(capa.id)) mapa.addLayer(capa, encima && mapa.getLayer(encima) ? encima : undefined); };
  poner();
  mapa.on('webglcontextrestored', () => mapa.once('style.load', poner));
}
/** Capa del mapa, o nada si todavía no hay estilo (mientras el navegador recupera la GPU). */
export const capaDe = (mapa, id) => mapa?.style ? mapa.getLayer(id) : undefined;

/** Un aviso sobre la escena, junto a los demás. Devuelve el nodo, para poder quitarlo. */
export function avisarEnEscena(texto) {
  const escenario = document.querySelector('.escenario'), aviso = crear('div', 'sc-aviso');
  if (!escenario.querySelector('.avisos')) escenario.prepend(crear('div', 'avisos'));
  aviso.setAttribute('role', 'status');
  aviso.append(crear('p', 'sc-aviso__texto', texto));
  escenario.querySelector('.avisos').append(aviso);
  return aviso;
}
/** Sin WebGL queda la fotografía de fondo, y se dice cómo seguir. Dentro del mapa el texto taparía el título. */
export function sinMapa(texto) {
  document.querySelector('.escenario').classList.add('sin-mapa');
  document.getElementById('mapa').replaceChildren();
  avisarEnEscena(texto);
}

export function crearResplandor(mapa, lienzo) {
  const pincel = lienzo.getContext('2d');
  return () => {
    const l = mapa.getCanvas(), w = Math.max(1, Math.round(l.clientWidth / 6)), h = Math.max(1, Math.round(l.clientHeight / 6));
    if (lienzo.width !== w || lienzo.height !== h) { lienzo.width = w; lienzo.height = h; }
    pincel.globalCompositeOperation = 'copy';
    pincel.filter = 'contrast(1.9) brightness(.74)';
    pincel.drawImage(l, 0, 0, w, h);
  };
}

/* Rótulos. `lista`: [{id, clase, prioridad, alElegir, alEncima, anclar() → [x, y] en píxeles o null}]. Son un atajo para el
   ratón y el dedo: van con aria-hidden, porque la lista y el selector dicen y hacen lo mismo. */
export function crearRotulos(mapa, contenedor, lista, {tallo = () => 34, orilla = () => Infinity, subida = Infinity} = {}) {
  const rotulos = lista.map(r => {
    const nodo = crear('div', `rotulo rotulo--fuera${r.clase ? ` ${r.clase}` : ''}`), pieza = crear('div', 'rotulo-pieza');
    const nombre = crear('span', 'rotulo-nombre'), lectura = crear('span', 'rotulo-lectura');
    pieza.append(nombre, lectura); nodo.append(pieza); contenedor.append(nodo);
    if (r.alElegir) {
      pieza.addEventListener('click', () => r.alElegir(r.id));
      pieza.addEventListener('pointerenter', () => r.alEncima(r.id));
      pieza.addEventListener('pointerleave', () => r.alEncima(null));
    }
    return {prioridad:0, ...r, nodo, pieza, nombre, lectura, ancho:0, alto:0};
  });
  const marcar = (clase, id) => { for (const r of rotulos) r.nodo.classList.toggle(clase, r.id === id); };
  let fijo = null, barra = 0;
  // La barra va encima de la escena: un rótulo que quedaría debajo de ella se guarda
  const medirBarra = () => { barra = document.querySelector('.sc-barra')?.offsetHeight || 0; };
  medirBarra(); addEventListener('resize', medirBarra);
  return {
    /** textos(rotulo) → {nombre, lectura, estado, oculto} */
    escribir(textos) {
      for (const r of rotulos) {
        const t = textos(r);
        r.nombre.textContent = t.nombre; r.lectura.textContent = t.lectura; r.nodo.dataset.estado = t.estado || ''; r.nodo.hidden = !!t.oculto;
        r.ancho = 0;
      }
    },
    encima(id) { marcar('rotulo--encima', id); },
    elegir(id) { fijo = id; marcar('rotulo--elegido', id); },
    /** Coloca todos en su sitio; se llama en cada cuadro que dibuja el mapa. */
    colocar() {
      if (contenedor.hidden) return;
      const {clientWidth:W, clientHeight:H} = mapa.getCanvas(), visibles = [], borde = orilla();
      for (const r of rotulos) {
        const p = r.nodo.hidden ? null : r.anclar(), fuera = !p || p[0] < 6 || p[0] > W - 6 || p[1] < 40 || p[1] > H + 40;
        r.nodo.classList.toggle('rotulo--fuera', fuera);
        if (fuera) continue;
        if (!r.ancho) { r.ancho = r.pieza.offsetWidth; r.alto = r.pieza.offsetHeight; }
        visibles.push({r, x:p[0], y:p[1]});
      }
      // El rótulo de un bloque tapa el punto y el tallo de los que quedan detrás, no al revés
      visibles.sort((a, b) => a.y - b.y).forEach(({r}, k) => { if (r.orden !== k) { r.orden = k; r.nodo.style.setProperty('--orden', k + 1); } });
      // Primero el elegido y los de más prioridad; a igual prioridad, de adelante hacia atrás
      visibles.sort((a, b) => (b.r.id === fijo) - (a.r.id === fijo) || b.r.prioridad - a.r.prioridad || b.y - a.y);
      const puestos = [], largo = tallo();
      for (const {r, x, y} of visibles) {
        const tope = r.ancho / 2 - 12, corre = Math.max(-tope, Math.min(tope, Math.min(0, borde - x - r.ancho / 2) + Math.max(0, 8 - x + r.ancho / 2)));
        const izq = x - r.ancho / 2 + corre, inicio = y - largo - r.alto; let arriba = inicio;
        for (let k = 0; k < 10; k++) {
          const choque = puestos.find(q => izq < q.der + 6 && izq + r.ancho > q.izq - 6 && arriba < q.abajo + 4 && arriba + r.alto > q.arriba - 4);
          if (!choque) break;
          arriba = choque.arriba - r.alto - 5;
        }
        // Si para caber tendría que subir demasiado, se guarda: sigue en la lista, y aparece al acercarse
        const guardado = (inicio - arriba > subida || arriba < barra) && r.id !== fijo;
        r.nodo.classList.toggle('rotulo--fuera', guardado);
        if (guardado) continue;
        puestos.push({izq, der:izq + r.ancho, arriba, abajo:arriba + r.alto});
        r.nodo.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
        r.nodo.style.setProperty('--tallo', (y - arriba - r.alto).toFixed(1));
        r.nodo.style.setProperty('--corre', corre.toFixed(1));
      }
    }
  };
}
