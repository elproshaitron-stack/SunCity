/*
 * SunCity · Vía A · ¿Qué cambia en mi región?
 * Dónde, qué variable y qué temporada. Descarga una vez por lugar las cinco variables de POWER y recalcula al instante.
 * Une la escena (escenario.js), la consola (consola.js), la tabla de ciudades (norte.js) y el resultado del lugar elegido.
 *
 * Power (power.js) y Tendencia (tendencia.js) son guiones clásicos porque también corren en Node: ahí se comparan con
 * Python y se resume norte.json, así que la página, la tabla y las pruebas usan exactamente el mismo cálculo.
 */
import {dibujarSerieAnual} from '../../compartido/serie-anual.js';
import {dominio, eje, marcas} from '../../compartido/regla.js';
import {$, crear, cifra, cifraSigno, fmtPersonas, ancha, notaDeUbicacion, quieto} from '../../compartido/piezas.js';
import {diferir} from '../../compartido/vista.js';
import {crearEscenario} from './escenario.js';
import {celda, lector} from './ciudades3d.js';
import {crearConsola} from './consola.js';
import {crearTabla} from './norte.js';
import {estadoDe} from './escala.js';

const {Power, Tendencia} = window;
const DATOS = new URL('../datos/', import.meta.url);
const MINIMAS = [   // si no se pudiera leer ciudades.json, la página sigue sirviendo con las dos de siempre (D12)
  {id:'hermosillo', nombre:'Hermosillo', estado:'Sonora', lat:29.07, lon:-110.97, poblacion:855563},
  {id:'mexicali', nombre:'Mexicali', estado:'Baja California', lat:32.62, lon:-115.45, poblacion:854186}];

const leer = async nombre => { const r = await fetch(new URL(nombre, DATOS)); if (!r.ok) throw new Error(`${nombre}: ${r.status}`); return r.json(); };
const completo = c => `${c.nombre}, ${c.estado}`;
const fmtP = p => p < .001 ? '< 0.001' : p.toFixed(3);
const mayuscula = t => t.charAt(0).toUpperCase() + t.slice(1);
const textoTemporada = mes => mes ? ` de ${Power.MESES[mes - 1]}` : ' del año';
const nombreLugar = l => l.nombre || `el punto ${cifra(l.lat)}, ${cifra(l.lon)}`;
// El dato es de la celda que rodea al lugar, no de la ciudad (docs/01-PLAN.md, 7): así se nombra en cada resultado
const regionDe = l => l.ciudad ? `la región de ${l.nombre}` : l.nombre || `la región del punto ${cifra(l.lat)}, ${cifra(l.lon)}`;

