/*
 * SunCity · Vía B · Escenario
 * La cámara, la fotografía nocturna del desierto, la ciudad de calor (compartido/escena.js) y los rótulos.
 *
 * El desierto es el cero: cada altura y cada color es una diferencia contra la referencia de desierto (D27) en el
 * mismo periodo. La escala es fija, así dos semanas o dos años se comparan a simple vista.
 */
import {crearEscena, aCeldas, aLonLat} from '../compartido/escena.js';
import {camara, capaDe, crearResplandor, crearRotulos, fuentesListas, llevar, montar, sinMapa} from '../compartido/vista.js';
import {rutaEscena} from './datos.js';
import {sinTendencia} from './semaforo.js';
import {cifraSigno} from './tabla-datos.js';
import {centroide} from './nombres.js';
import {$, token, tokenPx, tokenRGB, quieto, ancha, fmtC, fmtDif, hojaDeMapLibre} from './formato.js';
import * as LST from '../compartido/lst-noche.js';

// alto: celdas de altura por unidad. La lente de tendencia usa la misma escala dividida entre diez
export const ESCALA = {
  semana: {min:-2, max:6, alto:.5},
  tendencia: {min:-.2, max:.6, alto:5}
};
export const aEscala = (v, {min, max}) => Math.min(1, Math.max(0, (v - min) / (max - min)));
const COBERTURA_MINIMA = .5;   // D03: parte de un polígono que debe tener dato para que su media cuente
const SUELO = .03;             // altura de un bloque que no sobresale, en celdas
const RELIEVE = {pitch:54, bearing:-17}, PLANO = {pitch:0, bearing:0};

/** ¿La media de una semana alcanza para decir algo de su polígono? La escena y el expediente comparan con esta misma regla. */
export const suficiente = m => !!m && m.media !== null && m.cobertura >= COBERTURA_MINIMA;

// Todas las coordenadas de un Polygon o MultiPolygon
const vertices = g => (g.type === 'MultiPolygon' ? g.coordinates.flat(2) : g.coordinates.flat(1));
const cajaDe = geometrias => geometrias.flatMap(vertices)
  .reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [180, 90, -180, -90]);

