/*
 * SunCity · Vía A · Escenario
 * El planeta de noche, el norte de México y sus ciudades. Cada ciudad es una sola pieza, completa y con su silueta
 * real (la mancha de AGEB urbanas de INEGI): aquí no hay sectores. La altura es el tamaño del cambio por década; el color,
 * su dirección; lleno, significativo; hueco, no. De lejos la silueta se dibuja agrandada para que se reconozca; de cerca
 * queda en su tamaño real, sobre la fotografía de satélite y dentro del contorno punteado de su celda de MERRA-2, que es
 * de donde sale el dato.
 */
import {avisarEnEscena, camara, capaDe, crearResplandor, crearRotulos, llevar, montar, sinMapa} from '../../compartido/vista.js';
import {$, crear, token, quieto, ancha, cifraSigno, hojaDeMapLibre} from '../../compartido/piezas.js';
import {APARECE, crearCiudades, celda, cuadro} from './ciudades3d.js';

const RAIZ = new URL('../', import.meta.url);
const NORTE = {pitch:44, bearing:-7}, CIUDAD = {pitch:48, bearing:-14};
const CAJA_NORTE = [-128, 13, -84, 42];   // la de datos/escena/norte-*.webp
const DESDE = 2.9, LEJOS = DESDE + APARECE;   // zoom en el que aparecen las ciudades, y en el que ya se ven y se tocan
const vertices = g => (g.type === 'MultiPolygon' ? g.coordinates.flat(2) : g.coordinates.flat(1));

