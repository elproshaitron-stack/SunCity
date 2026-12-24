/*
 * SunCity · Portada
 * La cámara baja con el desplazamiento de la página: planeta, norte de México, Hermosillo. Es la escena de las dos vías, con su
 * mismo motor y sus mismos datos: nada aquí es una ilustración.
 *
 * Solo se enciende en pantallas anchas, con WebGL y sin pedir menos movimiento ni ahorro de datos, y después del primer dibujo.
 * En los demás casos quedan las tres capturas de la misma escena, que cambian con cada paso.
 */
import {$, ancha, cifraSigno, quieto, token} from '../piezas.js';

const viaje = $('viaje'), pasos = [...viaje.querySelectorAll('.paso')], fotos = [...viaje.querySelectorAll('.viaje-foto')];
const captura = new URLSearchParams(location.search).get('captura');   // lo usa capturar.py: escena viva sin texto en un paso fijo
const suave = t => t * t * (3 - 2 * t), limitar = t => Math.min(1, Math.max(0, t));

// Avance del viaje: 0 en el planeta, 1 en el norte, 2 en Hermosillo. Cada paso tiene un descanso y el resto es recorrido
function avance() {
  if (captura !== null) return Number(captura);
  const alto = innerHeight, centro = scrollY + alto;
  const llegada = pasos.map(p => p.offsetTop + p.offsetHeight + viaje.offsetTop);   // cuando el texto del paso termina de entrar
  for (let k = 0; k < llegada.length - 1; k++) {
    const sale = llegada[k] + alto * .12, llega = llegada[k + 1] - alto * .16;
    if (centro <= sale) return k;
    if (centro < llega) return k + (centro - sale) / (llega - sale);
  }
  return llegada.length - 1;
}
function marcarPaso() {
  const t = avance(), k = Math.round(t);
  viaje.dataset.paso = k;
  viaje.toggleAttribute('data-llego', Math.abs(t - k) < .16);   // los rótulos solo se ven con la cámara en su lugar
  fotos.forEach((f, i) => f.toggleAttribute('data-activa', i === k));
}
addEventListener('scroll', marcarPaso, {passive:true});
marcarPaso();

/* ── Las cifras del texto salen de los mismos archivos que usan las vías ── */
const RAIZ = new URL('../../', import.meta.url), json = r => fetch(new URL(r, RAIZ)).then(x => { if (!x.ok) throw new Error(x.status); return x.json(); });
async function cifras() {
  const [{lector}, resumen] = await Promise.all([import('../../via-a/js/ciudades3d.js'), json('via-a/datos/norte.json')]);
  const leer = lector(resumen), ids = Object.keys(resumen.resultados), cuenta = (v, signo) => ids.filter(id => { const r = leer(id, v, 0); return r && r.p < .05 && r.direccion === signo; }).length;
  const suben = cuenta('T2M', 1), secas = cuenta('PRECTOTCORR', -1);
  $('dato-norte').textContent = `En la región de ${suben} de las ${ids.length} ciudades más grandes del norte de México, la temperatura media del aire sube de forma significativa desde 1981.${secas ? ` En la de ${secas}, llueve menos.` : ''}`;
}