export function crearEscenario({datos, estadoDe, nombreDe, alElegir, alSenalar, alLeer}) {
  const {geojson, sectores, primarios, foto, trazos} = datos;
  const referencias = geojson.features.filter(f => f.properties.tipo === 'referencia');
  // D27: el cero es la media de los bloques del ensamble, solo si todos tienen dato; sin ensamble (datos de prueba), la primera
  const enEnsamble = referencias.filter(r => r.properties.ensamble !== undefined ? r.properties.ensamble : r === referencias[0]);
  const grupos = [...sectores, ...referencias].map(f => ({id:f.properties.id, geometria:f.geometry, referencia:f.properties.tipo === 'referencia'}));
  const indiceDe = id => grupos.findIndex(g => g.id === id);
  const caja = cajaDe(geojson.features.map(f => f.geometry));
  // Área de la capa de MODIS: la ciudad, sus desiertos de referencia y unos 18 km alrededor
  const AREA = [caja[0] - .18, caja[1] - .18, caja[2] + .18, caja[3] + .18];
  const vacia = Object.assign(document.createElement('canvas'), {width:1, height:1}).toDataURL();
  const esquinasArea = [[AREA[0], AREA[3]], [AREA[2], AREA[3]], [AREA[2], AREA[1]], [AREA[0], AREA[1]]];

  const escena = crearEscena({grupos, rampa:LST.colorCalor, luz:tokenRGB('--calor-100'), frio:tokenRGB('--escarcha-300'), neutro:tokenRGB('--pizarra-200'), quieto, alPintar:() => { copiarLuz(); rotulos.colocar(); }});

  let mapa = null, listo = null, lente = 'tendencia', semana = null, elegido = null, plano = false, portada = true, movida = false;

  /* ── Mapa ── */
  const linea = f => ({type:'Feature', properties:{k:f[0], nombre:f[1]}, geometry:{type:'LineString', coordinates:f[2]}});
  const imagen = nombre => {
    const i = foto.imagenes[nombre], chica = Math.min(innerWidth, innerHeight) < 700 || navigator.connection?.saveData;
    return {type:'image', url:rutaEscena(i.versiones[chica ? 1 : 0].archivo), coordinates:i.esquinas};
  };
  function estilo() {
    const z = (...pares) => ['interpolate', ['linear'], ['zoom'], ...pares];
    const fuentes = {alrededores:{type:'image', url:vacia, coordinates:esquinasArea}}, capas = [
      {id:'fondo', type:'background', paint:{'background-color':token('--pizarra-950')}}];
    if (foto) {
      fuentes.lejos = imagen('lejos'); fuentes.cerca = imagen('cerca');
      capas.push({id:'lejos', type:'raster', source:'lejos', paint:{'raster-fade-duration':0}},
        {id:'cerca', type:'raster', source:'cerca', minzoom:9.6, paint:{'raster-fade-duration':quieto ? 0 : 500, 'raster-opacity':z(9.6, 0, 10.4, 1)}});
    }
    // Celdas de MODIS alrededor de la ciudad, con la misma escala. 'nearest': cada celda se ve como el cuadro que es
    capas.push({id:'alrededores', type:'raster', source:'alrededores', paint:{'raster-opacity':Number($('lst-opacidad').value) / 100, 'raster-resampling':'nearest', 'raster-fade-duration':0}});
    if (trazos) {
      fuentes.trazos = {type:'geojson', data:{type:'FeatureCollection', features:trazos.lineas.map(linea)}};
      fuentes.colonias = {type:'geojson', data:{type:'FeatureCollection', features:trazos.lugares.map(([nombre, x, y]) => ({type:'Feature', properties:{nombre}, geometry:{type:'Point', coordinates:[x, y]}}))}};
      const vias = ['!=', ['get', 'k'], 3], rio = ['==', ['get', 'k'], 3], redondo = {'line-join':'round', 'line-cap':'round'};
      capas.push(
        {id:'rio', type:'line', source:'trazos', filter:rio, layout:redondo, paint:{'line-color':token('--escarcha-300'), 'line-width':z(9, .8, 13, 2.4), 'line-opacity':.42}},
        {id:'vias-halo', type:'line', source:'trazos', filter:vias, layout:redondo, paint:{'line-color':token('--pizarra-200'), 'line-width':z(9, 3, 13, 11), 'line-blur':z(9, 3, 13, 10), 'line-opacity':.15}},
        {id:'vias', type:'line', source:'trazos', filter:vias, layout:redondo, paint:{'line-color':token('--luna'), 'line-width':z(9, .5, 13, 1.5), 'line-opacity':.46}});
    }
    return {version:8, sources:fuentes, layers:capas};
  }
  // Los nombres de calles y colonias van pintados en el suelo: solo se leen sin equivocarse desde arriba
  function nombresDelSuelo() {
    if (!trazos) return;
    const texto = {'text-color':token('--luna'), 'text-halo-color':token('--pizarra-950'), 'text-halo-width':1.6};
    mapa.addLayer({id:'nombres-vias', type:'symbol', source:'trazos', minzoom:11.4, filter:['!=', ['get', 'nombre'], ''],
      layout:{visibility:'none', 'symbol-placement':'line', 'symbol-spacing':420, 'text-field':['get', 'nombre'], 'text-font':['Archivo'], 'text-size':tokenPx('--t-2xs'), 'text-max-angle':28}, paint:texto});
    mapa.addLayer({id:'nombres-colonias', type:'symbol', source:'colonias', minzoom:12.2,
      layout:{visibility:'none', 'text-field':['get', 'nombre'], 'text-font':['Archivo'], 'text-size':tokenPx('--t-xs'), 'text-max-width':8}, paint:{...texto, 'text-color':token('--pizarra-200')}});
  }

  hojaDeMapLibre();
  try {
    if (typeof maplibregl === 'undefined') throw new Error('sin MapLibre');
    mapa = new maplibregl.Map({
      container:'mapa', style:estilo(), center:[-110.99, 29.09], zoom:10.4, ...(quieto || !ancha() ? RELIEVE : {pitch:34, bearing:-46}),
      minZoom:8.6, maxZoom:14.4, maxPitch:72, attributionControl:false, fadeDuration:quieto ? 0 : 200,
      maxBounds:[[AREA[0] - .22, AREA[1] - .22], [AREA[2] + .22, AREA[3] + .22]],
      canvasContextAttributes:{antialias:true}, cooperativeGestures:true,
      locale:{'Map.Title':'Escena de Hermosillo. Con el foco aquí, las flechas la mueven, + y − la acercan, y Mayús con las flechas la giran. La lista de sectores, la tabla y el selector Explorar un sector abren cada expediente',
        'CooperativeGesturesHandler.WindowsHelpText':'Usa Ctrl y la rueda para acercar la escena', 'CooperativeGesturesHandler.MacHelpText':'Usa ⌘ y la rueda para acercar la escena',
        'CooperativeGesturesHandler.MobileHelpText':'Usa dos dedos para mover la escena'}
    });
    // 'style.load' y no 'load': los bloques son el dato y no esperan a que baje la fotografía
    listo = Promise.all([new Promise(fin => mapa.once('style.load', fin)), document.fonts?.load('500 12px Archivo').catch(() => null)]).then(() => {
      nombresDelSuelo();
      montar(mapa, escena.capa, 'nombres-vias');
      $('mapa').dataset.lista = '';
    });
    // El primer aviso llega al observar, sin que nada cambie de tamaño: encuadrar ahí le quitaría su entrada a la cámara
    let primero = true;
    new ResizeObserver(() => {
      if (primero) { primero = false; return; }
      mapa.resize(); if (!movida) encuadrar(elegido, 0); if (semana || lente === 'tendencia') escribirRotulos();
    }).observe($('mapa'));
    window.mapaHermosillo = mapa; // para depurar desde la consola
  } catch {
    mapa = null;
    sinMapa(`La escena necesita WebGL y este navegador no lo tiene activo. Los ${sectores.length} sectores siguen en la lista, en la tabla y en el selector Explorar un sector.`);
  }

  /* ── Cámara ── */
  // Lo que los paneles dejan libre de la pantalla, para que la ciudad caiga ahí
  function libre(conPortada) {
    const {width:w, height:h} = $('mapa').getBoundingClientRect();
    if (!ancha()) return {top:84, bottom:Math.round(h * .5), left:10, right:conPortada ? 60 : 10};
    const alto = document.querySelector('.consola').offsetHeight, panel = $('panel-sectores').offsetWidth;
    return {top:104, bottom:alto + 44, left:conPortada && w > 1180 ? Math.round(Math.min(w * .2, 320)) : 48, right:panel + 112};
  }
  function encuadrar(id, dura) {
    if (!mapa) return;
    movida = false;
    const f = id && sectores.find(s => s.properties.id === id);
    const puntos = f ? vertices(f.geometry) : sectores.flatMap(s => vertices(s.geometry));
    const vista = plano ? PLANO : f ? {pitch:56, bearing:-22} : RELIEVE;
    llevar(mapa, camara(mapa, puntos, vista, libre(!f), {techo:zoom => (f ? 2.4 : 1.6) * 2 ** zoom * 512 / 32768}), dura);
  }
  // Al mover la escena a mano, el título se aparta; vuelve con "Volver a la vista inicial"
  function apartarPortada(si) { portada = !si; document.querySelector('.escenario').toggleAttribute('data-explorando', si); }

  const copiarLuz = mapa ? crearResplandor(mapa, $('resplandor')) : () => {};

  /* ── Rótulos: el nombre y la lectura de cada sector ── */
  const capaRotulos = $('rotulos');
  const rotulos = crearRotulos(mapa, capaRotulos, grupos.map(g => {
    const f = geojson.features.find(x => x.properties.id === g.id), [lat, lon] = centroide(f), [cx, cy] = aCeldas(lon, lat);
    const x = cx - escena.ox, y = cy - escena.oy, bloque = escena.piezaEn(x, y);
    return {id:g.id, g, f, clase:g.referencia ? 'rotulo--cero' : '', anclar:() => escena.proyectar(x, y, bloque >= 0 ? escena.altura(bloque) : 0),
      alElegir:g.referencia ? null : alElegir, alEncima:id => senalar(id, true)};
  // La orilla de los controles: un rótulo no se mete debajo de ellos, se recorre sobre su tallo
  }), {tallo:() => ancha() ? 34 : 22, orilla:() => $('timon').offsetLeft - 8});
  let referenciaVisible = true;
  function escribirRotulos() {
    const corto = innerWidth < 1180 || innerHeight < 700;   // con poco lugar, la clave del rumbo en vez del nombre
    rotulos.escribir(({g, f}) => {
      const r = {nombre:g.referencia ? 'El desierto' : corto && f.properties.rumbo ? f.properties.rumbo : nombreDe(f).nombre, lectura:'',
        oculto:g.referencia && (!referenciaVisible || !enEnsamble.includes(f))};
      if (lente === 'semana') {
        const m = semana?.medias.get(g.id);
        if (m) r.lectura = m.media === null ? 'sin dato' : !suficiente(m) ? 'poco dato' : g.referencia ? fmtC(m.media)
          : semana.desierto === null ? 'sin comparar' : corto ? cifraSigno(m.media - semana.desierto, 1) : fmtDif(m.media - semana.desierto);
      } else if (g.referencia) r.lectura = 'el cero';
      else { r.estado = estadoDe(g.id); r.lectura = sinTendencia(r.estado) ? 'sin cálculo' : cifraSigno(primarios.get(g.id).pendiente_c_decada); }
      return r;
    });
    escena.repintar();
  }

  /* ── Señalar y leer ── */
  let senalado = null;
  function senalar(id, avisar = false) {
    if (id === senalado) return;
    senalado = id;
    escena.encima(id ? indiceDe(id) : null, elegido);
    rotulos.encima(id);
    if (avisar) alSenalar(id);
  }
  // Qué hay bajo un punto de la pantalla: la celda, su valor y el grupo al que pertenece
  function leer(px, py) {
    const t = escena.tocar(px, py);
    if (!t) return null;
    const g = t.pieza >= 0 ? grupos[escena.piezas[t.pieza].grupo] : null;
    const i = Math.floor(t.x) + escena.ox, j = Math.floor(t.y) + escena.oy;
    const valor = semana ? semana.en(i, j) : NaN, dentro = semana && valor !== undefined;
    return {celda:`${i},${j}`, grupo:g, lente, fecha:lente === 'semana' ? semana?.fecha : null, fallo:lente === 'semana' && !!semana?.fallo, dentro, valor:Number.isFinite(valor) ? valor : null,
      dif:Number.isFinite(valor) && semana.desierto !== null ? valor - semana.desierto : null, lonLat:aLonLat(t.x + escena.ox, t.y + escena.oy)};
  }
  const mira = $('mira');
  function mostrarMira(l, x, y) {
    const texto = !l ? null : l.lente === 'tendencia'
      ? l.grupo && !l.grupo.referencia && !sinTendencia(estadoDe(l.grupo.id)) ? `${cifraSigno(primarios.get(l.grupo.id).pendiente_c_decada)} °C por década` : null
      : l.valor === null ? l.dentro ? 'sin dato' : null : l.dif === null ? fmtC(l.valor) : fmtDif(l.dif);
    mira.hidden = !texto;
    if (!texto) return;
    mira.textContent = texto;
    mira.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }
  let releer = () => {};   // lee otra vez lo que está bajo el cursor: los datos pueden cambiar sin que él se mueva
  if (mapa) {
    let cuadro = 0, ultimo = null;
    releer = () => {
      if (!ultimo || cuadro) return;
      cuadro = requestAnimationFrame(() => {
        cuadro = 0;
        if (!ultimo) return;
        const l = leer(ultimo.x, ultimo.y), sector = l?.grupo && !l.grupo.referencia ? l.grupo.id : null;
        mapa.getCanvas().style.cursor = sector ? 'pointer' : '';
        senalar(sector, true); mostrarMira(l, ultimo.x, ultimo.y); alLeer(l);
      });
    };
    mapa.on('mousemove', e => { ultimo = e.point; releer(); });
    mapa.on('mouseout', () => { ultimo = null; senalar(null, true); mira.hidden = true; alLeer(null); });
    mapa.on('click', e => {
      const l = leer(e.point.x, e.point.y);
      alLeer(l);
      if (l?.grupo && !l.grupo.referencia) alElegir(l.grupo.id);
    });
    mapa.on('movestart', e => { if (e.originalEvent) { movida = true; apartarPortada(true); } mira.hidden = true; });
    mapa.on('moveend', () => {
      const arriba = mapa.getPitch() < 18;
      for (const c of ['nombres-vias', 'nombres-colonias']) if (capaDe(mapa, c)) mapa.setLayoutProperty(c, 'visibility', arriba && viasVisibles ? 'visible' : 'none');
    });
  }

  /* ── Semana y tendencia ── */
  let turno = 0;
  async function leerSemana(fecha) {
    const [r, ...refs] = await Promise.all([LST.rejilla(fecha, AREA), ...enEnsamble.map(f => LST.mediaEn(fecha, f.geometry))]);
    const desierto = refs.length > 0 && refs.every(suficiente) ? refs.reduce((s, m) => s + m.media, 0) / refs.length : null;
    // undefined fuera del área leída; NaN donde el compuesto no tiene dato
    const en = (i, j) => { const x = i - r.i0, y = j - r.j0; return x < 0 || y < 0 || x >= r.ancho || y >= r.alto ? undefined : r.valores[y * r.ancho + x]; };
    // Media ponderada por el área de cada celda dentro del polígono (D23): la misma cuenta que LST.mediaEn
    const sumas = grupos.map(() => [0, 0, 0]);
    for (const p of escena.piezas) { const v = en(p.i, p.j), s = sumas[p.grupo]; s[2] += p.area; if (Number.isFinite(v)) { s[0] += v * p.area; s[1] += p.area; } }
    const medias = new Map(grupos.map((g, k) => [g.id, {media:sumas[k][1] ? sumas[k][0] / sumas[k][1] : null, cobertura:sumas[k][1] / sumas[k][2]}]));
    return {fecha, en, desierto, medias};
  }
  const pintarAlrededores = cuadro => { if (mapa?.style) mapa.getSource('alrededores')?.updateImage({url:cuadro?.url || vacia, coordinates:cuadro?.coordenadas || esquinasArea}); alrededores(); };
  /** Levanta la semana que empieza en `fecha`. `alTener` recibe {desierto, medias} en cuanto llegan los datos, antes de
      la pasada. Devuelve lo mismo al terminar, o null si otra petición se adelantó. */
  async function mostrarSemana(fecha, {dura = 1500, alTener = null} = {}) {
    const mio = ++turno, E = ESCALA.semana;
    const nueva = await leerSemana(fecha);
    if (mio !== turno) return null;
    semana = nueva; lente = 'semana';
    await listo;
    if (mio !== turno) return null;
    escribirRotulos(); releer();
    alTener?.({desierto:semana.desierto, medias:semana.medias});
    if (mapa) {
      const cuadro = nueva.desierto === null ? null : await LST.imagen(fecha, AREA, {color:v => LST.colorCalor(aEscala(v - nueva.desierto, E))});
      if (mio !== turno) return null;
      pintarAlrededores(cuadro);
    }
    await escena.poner(p => {
      const d = semana.desierto === null ? NaN : semana.en(p.i, p.j) - semana.desierto;
      return Number.isFinite(d) ? {valor:aEscala(d, E), altura:Math.max(SUELO, d * E.alto)} : {valor:0, altura:SUELO, sinDato:true};
    }, {dura});
    releer();   // los bloques ya tienen su altura: lo que hay bajo el cursor pudo cambiar
    return {desierto:nueva.desierto, medias:nueva.medias};
  }
  /** La semana no llegó: la ciudad queda rayada y sin cifras, para que no siga a la vista la anterior. */
  function sinSemana(fecha) {
    turno++;
    lente = 'semana';
    semana = {fecha, fallo:true, en:() => undefined, desierto:null, medias:new Map(grupos.map(g => [g.id, {media:null, cobertura:0}]))};
    escribirRotulos(); pintarAlrededores(null); releer();
    return escena.poner(() => ({valor:0, altura:SUELO, sinDato:true}), {dura:700});
  }
  /** Levanta el cambio por década de cada sector (resultado primario). No necesita conexión. */
  async function mostrarTendencia({dura = 1300} = {}) {
    const mio = ++turno, E = ESCALA.tendencia;
    lente = 'tendencia';
    await listo;
    if (mio !== turno) return;
    escribirRotulos(); alrededores(); releer();
    await escena.poner(p => {
      const g = grupos[p.grupo], e = g.referencia ? null : estadoDe(g.id);
      if (g.referencia) return {valor:aEscala(0, E), altura:SUELO};
      if (sinTendencia(e)) return {valor:0, altura:SUELO, sinDato:true};
      const b = primarios.get(g.id).pendiente_c_decada;
      return {valor:aEscala(b, E), altura:Math.max(SUELO, b * E.alto), hueca:e === 'neutro', fria:e === 'baja'};
    }, {dura});
  }
  const alrededores = () => capaDe(mapa, 'alrededores') && mapa.setLayoutProperty('alrededores', 'visibility', lente === 'semana' && $('lst-ver').checked ? 'visible' : 'none');

  /* ── Capas ── */
  let viasVisibles = true;
  const capas = {
    ciudad:si => escena.mostrar(g => !g.referencia, si),
    referencias:si => { escena.mostrar(g => g.referencia, si); referenciaVisible = si; escribirRotulos(); },
    nombres:si => { capaRotulos.hidden = !si; escena.repintar(); },
    alrededores,
    vias:si => { viasVisibles = si; if (!mapa) return; for (const c of ['rio', 'vias-halo', 'vias']) if (capaDe(mapa, c)) mapa.setLayoutProperty(c, 'visibility', si ? 'visible' : 'none'); mapa.fire('moveend'); },
    opacidadCiudad:v => escena.opacidad(v),
    opacidadAlrededores:v => capaDe(mapa, 'alrededores') && mapa.setPaintProperty('alrededores', 'raster-opacity', v)
  };

  return {
    disponible:!!mapa, listo:listo || Promise.resolve(), capas, mostrarSemana, sinSemana, mostrarTendencia, senalar,
    fondoListo:async () => { if (mapa && foto) await fuentesListas(mapa, ['cerca', 'lejos'], 4000); },
    /** Marca un sector (o ninguno) y lleva la cámara a él. */
    elegir(id, {dura = 1400} = {}) {
      elegido = id;
      rotulos.elegir(id);
      document.querySelector('.escenario').toggleAttribute('data-enfoque', !!id);
      escena.elegir(id ? indiceDe(id) : null);
      apartarPortada(!!id);
      encuadrar(id, dura);
    },
    /** Al abrir: la cámara baja a la ciudad. En pantallas angostas ya abre en su sitio. */
    async entrada() { await listo; if (!elegido && !movida) encuadrar(null, ancha() ? 2600 : 0); },
    inicio() { apartarPortada(!!elegido); encuadrar(elegido, 1100); },
    acercar(d) { movida = true; apartarPortada(true); mapa?.easeTo({zoom:mapa.getZoom() + d, duration:quieto ? 0 : 320}); },
    /** Desde arriba, o de vuelta al relieve. Si la persona ya movió la escena, se queda donde está. */
    plano(si) {
      plano = si;
      if (movida) { mapa?.easeTo({...(si ? PLANO : RELIEVE), duration:quieto ? 0 : 1000}); return; }
      apartarPortada(si || !!elegido); encuadrar(elegido, 1000);
    },
    refrescarNombres:escribirRotulos
  };
}