export function crearEscenario({ciudades, siluetas, foto, resultadoDe, alElegirCiudad, alElegirPunto, alSenalar}) {
  const indiceDe = id => ciudades.findIndex(c => c.id === id);
  // En pantallas bajas (un celular acostado, el zoom del navegador al 200 %) las columnas se acortan para caber
  const escala = Math.min(ancha() ? 1 : .66, Math.max(.42, altoLibre() / 330));
  const norte = ciudades.length ? crearCiudades({ciudades, siluetas, desde:DESDE, escala, alPintar:() => { copiarLuz(); rotulos.colocar(); }}) : null;
  const escena = norte?.escena;

  let mapa = null, listo = Promise.resolve(), elegida = null, vista = 'norte', movida = false, montada = false, variable = 'T2M', mes = 0;

  /* ── Mapa ── */
  const imagen = (nombre, chica) => ({type:'image', url:new URL(`datos/escena/${foto[nombre].versiones[chica ? 1 : 0].archivo}`, RAIZ).href, coordinates:foto[nombre].esquinas});
  const NOMBRE = ['coalesce', ['get', 'name:es'], ['get', 'name:latin'], ['get', 'name']];
  function estilo() {
    const zoom = (...pares) => ['interpolate', ['linear'], ['zoom'], ...pares];
    const chica = Math.min(innerWidth, innerHeight) < 700 || navigator.connection?.saveData;
    const luna = token('--luna'), noche = token('--pizarra-950'), gris = token('--pizarra-300');
    const fuentes = {
      omt:{type:'vector', url:'https://tiles.openfreemap.org/planet'},
      celda:{type:'geojson', data:{type:'FeatureCollection', features:[]}}
    };
    const capas = [{id:'fondo', type:'background', paint:{'background-color':noche}}];
    if (foto) {
      fuentes.planeta = imagen('planeta', chica); fuentes.norte = imagen('norte', chica);
      capas.push({id:'planeta', type:'raster', source:'planeta', maxzoom:5, paint:{'raster-fade-duration':0, 'raster-opacity':zoom(3.6, 1, 4.6, 0)}});
    }
    // El resto del planeta, de cerca: las mismas imágenes de la NASA, reveladas aquí con el mismo tono (protocolo "noche")
    fuentes.noche = {type:'raster', tiles:['noche://{z}/{x}/{y}'], tileSize:256, maxzoom:8};
    capas.push({id:'noche', type:'raster', source:'noche', minzoom:2.4, layout:{visibility:'none'}, paint:{'raster-fade-duration':quieto ? 0 : 300, 'raster-opacity':zoom(2.4, 0, 3.2, 1)}});
    if (foto) capas.push({id:'norte', type:'raster', source:'norte', minzoom:2.6, paint:{'raster-fade-duration':0, 'raster-opacity':zoom(2.6, 0, 3.4, 1, 7, 1, 8.8, .22)}});   // de cerca manda la foto de la ciudad
    const trazo = {'line-join':'round', 'line-cap':'round'};
    capas.push(
      {id:'estados', type:'line', source:'omt', 'source-layer':'boundary', minzoom:3.2, filter:['all', ['==', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], 1]],
        paint:{'line-color':luna, 'line-opacity':zoom(3.2, 0, 4, .16, 8, .24), 'line-width':.8}},
      {id:'paises', type:'line', source:'omt', 'source-layer':'boundary', filter:['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]],
        paint:{'line-color':luna, 'line-opacity':zoom(0, .16, 4, .42), 'line-width':zoom(0, .4, 6, 1.2)}},
      {id:'caminos', type:'line', source:'omt', 'source-layer':'transportation', minzoom:7.6, layout:trazo, filter:['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary']]],
        paint:{'line-color':luna, 'line-opacity':zoom(7.6, 0, 8.6, .34), 'line-width':zoom(8, .5, 12, 1.5)}},
      {id:'calles', type:'line', source:'omt', 'source-layer':'transportation', minzoom:10.5, layout:trazo, filter:['in', ['get', 'class'], ['literal', ['secondary', 'tertiary']]],
        paint:{'line-color':luna, 'line-opacity':.16, 'line-width':.8}},
      {id:'celda-relleno', type:'fill', source:'celda', paint:{'fill-color':luna, 'fill-opacity':zoom(4.5, 0, 6.5, .05)}},
      {id:'celda-borde', type:'line', source:'celda', paint:{'line-color':luna, 'line-width':1.5, 'line-dasharray':[3, 2.5], 'line-opacity':zoom(4.5, 0, 6.2, .75)}}
    );
    return {version:8, projection:{type:['interpolate', ['linear'], ['zoom'], 2, 'vertical-perspective', 2.9, 'mercator']}, sources:fuentes, layers:capas,
      sky:{'sky-color':noche, 'horizon-color':gris, 'fog-color':noche, 'atmosphere-blend':zoom(0, .55, 2.4, .3, 3, 0)}};
  }
  // Nombres de lugares para ubicarse fuera de las ciudades de la lista (que llevan su rótulo)
  function nombresDelMapa() {
    const texto = {'text-color':token('--pizarra-300'), 'text-halo-color':token('--pizarra-950'), 'text-halo-width':1.4};
    const propias = ['literal', ciudades.map(c => c.nombre).concat('Juárez', 'Heroica Nogales', 'Heroica Matamoros', 'Victoria de Durango')];
    const base = {type:'symbol', source:'omt', 'source-layer':'place'}, fuente = {'text-field':NOMBRE, 'text-font':['Archivo'], 'text-max-width':8};
    mapa.addLayer({...base, id:'nombre-ciudad', minzoom:3.6, layout:{visibility:'none'}, filter:['all', ['==', ['get', 'class'], 'city'], ['!', ['in', NOMBRE, propias]], ['<=', ['get', 'rank'], ['interpolate', ['linear'], ['zoom'], 4, 3, 7, 9, 9, 20]]],
      layout:{...fuente, visibility:'none', 'text-size':['interpolate', ['linear'], ['zoom'], 4, 10.5, 9, 13]}, paint:{...texto, 'text-opacity':.85}});
    mapa.addLayer({...base, id:'nombre-pais', maxzoom:4, filter:['all', ['==', ['get', 'class'], 'country'], ['<=', ['get', 'rank'], ['interpolate', ['linear'], ['zoom'], 1, 1, 3, 3]]],
      layout:{...fuente, visibility:'none', 'text-size':11}, paint:texto});
  }

  const punto = crear('div', 'punto'); punto.append(crear('span', 'punto-onda'), crear('span', 'punto-centro'));
  let marcador = null;

  hojaDeMapLibre();
  try {
    if (typeof maplibregl === 'undefined') throw new Error('sin MapLibre');
    maplibregl.addProtocol('noche', revelarTesela);
    mapa = new maplibregl.Map({
      container:'mapa', style:estilo(), center:[-107, 25], ...(quieto || !ancha() ? {zoom:4.4, ...NORTE} : {zoom:LEJOS, pitch:0, bearing:-20}),
      minZoom:.4, maxZoom:12, maxPitch:66, attributionControl:false, fadeDuration:quieto ? 0 : 200, canvasContextAttributes:{antialias:true}, cooperativeGestures:true,
      locale:{'Map.Title':'Mapa para elegir un punto. Con el foco aquí, las flechas lo mueven y + y − lo acercan. El selector de ciudades y las casillas de latitud y longitud hacen lo mismo',
        'CooperativeGesturesHandler.WindowsHelpText':'Usa Ctrl y la rueda para acercar la escena', 'CooperativeGesturesHandler.MacHelpText':'Usa ⌘ y la rueda para acercar la escena',
        'CooperativeGesturesHandler.MobileHelpText':'Usa dos dedos para mover la escena'}
    });
    // 'style.load' y no 'load': las ciudades salen de archivos del sitio y no esperan al mapa de fondo, que viene de fuera
    listo = Promise.all([new Promise(fin => mapa.once('style.load', fin)), document.fonts?.load('500 12px Archivo').catch(() => null)]).then(() => {
      nombresDelMapa();
      if (escena) montar(mapa, escena.capa, 'nombre-ciudad');
      vigilarFondo();
      montada = true;
      $('mapa').dataset.lista = '';
    });
    // El primer aviso llega al observar, sin que nada cambie de tamaño: encuadrar ahí le quitaría su entrada a la cámara
    let primero = true;
    new ResizeObserver(() => {
      if (primero) { primero = false; return; }
      mapa.resize(); if (montada && !movida) encuadrar(0); escribirRotulos();
    }).observe($('mapa'));
    window.mapaRegion = mapa; // para depurar desde la consola
  } catch {
    mapa = null;
    sinMapa('El mapa necesita WebGL y este navegador no lo tiene activo. Elige una ciudad en la lista o escribe la latitud y la longitud.');
  }
  const copiarLuz = mapa ? crearResplandor(mapa, $('resplandor')) : () => {};

  /* ── El fondo que viene de fuera (D20): si falta, se dice. Ningún resultado depende de él ── */
  function vigilarFondo() {
    const FALTA = {omt:'Sin respuesta de OpenFreeMap: faltan los límites y los nombres de otros lugares.', noche:'Sin respuesta de NASA GIBS: falta la imagen de fondo de esta zona.'};
    const avisos = {}, fallas = {omt:0, noche:0};
    const avisar = fuente => { avisos[fuente] ||= avisarEnEscena(`${FALTA[fuente]} Los resultados no dependen de eso.`); };
    mapa.on('error', e => {
      if (!(e.sourceId in fallas)) { console.error(e.error || e); return; }
      if (++fallas[e.sourceId] === (e.tile ? 3 : 1)) avisar(e.sourceId);   // una tesela suelta puede fallar; tres seguidas, no
    });
    mapa.on('sourcedata', e => {
      if (!(e.sourceId in fallas) || !(e.sourceDataType === 'metadata' || e.tile?.state === 'loaded')) return;
      if (e.sourceId === 'omt') clearTimeout(tarda);
      fallas[e.sourceId] = 0; avisos[e.sourceId]?.remove(); avisos[e.sourceId] = null;
    });
    const tarda = setTimeout(avisar, 12000, 'omt');
  }

  /* ── Cámara ── */
  function altoLibre() { const l = libre(true); return $('mapa').clientHeight - l.top - l.bottom; }
  function libre(conPortada) {
    const {width:w, height:h} = $('mapa').getBoundingClientRect();
    if (!ancha()) return {top:84, bottom:Math.round(h * .5), left:16, right:conPortada ? 66 : 20};
    return {top:conPortada ? 96 : 110, bottom:document.querySelector('.consola').offsetHeight + 40, left:conPortada && w > 1180 ? Math.round(Math.min(w * .075, 150)) : 60, right:$('resultado').offsetWidth + 116};
  }
  function encuadrar(dura) {
    if (!mapa) return;
    movida = false;
    if (vista === 'planeta') { llevar(mapa, {center:[-100, 18], zoom:ancha() ? Math.log2(Math.max(300, innerHeight - 330) / 512 * Math.PI * .98) : .6, pitch:0, bearing:0, padding:libre(false)}, dura); return; }
    if (vista === 'punto' && elegida) {
      llevar(mapa, {center:[elegida.lon, elegida.lat], zoom:6.4, pitch:30, bearing:0, padding:libre(false)}, dura); return;
    }
    if (vista === 'ciudad' && elegida) {
      // La silueta con aire alrededor: se ven la ciudad, su desierto y, si cabe, el borde de la celda
      const s = siluetas.get(elegida.id), v = s ? vertices(s) : vertices(cuadro(celda(elegida.lat, elegida.lon)));
      const xs = v.map(p => p[0]), ys = v.map(p => p[1]), [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const dx = Math.max((x1 - x0) * .62, .13), dy = Math.max((y1 - y0) * .62, .11), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      llevar(mapa, camara(mapa, [[cx - dx, cy - dy], [cx + dx, cy - dy], [cx + dx, cy + dy], [cx - dx, cy + dy]], CIUDAD, libre(false), {min:7, max:11}), dura); return;
    }
    const lejos = ciudades.length ? ciudades : [{lon:-117, lat:32.5}, {lon:-97.5, lat:22.2}];
    llevar(mapa, camara(mapa, lejos.map(c => [c.lon, c.lat]), NORTE, libre(true), {techo:() => (norte?.altoLejos || 0) * .8 + (ancha() && altoLibre() > 300 ? 74 : 44), min:LEJOS, max:7}), dura);
  }
  function apartarPortada(si) { document.querySelector('.escenario').toggleAttribute('data-explorando', si); }
  const enfocar = si => document.querySelector('.escenario').toggleAttribute('data-enfoque', si);
  const soltar = () => { enfocar(false); escena?.elegir(null); };

  /* ── Rótulos: ciudad y cambio por década ── */
  const rotulos = crearRotulos(mapa, $('rotulos'), ciudades.map((c, k) => {
    const [x, y] = escena.centro(k);
    return {id:c.id, c, prioridad:norte.prioridad(c), alElegir:alElegirCiudad, alEncima:id => senalar(id, true),
      anclar:() => mapa.getZoom() < LEJOS - .05 ? null : escena.proyectar(x, y, escena.altura(k))};
  }), {tallo:() => ancha() ? 26 : 16, orilla:() => $('timon').offsetLeft - 8, subida:ancha() ? 58 : 30});
  function escribirRotulos() {
    if (!escena) return;
    rotulos.escribir(({c}) => {
      const r = resultadoDe(c.id, variable, mes);
      return {nombre:c.nombre, lectura:r ? cifraSigno(r.valor) : '', estado:r ? r.estado : ''};
    });
    escena.repintar();
  }

  /* ── Señalar ── */
  const deCerca = () => vista === 'ciudad' && mapa.getZoom() > 6.5;   // la cámara sigue sobre la ciudad elegida
  let senalada = null;
  function senalar(id, avisar = false) {
    if (id === senalada || !escena) return;
    senalada = id;
    rotulos.encima(id);
    escena.encima(id ? indiceDe(id) : null, elegida?.id && deCerca() ? elegida.id : null);
    if (avisar) alSenalar(id);
  }
  const mira = $('mira');
  if (mapa) {
    const ciudadEn = p => { const t = escena && mapa.getZoom() > LEJOS - .05 ? escena.tocar(p.x, p.y) : null; return t && t.pieza >= 0 ? ciudades[escena.piezas[t.pieza].grupo] : null; };
    const enElSuelo = p => mapa.transform.isPointOnMapSurface?.(p) ?? true;   // fuera del globo solo hay cielo
    let pendiente = 0, ultimo = null;
    mapa.on('mousemove', e => {
      ultimo = e;
      if (!pendiente) pendiente = requestAnimationFrame(() => {
        pendiente = 0;
        if (!ultimo) return;
        const c = ciudadEn(ultimo.point), suelo = c || enElSuelo(ultimo.point), ll = ultimo.lngLat.wrap();
        mapa.getCanvas().style.cursor = c ? 'pointer' : suelo ? 'crosshair' : '';
        senalar(c?.id || null, true);
        mira.hidden = !!c || !suelo;
        if (!mira.hidden) { mira.textContent = `${ll.lat.toFixed(1).replace('-', '−')}, ${ll.lng.toFixed(1).replace('-', '−')}`; mira.style.transform = `translate(${Math.round(ultimo.point.x)}px, ${Math.round(ultimo.point.y)}px)`; }
      });
    });
    mapa.on('mouseout', () => { ultimo = null; senalar(null, true); mira.hidden = true; });
    mapa.on('click', e => {
      const c = ciudadEn(e.point), ll = e.lngLat.wrap();
      if (c) { if (c.id !== elegida?.id || !deCerca()) alElegirCiudad(c.id); } else if (enElSuelo(e.point)) alElegirPunto(ll.lat, ll.lng);
    });
    mapa.on('movestart', e => { if (e.originalEvent) { movida = true; apartarPortada(true); } mira.hidden = true; });
    // Fuera del norte hacen falta las teselas de la NASA y los nombres de otros lugares; dentro, bastan la imagen y los rótulos
    mapa.on('moveend', () => {
      if (!deCerca()) soltar();   // al alejarse de una ciudad, las demás vuelven a leerse
      const c = mapa.getCenter(), cercaDe = c.lng > CAJA_NORTE[0] + 8 && c.lng < CAJA_NORTE[2] - 8 && c.lat > CAJA_NORTE[1] + 6 && c.lat < CAJA_NORTE[3] - 6;
      const ver = (capa, si) => capaDe(mapa, capa) && mapa.setLayoutProperty(capa, 'visibility', si ? 'visible' : 'none');
      ver('noche', mapa.getZoom() > 2.4 && !(foto && cercaDe));
      ver('nombre-ciudad', !cercaDe || vista === 'punto'); ver('nombre-pais', !cercaDe);
    });
  }

  /* ── Lugar elegido ── */
  function fotoDeCiudad(id) {
    const f = foto?.ciudades?.[id], previa = mapa.getSource('ciudad');
    if (!f) { if (mapa.getLayer('ciudad')) mapa.setLayoutProperty('ciudad', 'visibility', 'none'); return; }
    const datos = {url:new URL(`datos/escena/${f.version.archivo}`, RAIZ).href, coordinates:f.esquinas};
    if (previa) { previa.updateImage(datos); mapa.setLayoutProperty('ciudad', 'visibility', 'visible'); return; }
    mapa.addSource('ciudad', {type:'image', ...datos});
    mapa.addLayer({id:'ciudad', type:'raster', source:'ciudad', minzoom:6.2, paint:{'raster-fade-duration':quieto ? 0 : 400, 'raster-opacity':['interpolate', ['linear'], ['zoom'], 6.2, 0, 7.8, 1]}}, 'estados');
  }
  /** Marca el lugar. `ir`: volar hasta él; si no, se queda la vista que haya. */
  async function elegir(lugar, ir, dura = 2600) {
    elegida = lugar.ciudad ? {...lugar.ciudad} : {lat:lugar.lat, lon:lugar.lon};
    if (!mapa) return;
    await listo;
    if (!mapa.style || elegida.lat !== lugar.lat || elegida.lon !== lugar.lon) return;   // sin GPU por ahora, u otra elección se adelantó
    const id = lugar.ciudad?.id || null;
    // La celda de MERRA-2, de donde sale el dato: siempre a la vista, para que la ciudad no se confunda con lo medido
    mapa.getSource('celda').setData({type:'FeatureCollection', features:[{type:'Feature', properties:{}, geometry:cuadro(celda(lugar.lat, lugar.lon))}]});
    if (id) { marcador?.remove(); marcador = null; } else marcador = (marcador || new maplibregl.Marker({element:punto})).setLngLat([lugar.lon, lugar.lat]).addTo(mapa);
    rotulos.elegir(id);
    if (id) fotoDeCiudad(id);
    if (ir) { vista = id ? 'ciudad' : 'punto'; apartarPortada(true); encuadrar(dura); }
    enfocar(!!id && vista === 'ciudad');
    escena?.elegir(id && vista === 'ciudad' ? indiceDe(id) : null, {atenuar:.4, cortina:0});
    escribirRotulos();
  }

  return {
    disponible:!!mapa, listo:listo, elegir, senalar,
    /** Levanta el cambio por década de todas las ciudades para una variable y una temporada. */
    async mostrar(v, m, dura = 1500) {
      variable = v; mes = m;
      if (!escena) return;
      await listo;
      if (variable !== v || mes !== m) return;
      escribirRotulos();
      await norte.mostrar(resultadoDe, v, m, {dura});
    },
    norte(dura = 1600) { vista = 'norte'; apartarPortada(false); soltar(); encuadrar(dura); },
    planeta(dura = 2200) { vista = 'planeta'; apartarPortada(true); soltar(); encuadrar(dura); },
    /** Al abrir: la cámara baja y se inclina hacia el norte de México. En pantallas angostas ya abre en su sitio. Empieza en
        mapa plano: desde el globo habría que compilar otro juego de sombreadores, y eso congela la primera visita. */
    async entrada() {
      await listo;
      if (!mapa) return;
      if (ancha() && !quieto && foto) {
        await new Promise(fin => {
          const ver = () => { if (mapa.style && ['planeta', 'norte'].every(f => mapa.isSourceLoaded(f))) { mapa.off('sourcedata', ver); fin(); } };
          mapa.on('sourcedata', ver); ver(); setTimeout(fin, 1500);
        });
        // Un cuadro completo con la cámara quieta: ahí se compila lo que falta, y esa pausa no se nota
        await new Promise(fin => { mapa.once('render', () => requestAnimationFrame(fin)); mapa.triggerRepaint(); });
      }
      if (vista === 'norte' && !movida) encuadrar(ancha() ? 2800 : 0);
    },
    acercar(d) { if (!mapa) return; movida = true; apartarPortada(true); mapa.easeTo({zoom:mapa.getZoom() + d, duration:quieto ? 0 : 320}); }
  };

  /* Una tesela del planeta de noche: relieve de Blue Marble y luces de Black Marble (NASA GIBS), con el tono de
     compartido/revelado.py. Es la misma cuenta, sin el contraste local, que necesita ver las teselas vecinas. */
  async function revelarTesela({url}, control) {
    const [, zt, x, y] = url.match(/noche:\/\/(\d+)\/(\d+)\/(\d+)/).map(Number), GIBS = 'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best';
    const leer = async (u, obligatoria) => {
      const r = await fetch(u, {signal:control.signal});
      if (!r.ok) { if (obligatoria) throw new Error(`GIBS respondió ${r.status}`); return null; }
      return createImageBitmap(await r.blob());
    };
    const [relieve, luces] = await Promise.all([
      leer(`${GIBS}/BlueMarble_ShadedRelief_Bathymetry/default/GoogleMapsCompatible_Level8/${zt}/${y}/${x}.jpeg`, true),
      leer(`${GIBS}/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/${zt}/${y}/${x}.png`, false)]);
    const lienzo = new OffscreenCanvas(256, 256), c = lienzo.getContext('2d', {willReadFrequently:true});
    const pixeles = i => { c.clearRect(0, 0, 256, 256); c.drawImage(i, 0, 0, 256, 256); return c.getImageData(0, 0, 256, 256); };
    const r = pixeles(relieve), d = r.data, l = luces ? pixeles(luces).data : null;
    const T = [[0, 7, 12, 17], [.22, 13, 21, 27], [.5, 27, 39, 47], [.78, 58, 75, 84], [1, 112, 129, 136]];
    const tabla = new Uint8Array(256 * 3);
    for (let k = 0; k < 256; k++) { const t = k / 255, i = Math.max(1, T.findIndex(p => p[0] >= t)), a = T[i - 1], b = T[i], f = (t - a[0]) / (b[0] - a[0]); for (let q = 0; q < 3; q++) tabla[k * 3 + q] = a[q + 1] + (b[q + 1] - a[q + 1]) * f; }
    for (let i = 0; i < d.length; i += 4) {
      const mar = Math.min(1, Math.max(0, (d[i + 2] - d[i] * 1.05) / 34));
      const tierra = Math.min(1, ((.35 * d[i] + .45 * d[i + 1] + .2 * d[i + 2]) / 255) ** 1.15 * 1.15 + .1), t = tierra * (1 - mar) + d[i + 2] / 255 * .3 * mar;
      let brillo = 0;
      if (l) { const v = Math.min(1, Math.max(0, ((.4 * l[i] + .4 * l[i + 1] + .2 * l[i + 2]) / 255 - .24) / .72)); brillo = v ** 1.2 * .8; }
      const k = Math.round(Math.min(1, t) * 255) * 3;
      d[i] = tabla[k] + (242 - tabla[k]) * brillo; d[i + 1] = tabla[k + 1] + (246 - tabla[k + 1]) * brillo; d[i + 2] = tabla[k + 2] + (248 - tabla[k + 2]) * brillo; d[i + 3] = 255;
    }
    c.putImageData(r, 0, 0);
    return {data:await createImageBitmap(lienzo)};
  }
}