/* ── Escena viva ── */
async function encender() {
  const [, , {camara, crearResplandor, crearRotulos, montar}, {crearEscena, aCeldas}, {APARECE, crearCiudades, lector, pasoSuave}, {cargarDatos, rutaEscena}, {estadoSector, sinTendencia}, {colorCalor}, {centroide}, {hojaDeMapLibre, tokenRGB}] = await Promise.all([
    new Promise((bien, mal) => document.head.append(Object.assign(document.createElement('script'), {src:new URL('compartido/vendor/maplibre/maplibre-gl.js', RAIZ).href, onload:bien, onerror:mal}))),
    document.fonts.load('500 12px Archivo'), import('../vista.js'), import('../escena.js'), import('../../via-a/js/ciudades3d.js'), import('../../via-b/datos.js'), import('../../via-b/semaforo.js'),
    import('../lst-noche.js'), import('../../via-b/nombres.js'), import('../piezas.js')]);
  hojaDeMapLibre();
  const [ficha, resumen, siluetas, fotoA, hermosillo] = await Promise.all([json('via-a/datos/ciudades.json'), json('via-a/datos/norte.json'), json('via-a/datos/siluetas.geojson'), json('via-a/datos/escena/escena.json'), cargarDatos()]);
  const {sectores, primarios, foto:fotoB, trazos} = hermosillo, estadoDe = id => estadoSector(primarios.get(id));

  const foto = (e, url) => ({type:'image', url, coordinates:e.esquinas}), deA = n => foto(fotoA[n], new URL(`via-a/datos/escena/${fotoA[n].versiones[0].archivo}`, RAIZ).href);
  const zoom = (...p) => ['interpolate', ['linear'], ['zoom'], ...p], luna = token('--luna');
  // El globo mide según la pantalla; justo después empieza a abrirse en mapa plano, que es donde viven los bloques
  const zPlaneta = () => { const w = innerWidth, h = innerHeight; return Math.log2((ancha() ? Math.min(w * .58, h * .98) : Math.min(w * 1.02, h * .6)) / 512 * Math.PI); }, z0 = zPlaneta();
  const mapa = new maplibregl.Map({
    container:'viva', interactive:false, attributionControl:false, fadeDuration:0, maxPitch:70, canvasContextAttributes:{antialias:true, preserveDrawingBuffer:captura !== null}, center:[-100, 22], zoom:1.6,
    style:{version:8, projection:{type:['interpolate', ['linear'], ['zoom'], z0 + .12, 'vertical-perspective', z0 + .8, 'mercator']},
      sky:{'sky-color':token('--pizarra-950'), 'horizon-color':token('--pizarra-300'), 'fog-color':token('--pizarra-950'), 'atmosphere-blend':zoom(0, .7, z0, .6, z0 + .7, 0)},
      sources:{planeta:deA('planeta'), norte:deA('norte'), lejos:foto(fotoB.imagenes.lejos, rutaEscena(fotoB.imagenes.lejos.versiones[0].archivo)), cerca:foto(fotoB.imagenes.cerca, rutaEscena(fotoB.imagenes.cerca.versiones[0].archivo)),
        trazos:{type:'geojson', data:{type:'FeatureCollection', features:trazos.lineas.map(([k, , c]) => ({type:'Feature', properties:{k}, geometry:{type:'LineString', coordinates:c}}))}}},
      layers:[{id:'fondo', type:'background', paint:{'background-color':token('--pizarra-950')}},
        {id:'planeta', type:'raster', source:'planeta', maxzoom:5, paint:{'raster-fade-duration':0, 'raster-opacity':zoom(3.6, 1, 4.6, 0)}},
        {id:'norte', type:'raster', source:'norte', paint:{'raster-fade-duration':0, 'raster-opacity':zoom(Math.min(2.6, z0 + .2), 0, Math.min(3.4, z0 + .9), 1, 7, 1, 8.8, .22)}},
        {id:'lejos', type:'raster', source:'lejos', minzoom:7, paint:{'raster-fade-duration':0, 'raster-opacity':zoom(7, 0, 8.6, 1)}},
        {id:'cerca', type:'raster', source:'cerca', minzoom:9, paint:{'raster-fade-duration':0, 'raster-opacity':zoom(9, 0, 10, 1)}},
        {id:'rio', type:'line', source:'trazos', minzoom:8.5, filter:['==', ['get', 'k'], 3], paint:{'line-color':token('--escarcha-300'), 'line-width':zoom(9, .8, 13, 2.4), 'line-opacity':zoom(8.5, 0, 9.5, .42)}},
        {id:'vias', type:'line', source:'trazos', minzoom:8.5, filter:['!=', ['get', 'k'], 3], paint:{'line-color':luna, 'line-width':zoom(9, .5, 13, 1.5), 'line-opacity':zoom(8.5, 0, 9.5, .46)}}]}
  });
  await new Promise((bien, mal) => { mapa.once('load', bien); setTimeout(() => mal(new Error('la escena tardó demasiado')), 20000); });

  // Las dos escenas, cada una con sus alturas atadas al recorrido: el norte se levanta al llegar y Hermosillo al entrar
  // Las ciudades aparecen cuando el globo ya se abrió del todo en mapa plano, y la vista del norte nunca queda más lejos que eso
  const nacen = Math.min(2.9, z0 + .8);
  let crece = [0, 0];
  const siluetaDe = new Map(siluetas.features.map(f => [f.properties.id, f.geometry])), leer = lector(resumen);
  const norte = crearCiudades({ciudades:ficha.ciudades, siluetas:siluetaDe, escala:ancha() ? 1 : .62, desde:nacen, segun:{crece:() => crece[0], opaco:m => 1 - pasoSuave(7.2, 8.6, m.getZoom())}});
  const ciudad = crearEscena({id:'hermosillo', rampa:colorCalor, quieto:true, luz:tokenRGB('--calor-100'), frio:tokenRGB('--escarcha-300'), neutro:tokenRGB('--pizarra-200'),
    grupos:sectores.map(f => ({id:f.properties.id, geometria:f.geometry})), segun:{alto:() => crece[1], opaco:m => pasoSuave(8.2, 9.6, m.getZoom())}});
  const brillo = crearResplandor(mapa, $('resplandor'));
  montar(mapa, norte.escena.capa); montar(mapa, ciudad.capa);
  await norte.mostrar(leer, 'T2M', 0, {pasada:false});
  await ciudad.poner(p => { const id = sectores[p.grupo].properties.id, e = estadoDe(id), b = primarios.get(id)?.pendiente_c_decada; return sinTendencia(e) ? {valor:0, altura:.03, sinDato:true} : {valor:limitar((b + .2) / .8), altura:Math.max(.03, b * 5), hueca:e === 'neutro', fria:e === 'baja'}; }, {pasada:false});

  const rotulosNorte = crearRotulos(mapa, $('rotulos-norte'), ficha.ciudades.map((c, k) => ({id:c.id, c, prioridad:norte.prioridad(c), anclar:() => norte.escena.proyectar(...norte.escena.centro(k), norte.escena.altura(k))})), {tallo:() => 26, subida:58});
  rotulosNorte.escribir(({c}) => { const r = leer(c.id, 'T2M', 0); return {nombre:c.nombre, lectura:cifraSigno(r.valor), estado:r.estado}; });
  const rotulosCiudad = crearRotulos(mapa, $('rotulos-ciudad'), sectores.map(f => {
    const [lat, lon] = centroide(f), [cx, cy] = aCeldas(lon, lat), x = cx - ciudad.ox, y = cy - ciudad.oy, b = ciudad.piezaEn(x, y);
    return {id:f.properties.id, f, anclar:() => ciudad.proyectar(x, y, b >= 0 ? ciudad.altura(b) : 0)};
  }));
  rotulosCiudad.escribir(({f}) => { const id = f.properties.id, e = estadoDe(id); return {nombre:f.properties.nombre, lectura:sinTendencia(e) ? 'sin cálculo' : cifraSigno(primarios.get(id).pendiente_c_decada), estado:e}; });
  mapa.on('render', () => { brillo(); const k = viaje.dataset.paso; if (k === '1') rotulosNorte.colocar(); if (k === '2') rotulosCiudad.colocar(); });

  /* ── Cámara: tres puntos y el camino entre ellos ── */
  let puntos = [];
  const vertices = g => (g.type === 'MultiPolygon' ? g.coordinates.flat(2) : g.coordinates.flat(1));
  function medir() {
    // En pantallas anchas la escena empieza donde termina el texto más ancho
    const texto = Math.max(...pasos.flatMap(p => [...p.querySelectorAll('p')]).map(p => p.getBoundingClientRect().right));
    const {innerWidth:w, innerHeight:h} = window, libre = ancha(), margen = libre ? {left:Math.round(Math.max(w * .34, Math.min(w * .52, texto + 12))), right:Math.round(w * .075), top:120, bottom:70} : {left:14, right:22, top:80, bottom:Math.round(h * .46)};
    const planeta = libre ? {left:Math.round(w * .42), right:0, top:Math.round(h * .06), bottom:0} : {left:0, right:0, top:40, bottom:Math.round(h * .42)};
    puntos = [
      {center:new maplibregl.LngLat(-101, 24), zoom:zPlaneta(), pitch:0, bearing:-10, padding:planeta},
      camara(mapa, ficha.ciudades.map(c => [c.lon, c.lat]), {pitch:44, bearing:-7}, margen, {techo:() => norte.altoLejos * .8 + (libre ? 60 : 10), min:nacen + APARECE, max:7}),
      camara(mapa, sectores.flatMap(f => vertices(f.geometry)), {pitch:56, bearing:-17}, margen, {techo:z => 1.6 * 2 ** z * 512 / 32768 + 50})];
  }
  const M = maplibregl.MercatorCoordinate;
  function mover() {
    const t = avance(), k = Math.min(1, Math.floor(t)), f = suave(limitar(t - k)), a = puntos[k], b = puntos[k + 1], mezcla = (x, y) => x + (y - x) * f;
    const z = mezcla(a.zoom, b.zoom), ea = 2 ** -a.zoom, eb = 2 ** -b.zoom;
    // El destino se acerca a su lugar al mismo ritmo que crece la imagen: la cámara cae hacia él en vez de barrer el mapa
    const g = Math.abs(ea - eb) < 1e-9 ? f : (ea - 2 ** -z) / (ea - eb), A = M.fromLngLat(a.center), B = M.fromLngLat(b.center);
    crece = [limitar((t - .45) / .55), limitar((t - 1.62) / .38)].map(suave);
    mapa.jumpTo({center:new M(A.x + (B.x - A.x) * g, A.y + (B.y - A.y) * g).toLngLat(), zoom:z, pitch:mezcla(a.pitch, b.pitch), bearing:mezcla(a.bearing, b.bearing),
      padding:Object.fromEntries(['left', 'right', 'top', 'bottom'].map(q => [q, mezcla(a.padding[q], b.padding[q])]))});
  }
  // El seguimiento va un poco atrás del desplazamiento, para que la rueda del ratón no se sienta a saltos
  medir(); mover();
  let pendiente = 0;
  addEventListener('scroll', () => { if (!pendiente) pendiente = requestAnimationFrame(() => { pendiente = 0; mover(); }); }, {passive:true});
  addEventListener('resize', () => { mapa.resize(); medir(); mover(); });
  await new Promise(fin => mapa.once('idle', fin));
  viaje.setAttribute('data-viva', '');
  viaje.dataset.lista = '';
}

cifras().catch(() => null);   // sin red quedan las cifras escritas en la página
const puede = ancha() && !quieto && !navigator.connection?.saveData && document.createElement('canvas').getContext('webgl2');
if (captura !== null) { document.documentElement.dataset.captura = ''; encender(); }
else if (puede) {
  const luego = window.requestIdleCallback || (f => setTimeout(f, 400));
  const empezar = () => luego(() => encender().catch(e => console.warn('Portada: quedan las capturas.', e.message)), {timeout:1500});
  if (document.readyState === 'complete') empezar(); else addEventListener('load', empezar);
}