async function iniciar() {
  const [ficha, resumen] = await Promise.all(['ciudades.json', 'norte.json'].map(n => leer(n).catch(() => null)));
  const CIUDADES = ficha?.ciudades || MINIMAS, ciudadDe = id => CIUDADES.find(c => c.id === id);
  const HERMOSILLO = ciudadDe('hermosillo') || MINIMAS[0];

  // La media del aire es el indicador más común del clima; las otras cuatro están a un toque
  const estado = {lugar:null, variable:'T2M', mes:0, datos:null, origen:'', serie:null, res:null};
  const cache = {};
  let pedido = 0;

  /* ── Resultados ya calculados de cada ciudad (norte.json) ── */
  const resultadoDe = lector(resumen);

  /* ── Escena, consola y tabla ── */
  const escenario = diferir({
    boton:$('encender'), ordenes:['elegir', 'senalar', 'mostrar', 'norte', 'planeta', 'acercar', 'entrada'],
    // Las siluetas y las fotografías solo las usa la escena
    datos:() => Promise.all(['siluetas.geojson', 'escena/escena.json'].map(n => leer(n).catch(() => null))),
    crear([siluetas, foto]) {
      const escena = crearEscenario({ciudades:CIUDADES, siluetas:new Map((siluetas?.features || []).map(f => [f.properties.id, f.geometry])), foto, resultadoDe,
        alElegirCiudad:id => elegirCiudad(id), alElegirPunto:(lat, lon) => fijarLugar({lat, lon}, {ir:true}),
        alSenalar(id) { tabla.senalar(id); consola.marca(id ? resultadoDe(id, estado.variable, estado.mes)?.valor : estado.res?.pendiente_c_decada); }});
      if (!escena.disponible) $('timon').hidden = true;
      return escena;
    }});
  const encender = () => { escenario.encender().catch(() => {}); };   // si no se puede, diferir ya lo avisó en la página
  const consola = crearConsola({
    alVariable(v) { estado.variable = v; cambiar(); }, alTemporada(m) { estado.mes = m; cambiar(); }});
  function elegirCiudad(id, op) { const c = ciudadDe(id); if (c) fijarLugar({lat:c.lat, lon:c.lon, nombre:completo(c), ciudad:c}, {ir:true, ...op}); }
  // Desde la tabla, que queda debajo de todo, la página sube a donde está el resultado
  const tabla = crearTabla({ciudades:CIUDADES, resultadoDe, alSenalar:id => escenario.senalar(id), alElegir(id) {
    elegirCiudad(id);
    if (ancha()) scrollTo({top:0, behavior:quieto ? 'auto' : 'smooth'}); else $('resultado').scrollIntoView({behavior:quieto ? 'auto' : 'smooth'});
  }});

  function cambiar() {
    consola.poner(estado.variable, estado.mes);
    pintarNorte();
    calcular();
  }
  function pintarNorte(dura) {
    escenario.mostrar(estado.variable, estado.mes, dura);
    // La fotografía con que abre el celular es la media del aire del año: cualquier otra cosa necesita la escena
    const otra = estado.variable !== 'T2M' || estado.mes !== 0;
    document.querySelector('.escenario').toggleAttribute('data-otra', otra);
    if (otra) encender();
    tabla.pintar(estado.variable, estado.mes, estado.lugar?.ciudad?.id);
    escribirHallazgo();
  }
  // Lo que se puede afirmar del conjunto, para la variable y la temporada elegidas
  function escribirHallazgo() {
    const v = Power.VARIABLES[estado.variable], todas = CIUDADES.map(c => resultadoDe(c.id, estado.variable, estado.mes)).filter(Boolean);
    if (!todas.length) return;
    const sig = todas.filter(r => r.p < .05), suben = sig.filter(r => r.direccion > 0).length, bajan = sig.filter(r => r.direccion < 0).length;
    const sujeto = `${v.corta}${textoTemporada(estado.mes)}`, todasTxt = `las ${todas.length} ciudades más grandes del norte de México`;
    $('hallazgo').textContent = suben || bajan
      ? `En la región de ${Math.max(suben, bajan)} de ${todasTxt}, ${sujeto} ${suben >= bajan ? 'sube' : 'baja'} de forma significativa desde ${Power.INICIO}${suben && bajan ? `; en la de ${Math.min(suben, bajan)}, ${suben >= bajan ? 'baja' : 'sube'}` : ''}.`
      : `En la región de ninguna de ${todasTxt} se puede afirmar que ${sujeto} esté cambiando desde ${Power.INICIO}.`;
    $('norte-texto').replaceChildren(`Cambio por década de la región que rodea a cada ciudad${estado.mes ? `, solo ${Power.MESES[estado.mes - 1]}` : ', año completo'}, ${Power.INICIO}-${Power.FIN}. La línea muestra ${v.nombre.toLowerCase()} con su rango del 95 %`,
      crear('span', 'norte-cinco', ', y las columnas, las cinco variables'), `. Son ${todas.length} pruebas a la vez, sin ajustar el valor p: con ninguna tendencia real, cerca de una saldría significativa por azar.`);
  }

  /* ── Selector de ciudades, coordenadas y ubicación ── */
  const porEstado = new Map(); CIUDADES.forEach(c => porEstado.set(c.estado, [...(porEstado.get(c.estado) || []), c]));
  for (const [nombre, lista] of [...porEstado].sort((a, b) => a[0].localeCompare(b[0], 'es'))) {
    const g = document.createElement('optgroup'); g.label = nombre;
    lista.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')).forEach(c => g.append(new Option(c.nombre, c.id)));
    $('ciudad').append(g);
  }
  $('ciudad').addEventListener('change', e => { if (e.target.value) elegirCiudad(e.target.value); });

  $('ir').addEventListener('click', () => {
    const lat = parseFloat($('lat').value), lon = parseFloat($('lon').value), malLat = isNaN(lat) || Math.abs(lat) > 90, malLon = isNaN(lon) || Math.abs(lon) > 180;
    // El error va junto al campo que lo tiene (componentes.js); sin él, en la línea de estado
    if (window.SC) {
      SC.errorCampo('lat', malLat ? 'Escribe una latitud entre −90 y 90.' : null);
      SC.errorCampo('lon', malLon ? 'Escribe una longitud entre −180 y 180.' : null);
      if (malLat || malLon) { $(malLat ? 'lat' : 'lon').focus(); return; }
    } else if (malLat || malLon) { mostrarEstado('Escribe una latitud entre −90 y 90 y una longitud entre −180 y 180.', 'error'); return; }
    fijarLugar({lat, lon}, {ir:true});
  });
  for (const id of ['lat', 'lon']) $(id).addEventListener('keydown', e => { if (e.key === 'Enter') $('ir').click(); });

  /* El navegador pide permiso. La posición se redondea a una décima de grado (unos 10 km) antes de usarla: es lo único que
     viaja, como coordenadas de la consulta a NASA POWER, y no se guarda. */
  const NOTA = 'Se redondea a unos 10 km y solo se usa para pedir la serie a NASA POWER. SunCity no la guarda.', nota = notaDeUbicacion($('ubicar-nota'));
  $('ubicar').addEventListener('click', () => {
    const b = $('ubicar'), problema = {error:true, dura:12000};
    const ocupado = si => { if (window.SC) SC.cargando(b, si); else b.disabled = si; };
    if (!navigator.geolocation) { nota.decir('Este navegador no puede dar tu ubicación. Elige una ciudad o escribe la latitud y la longitud.', problema); return; }
    ocupado(true); nota.decir('Esperando tu permiso y la posición…');
    navigator.geolocation.getCurrentPosition(p => {
      ocupado(false);
      const lat = Math.round(p.coords.latitude * 10) / 10, lon = Math.round(p.coords.longitude * 10) / 10;
      fijarLugar({lat, lon, nombre:'tu zona'}, {ir:true});
      nota.decir(`Usando tu zona: ${cifra(lat, 1)}, ${cifra(lon, 1)}. ${NOTA}`, {dura:7000});
    }, err => {
      ocupado(false);
      nota.decir(err?.code === 1 ? 'No diste permiso para usar tu ubicación. Puedes elegir una ciudad, tocar el mapa o escribir las coordenadas.'
        : err?.code === 3 ? 'La ubicación tardó demasiado. Inténtalo de nuevo o elige un punto en el mapa.'
          : 'No se pudo determinar tu ubicación. Elige un punto en el mapa o escribe las coordenadas.', problema);
    }, {enableHighAccuracy:false, timeout:12000, maximumAge:600000});
  });

  for (const b of ['ir', 'ubicar']) $(b).disabled = false;   // ya responden

  /* ── Datos ── */
  const claveDe = l => `${l.lat.toFixed(2)},${l.lon.toFixed(2)}`;
  function fijarLugar(lugar, {ir = false} = {}) {
    nota.quitar();   // la nota de la ubicación hablaba del lugar anterior
    lugar.lat = Math.round(lugar.lat * 100) / 100; lugar.lon = Math.round(lugar.lon * 100) / 100;
    if (!lugar.ciudad) { const c = CIUDADES.find(x => x.lat === lugar.lat && x.lon === lugar.lon); if (c) { lugar.ciudad = c; lugar.nombre = completo(c); } }
    estado.lugar = lugar;
    pintarLugar();
    escenario.elegir(lugar, ir);
    if (ir) encender();   // elegir un lugar es volar hacia él
    tabla.elegir(lugar.ciudad?.id);
    const mio = ++pedido, clave = claveDe(lugar);
    if (cache[clave]) { ({json:estado.datos, origen:estado.origen} = cache[clave]); calcular(); return; }
    estado.datos = estado.serie = estado.res = null;
    guardarEnURL();
    mostrarCarga(`Descargando ${Power.FIN - Power.INICIO + 1} años de NASA POWER para ${nombreLugar(lugar)}…`);
    Power.cargar(lugar.lat, lugar.lon, lugar.ciudad && new URL(`${lugar.ciudad.id}.json`, DATOS).href).then(r => {
      cache[clave] = r;
      if (mio !== pedido) return;
      estado.datos = r.json; estado.origen = r.origen;
      calcular();
    }).catch(err => { if (mio === pedido) mostrarErrorDescarga(lugar, err); });
  }
  function pintarLugar() {
    const l = estado.lugar, c = l.ciudad, m = celda(l.lat, l.lon);
    $('lugar-nombre').textContent = mayuscula(nombreLugar(l));
    $('lugar-datos').textContent = c ? `${fmtPersonas(c.poblacion)} personas${c.area_km2 ? ` en ${Math.round(c.area_km2)} km² de mancha urbana` : ''} (INEGI, 2020)` : 'Un punto elegido en el mapa';
    $('lat').value = l.lat.toFixed(2); $('lon').value = l.lon.toFixed(2);
    $('ciudad').value = c?.id || '';
    if (window.SC) { SC.errorCampo('lat', null); SC.errorCampo('lon', null); }
    // Una ciudad grande, o una junto a la orilla, reparte su mancha entre varias celdas: se dice cuánta cae en la suya
    const parte = Math.round(c?.en_celda * 100), reparto = !(parte >= 0) ? '' : parte >= 100 ? ' Toda la mancha urbana cae en ella.'
      : parte < 50 ? ` En ella cae solo ${parte} % de la mancha urbana: el resto queda en celdas vecinas, con otro dato.` : ` En ella cae ${parte} % de la mancha urbana; el resto queda en celdas vecinas.`;
    $('celda-texto').replaceChildren(`El dato sale de la celda de MERRA-2 que contiene ${c ? 'el centro de la ciudad' : 'este punto'}: unos ${Math.round(m.anchoKm)} × ${Math.round(m.altoKm)} km`, crear('span', 'solo-pantalla', ', el contorno punteado'), `.${reparto}`);
    const dLat = l.lat - HERMOSILLO.lat, dLon = (l.lon - HERMOSILLO.lon) * Math.cos(l.lat * Math.PI / 180);
    $('puente').hidden = Math.hypot(dLat, dLon) > .5;   // alrededor de 55 km
  }

  /* ── Cálculo y resultado ── */
  function calcular() {
    guardarEnURL();
    if (!estado.datos) return;
    const s = Power.serie(estado.datos, estado.variable, estado.mes), r = Tendencia.tendencia(s.anios, s.valores);
    estado.serie = s; estado.res = r;
    pintar(s, r);
    // Los doce meses y el año del mismo lugar, para ver en qué época se nota más
    consola.temporadas(Array.from({length:13}, (_, m) => {
      const t = Power.serie(estado.datos, estado.variable, m), q = Tendencia.tendencia(t.anios, t.valores);
      return {valor:q.pendiente_c_decada, estado:estadoDe(Math.sign(q.s), q.p, estado.variable)};
    }));
  }

  function pintar(s, r) {
    const v = Power.VARIABLES[estado.variable], u = v.unidad, l = estado.lugar, region = regionDe(l), sujeto = v.corta + textoTemporada(estado.mes);
    const a0 = s.anios[0], a1 = s.anios.at(-1);
    terminarCarga();
    // Encabezado de la hoja impresa
    $('imp-contexto').textContent = `${mayuscula(region)} (${cifra(l.lat)}, ${cifra(l.lon)}). ${v.nombre}, ${estado.mes ? `${Power.MESES[estado.mes - 1]} de cada año` : 'año completo'}`;
    $('imp-origen').textContent = `Consultado el ${new Date().toLocaleDateString('es-MX', {day:'numeric', month:'long', year:'numeric'})}. ${location.href}`;
    mostrarEstado(`Datos de NASA POWER, ${a0}-${a1}, ${estado.origen === 'en vivo' ? 'descargados ahora' : 'copia guardada'}`);
    if (estado.origen === 'guardado') {
      const version = estado.datos.header?.api ? ` (API ${estado.datos.header.api.version})` : '';
      mostrarAviso('advertencia', 'Sin respuesta de NASA POWER',
        `Se muestra la copia guardada de ${nombreLugar(l)}${version}, con la misma serie ${Power.INICIO}-${Power.FIN}. El cálculo es igual; solo cambia de dónde vienen los datos.`,
        {texto:'Intentar en vivo', alHacer() { delete cache[claveDe(l)]; fijarLugar(l); }});
    }
    $('escala').hidden = false;

    // Punto sin ningún dato para esta variable y temporada
    if (r.n_anios === 0) {
      $('tarjeta').hidden = true; $('vacio').hidden = false;
      $('vacio-titulo').textContent = 'Sin datos para este punto';
      $('vacio-texto').textContent = `NASA POWER no tiene valores de ${v.nombre.toLowerCase()}${textoTemporada(estado.mes)} en ${region}. Prueba otra variable, otra temporada u otro punto.`;
      anunciar(`${$('vacio-titulo').textContent}. ${$('vacio-texto').textContent}`);
      consola.marca(null);
      return;
    }
    $('tarjeta').hidden = false;
    const sello = $('sello'), titular = $('titular'), b = r.pendiente_c_decada, direccion = Math.sign(r.s), forma = estadoDe(direccion, r.p, estado.variable);
    if (isNaN(b)) {
      sello.className = 'sc-insignia sc-insignia--sin-calculo'; sello.textContent = 'Sin cálculo';
      titular.className = 'cifra-mayor'; titular.replaceChildren(crear('span', 'cifra-mayor-texto', 'No hay suficientes años con datos'));
      $('frase').textContent = `Solo hay ${r.n_anios} años válidos para ${sujeto} en ${region}.`;
      for (const id of ['c-pend', 'c-rango', 'c-p']) $(id).textContent = '—';
      $('c-n').textContent = r.n_anios; $('grafica').replaceChildren(); $('regla-lugar').replaceChildren();
      anunciar(`Sin cálculo: solo hay ${r.n_anios} años válidos.`); consola.marca(null);
      return;
    }

    // La flecha sigue al signo y el color, al significado: menos lluvia es una flecha hacia abajo en cálido
    const sig = r.p < .05, nulo = Number(b.toFixed(2)) === 0, flecha = direccion > 0 ? 'sube' : 'baja', dir = `${flecha} ${nulo ? 'menos de 0.01' : `en promedio ${cifra(Math.abs(b))}`} ${u} por década`;
    sello.className = `sc-insignia sc-insignia--${!sig ? 'neutro' : flecha === forma ? forma : `${flecha} sc-insignia--${forma === 'sube' ? 'calido' : 'frio'}`}`;
    sello.textContent = sig ? 'Significativo' : 'Sin evidencia suficiente todavía';
    titular.className = `cifra-mayor cifra-mayor--${forma}`;
    titular.replaceChildren(crear('span', 'cifra-mayor-numero', cifraSigno(b)), ' ', crear('span', 'cifra-mayor-unidad', nulo ? `${u} por década, prácticamente sin cambio` : `${u} por década`));
    // La regla abarca todas las ciudades: se ve dónde cae este lugar entre ellas
    const comunes = CIUDADES.map(c => resultadoDe(c.id, estado.variable, estado.mes)).filter(Boolean).map(x => ({valor:x.valor}));
    const propio = {valor:b, inf:r.ic95_inf, sup:r.ic95_sup, estado:forma}, limites = dominio([...comunes, propio]), marcasEje = crear('div', 'regla-escala');
    marcas(marcasEje, limites, {cero:'sin cambio', unidad:u});
    $('regla-lugar').replaceChildren(eje(propio, limites), marcasEje);

    const cruzaCero = r.ic95_inf <= 0 && r.ic95_sup >= 0;
    $('frase').textContent = sig
      ? `En ${region}, ${sujeto} ${dir} entre ${a0} y ${a1}. Con 95 % de confianza, el cambio por década está entre ${cifraSigno(r.ic95_inf)} y ${cifraSigno(r.ic95_sup)} ${u}. Mann-Kendall indica que la tendencia es significativa (p ${r.p < .001 ? '< 0.001' : `= ${fmtP(r.p)}`}).${cruzaCero ? ' El rango incluye el cero, así que conviene leer el signo con cautela.' : ''}`
      : `En ${region}, la pendiente estimada de ${sujeto} es ${cifraSigno(b)} ${u} por década entre ${a0} y ${a1}, pero los datos no alcanzan para distinguirla de las variaciones normales entre años (p = ${fmtP(r.p)}). Que no sea significativa también es un resultado: todavía no hay evidencia suficiente de cambio.`;
    anunciar(`${sello.textContent}. En ${region}, ${sig ? `${sujeto} ${dir}` : `la pendiente estimada de ${sujeto} es ${cifraSigno(b)} ${u} por década y no se distingue de cero`}.`);
    $('c-pend').textContent = `${cifraSigno(b)} ${u}`;
    $('c-rango').textContent = `${cifraSigno(r.ic95_inf)} a ${cifraSigno(r.ic95_sup)}`;
    $('c-p').textContent = fmtP(r.p);
    $('c-n').textContent = `${r.n_anios} de ${s.anios.length}`;
    dibujarSerieAnual($('grafica'), {anios:s.anios, valores:s.valores, resultado:r, unidad:u, incluirCero:false, estado:forma});
    consola.marca(b);
  }

  /* ── Estados del panel ── */
  const anunciar = texto => { $('anuncio').textContent = texto; };
  const ocultarResultado = () => { for (const id of ['tarjeta', 'escala', 'vacio', 'aviso']) $(id).hidden = true; };
  function mostrarCarga(texto) {
    anunciar(texto); ocultarResultado(); consola.marca(null); consola.temporadas(null);
    $('esqueleto').hidden = false; $('resultado').setAttribute('aria-busy', 'true');
    mostrarEstado(texto);
  }
  function terminarCarga() {
    for (const id of ['esqueleto', 'vacio', 'aviso']) $(id).hidden = true;
    $('resultado').removeAttribute('aria-busy');
  }
  // Aviso junto al resultado: sc-aviso con título, texto y, si hay, una acción
  function mostrarAviso(tipo, titulo, texto, accion) {
    const caja = $('aviso');
    caja.className = `aviso-datos sc-aviso sc-aviso--${tipo}`;
    if (tipo === 'error') caja.setAttribute('role', 'alert'); else caja.removeAttribute('role');
    const partes = [crear('p', 'sc-aviso__titulo', titulo), crear('p', 'sc-aviso__texto', texto)];
    if (accion) {
      const fila = crear('div', 'sc-aviso__acciones'), b = crear('button', 'sc-boton sc-boton--secundario sc-boton--compacto');
      b.type = 'button';
      b.innerHTML = '<svg class="sc-icono sc-icono--chico" aria-hidden="true"><use href="../compartido/iconos.svg#reintentar"/></svg>';
      b.append(accion.texto); b.addEventListener('click', accion.alHacer); fila.append(b); partes.push(fila);
    }
    caja.replaceChildren(...partes); caja.hidden = false;
  }
  function mostrarErrorDescarga(lugar, err) {
    terminarCarga(); ocultarResultado(); anunciar(''); mostrarEstado('');
    mostrarAviso('error', 'No se pudo descargar la serie',
      `${navigator.onLine === false ? 'Parece que no hay conexión a internet. ' : `NASA POWER no respondió${err.name === 'TypeError' ? '' : ` (${err.message})`}. `}Revisa la conexión y vuelve a intentarlo; el lugar y la variable se conservan.`,
      {texto:'Reintentar descarga', alHacer:() => fijarLugar(lugar)});
    // Solo si el foco se quedó sin dueño: quien está escribiendo o eligiendo otra cosa no lo pierde
    if (document.activeElement === document.body) $('aviso').querySelector('button').focus({preventScroll:true});
  }
  function mostrarEstado(texto, clase) {
    const e = $('estado');
    if (clase === 'error') { e.className = 'estado-datos sc-aviso sc-aviso--error'; e.replaceChildren(crear('p', 'sc-aviso__texto', texto)); return; }
    e.className = 'estado-datos'; e.textContent = texto;
  }

  /* ── Compartir ── */
  // Cada consulta nueva es una entrada del historial: Atrás vuelve a la anterior. Al abrir la página, o al leer una
  // dirección que ya cambió, la entrada existe: solo se pone al día, para no dejar otra detrás
  let reemplazar = true;
  function guardarEnURL() {
    if (!estado.lugar) return;
    const h = `lat=${estado.lugar.lat.toFixed(2)}&lon=${estado.lugar.lon.toFixed(2)}&var=${estado.variable}&mes=${estado.mes}`;
    if (location.hash !== `#${h}`) try { history[reemplazar ? 'replaceState' : 'pushState'](null, '', `#${h}`); } catch { /* vista previa sin historial */ }
    reemplazar = false;
  }
  // Lo que la dirección no trae se queda como está
  function leerURL() {
    const q = new URLSearchParams(location.hash.slice(1)), variable = q.get('var'), m = Number(q.get('mes'));
    if (Object.hasOwn(Power.VARIABLES, variable)) estado.variable = variable;
    if (q.get('mes')?.trim() && Number.isInteger(m) && m >= 0 && m <= 12) estado.mes = m;
    if (!q.get('lat')?.trim() || !q.get('lon')?.trim()) return null;
    const lat = Number(q.get('lat')), lon = Number(q.get('lon'));
    return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? {lat, lon} : null;
  }
  $('csv').addEventListener('click', () => {
    if (!estado.serie) return;
    const v = estado.variable, r = estado.res, l = estado.lugar;
    const filas = ['# SunCity Via A. Fuente: NASA POWER API mensual (MERRA-2)', `# lugar,${nombreLugar(l).replace(/,/g, '')}`,
      `# latitud,${l.lat.toFixed(2)},longitud,${l.lon.toFixed(2)}`, `# variable,${v},unidad,${Power.VARIABLES[v].unidad}`,
      `# temporada,${estado.mes ? Power.MESES[estado.mes - 1] : 'anual (llave 13 de POWER)'}`,
      `# n_anios,${r.n_anios},pendiente_por_decada,${r.pendiente_c_decada},ic95_inf,${r.ic95_inf},ic95_sup,${r.ic95_sup},p_mann_kendall,${r.p}`,
      'anio,valor', ...estado.serie.anios.map((a, i) => `${a},${estado.serie.valores[i] ?? ''}`)];
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([`${filas.join('\n')}\n`], {type:'text/csv;charset=utf-8'}));
    a.download = `suncity_${v}_${estado.mes || 'anual'}_${l.lat.toFixed(2)}_${l.lon.toFixed(2)}.csv`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  $('imprimir').addEventListener('click', () => window.print());
  $('enlace').addEventListener('click', async () => {
    const avisar = (texto, tipo) => { if (window.SC) SC.toast(texto, {tipo}); else mostrarEstado(texto); };
    try { await navigator.clipboard.writeText(location.href); avisar('Enlace copiado. Quien lo abra verá este mismo lugar, variable y temporada.'); }
    catch { avisar('No se pudo copiar. Copia la dirección de la barra del navegador.', 'error'); }
  });

  /* ── Controles de la escena ── */
  $('acercar').addEventListener('click', () => escenario.acercar(.8));
  $('alejar').addEventListener('click', () => escenario.acercar(-.8));
  $('ver-norte').addEventListener('click', () => escenario.norte());
  $('ver-planeta').addEventListener('click', () => escenario.planeta());

  /* ── Arranque ── */
  const desdeURL = leerURL();
  consola.poner(estado.variable, estado.mes);
  fijarLugar(desdeURL || {lat:HERMOSILLO.lat, lon:HERMOSILLO.lon, nombre:completo(HERMOSILLO), ciudad:HERMOSILLO});
  pintarNorte(1900);
  // Al abrir se ve el norte completo, con la cámara bajando hacia él; un enlace a un punto de fuera va directo a su lugar
  if (desdeURL && !estado.lugar.ciudad) { escenario.elegir(estado.lugar, true); encender(); } else escenario.entrada();

  // Un enlace pegado en la misma pestaña, o Atrás, cambia solo el #: se vuelve a leer
  window.addEventListener('hashchange', () => {
    reemplazar = true;
    const antes = `${estado.variable}${estado.mes}`, l = leerURL();
    consola.poner(estado.variable, estado.mes);
    if (antes !== `${estado.variable}${estado.mes}`) pintarNorte();
    if (l && (l.lat !== estado.lugar.lat || l.lon !== estado.lugar.lon)) fijarLugar(l, {ir:true}); else calcular();
  });
}
iniciar();
