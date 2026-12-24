/*
 * SunCity · Vía B · Hermosillo por sectores
 * Une los módulos: datos, escenario (3D), consola de tiempo, lista de sectores, expediente, nombres y dirección.
 */
import {cargarDatos, cargarFondo} from './datos.js';
import {ESQUEMA} from './datos/esquema.js';
import {RUTA_DATOS, datosDePrueba, poligonosEsquematicos} from './config.js';
import {estadoSector, ESTADOS, insignia, sinTendencia} from './semaforo.js';
import {nombreSector, nombreDeOrigen, guardarNombre, nombresPersonalizados, centroide} from './nombres.js';
import {cifra, cifraSigno} from './tabla-datos.js';
import {diferir} from '../compartido/vista.js';
import {crearEscenario} from './escenario.js';
import {crearConsola} from './consola.js';
import {crearExpediente} from './expediente.js';
import {dominio, eje, marcas} from '../compartido/regla.js';
import {$, crear, ancha, quieto, contraDesierto, fmtC, fmtKm2, fmtP, fmtPersonas, notaDeUbicacion, periodoConAnio, ponerIcono} from './formato.js';

const GESTO = matchMedia('(hover: hover)').matches ? 'Pasa el cursor por' : 'Toca';
const LECTURA = {semana:`${GESTO} la ciudad para leer cada celda.`, tendencia:`${GESTO} un sector para leer su cambio por década.`,
  fotografia:'Elige "Explorar en 3D" para girar la ciudad y leer cada sector en ella.'};

// ── La página. Se monta una sola vez, con los datos ya validados ──
function montar(datos) {
  const {geojson, sectores, primarios, nombres} = datos;
  const configNombres = nombres && Array.isArray(nombres.centro) && Number.isFinite(nombres.radio_centro_km) && typeof nombres.ciudad === 'string'
    ? nombres : {ciudad:'Hermosillo', centro:[29.0729, -110.9559], radio_centro_km:2, sectores:{}};
  const nombreDe = f => nombreSector(f, geojson.features, configNombres);
  const porId = id => sectores.find(s => s.properties.id === id);
  const estadoDe = id => estadoSector(primarios.get(id));
  const inicial = new URLSearchParams(location.search);

  if (datos.faltantes.length) {
    $('parcial-texto').textContent = `La página abre con lo que hay. Falta: ${datos.faltantes.join('; ')}. Las secciones afectadas lo indican.`;
    $('aviso-parcial').hidden = false;
  }

  /* ── Escenario, consola y expediente ── */
  const CAPAS = [['sectores-ver', 'ciudad'], ['etiquetas-ver', 'nombres'], ['referencias-ver', 'referencias'], ['lst-ver', 'alrededores'], ['vias-ver', 'vias'],
    ['sectores-opacidad', 'opacidadCiudad'], ['lst-opacidad', 'opacidadAlrededores']];
  const valorDe = c => c.type === 'checkbox' ? c.checked : Number(c.value) / 100;
  const movida = c => c.type === 'checkbox' ? c.checked !== c.defaultChecked : c.value !== c.defaultValue;
  const escenario = diferir({
    boton:$('encender'), datos:cargarFondo, ordenes:['elegir', 'senalar', 'mostrarTendencia', 'entrada', 'refrescarNombres', 'acercar', 'inicio', 'plano'],
    crear(fondo) {
      const escena = crearEscenario({datos:{...datos, ...fondo}, estadoDe, nombreDe,
        alElegir:id => abrir(id, {disparador:filaDe(id)}), alSenalar:id => marcarFila(id), alLeer:leerPunto});
      if (!escena.disponible) $('abrir-capas').parentElement.hidden = true;
      // Lo que se haya cambiado en las capas mientras la escena no existía
      for (const [control, capa] of CAPAS) if (movida($(control))) escena.capas[capa](valorDe($(control)));
      if (consola.lente() === 'tendencia') $('lst-lectura').textContent = LECTURA.tendencia;
      return escena;
    }});
  const consola = crearConsola({series:datos.series,
    inicial:{anio:Number(inicial.get('anio')), periodo:inicial.get('periodo'), lente:inicial.get('vista')},
    alPeriodo:(p, op) => { escribirDireccion('replace'); expediente.semana(); return levantar(op); },
    alLente:() => {
      escribirDireccion('replace');
      // En pantallas angostas el título cede su lugar (estilos.css) y la consola queda justo debajo de la ciudad
      if (!ancha() && consola.lente() === 'semana') window.scrollTo({top:0, behavior:quieto ? 'auto' : 'smooth'});
      return levantar();
    }});
  const expediente = crearExpediente({datos, estadoDe, nombreDe, periodo:consola.periodo,
    alAbrir(id, {yaAbierto, desdeHistorial}) {
      $('sector').value = id; nota.quitar();   // la nota de la ubicación taparía el título del expediente
      if (!desdeHistorial) escribirDireccion(yaAbierto ? 'replace' : 'push', id);
      marcarElegido(id);
    },
    alCerrar(id) {
      $('sector').value = ''; marcarElegido(null);
      // Atrás ya movió la dirección; si el expediente se abrió aquí, se regresa a la entrada anterior (y popstate la pone al día)
      if (cerrandoDesdeHistorial) cerrandoDesdeHistorial = false;
      else if (history.state?.suncity === 'expediente') history.back();
      else if (id) escribirDireccion('replace', null);
    },
    alCambiarVariante:() => escribirDireccion('replace')});
  const abrir = (id, op) => expediente.abrir(id, op);

  // Lleva la escena a lo que dice la consola. Devuelve false si la semana no se pudo leer
  let turno = 0;
  async function levantar(op) {
    const mio = ++turno, lente = consola.lente(), p = consola.periodo(), panel = $('t-consola').parentElement;
    consola.marca(null);
    // La fotografía con que abre el celular es el cambio por década de los datos reales: con otra cosa, solo se ve el suelo
    document.querySelector('.escenario').toggleAttribute('data-otra', lente === 'semana' || datosDePrueba);
    if (lente === 'tendencia') {
      panel.removeAttribute('aria-busy'); consola.escala(null); $('lst-lectura').textContent = ancha() || escenario.viva() ? LECTURA.tendencia : LECTURA.fotografia;
      await escenario.mostrarTendencia(op);
      return true;
    }
    panel.setAttribute('aria-busy', 'true');
    try {
      $('lst-lectura').textContent = `Leyendo la semana del ${periodoConAnio(p)}…`;
      const escena = await escenario.encender();
      if (mio !== turno) return true;
      await escena.mostrarSemana(p.inicio, {...op, alTener(s) {
        panel.removeAttribute('aria-busy');
        consola.escala(s.desierto);
        const conDato = [...s.medias.values()].some(m => m.media !== null);
        $('lst-lectura').textContent = !conDato ? `El compuesto del ${periodoConAnio(p)} no tiene datos en esta zona (nubes). Prueba otra semana.`
          : s.desierto === null ? `En la semana del ${periodoConAnio(p)} el desierto casi no tiene dato (nubes) y no hay contra qué comparar. Prueba otra semana.` : LECTURA.semana;
      }});
      return true;
    } catch (error) {
      if (mio !== turno) return true;   // la persona ya está viendo otra cosa: este fallo no le toca
      panel.removeAttribute('aria-busy'); consola.escala(null);
      escenario.viva()?.sinSemana(p.inicio);
      // Se queda en la semana, con el año y la fecha a la mano: de aquí se puede elegir otra, reintentar o volver al cambio por década
      const boton = crear('button', 'sc-boton sc-boton--secundario sc-boton--compacto', 'Reintentar'); boton.type = 'button';
      boton.addEventListener('click', () => { document.querySelector('input[name="lente"]:checked').focus(); expediente.semana(); levantar(); });
      $('lst-lectura').replaceChildren(!escenario.viva() ? 'Una semana se ve en la escena 3D, y no se pudo cargar. Revisa la conexión y vuelve a intentarlo. ' : error.estado === 404
        ? `NASA GIBS no entregó la semana del ${periodoConAnio(p)}; puede que no la haya publicado. Elige otra semana o vuelve a intentarlo. `
        : `No se pudo leer la temperatura de NASA GIBS en la semana del ${periodoConAnio(p)}. Revisa la conexión y vuelve a intentarlo; "Cambio por década" no la necesita. `, boton);
      return false;
    }
  }

  // Lectura del punto bajo el cursor o el dedo
  let celda = null;
  function leerPunto(l) {
    const clave = l && `${l.celda},${l.grupo?.id},${l.lente},${l.fecha}`;
    if (clave === celda) return;
    celda = clave;
    if (!l || l.fallo) { consola.marca(null); return; }   // sin semana, la lectura es el aviso y su botón
    const sector = l.grupo && !l.grupo.referencia ? porId(l.grupo.id) : null, texto = $('lst-lectura');
    if (l.lente === 'tendencia') {
      const e = sector && estadoDe(l.grupo.id), r = sector && primarios.get(l.grupo.id);
      consola.marca(sector && !sinTendencia(e) ? r.pendiente_c_decada : l.grupo ? 0 : null);
      texto.textContent = !l.grupo ? LECTURA.tendencia : !sector ? 'El desierto de referencia: el cero de la escena.'
        : sinTendencia(e) ? `${nombreDe(sector).nombre}: ${ESTADOS[e].texto.toLowerCase()}.`
          : `${nombreDe(sector).nombre}: ${cifraSigno(r.pendiente_c_decada)} °C por década. ${ESTADOS[e].largo}.`;
      return;
    }
    consola.marca(l.dif);
    if (!l.dentro) { texto.textContent = LECTURA.semana; return; }
    const donde = sector ? nombreDe(sector).nombre : l.grupo ? 'Desierto de referencia' : 'Fuera de los sectores';
    texto.textContent = l.valor === null ? `${donde}: sin dato en esta celda (nubes o hueco del compuesto).`
      : l.dif === null ? `${donde}: ${fmtC(l.valor)} en esta celda.` : `${donde}: ${fmtC(l.valor)} en esta celda, ${contraDesierto(l.dif)}.`;
  }

  /* ── Lista de sectores: los ocho resultados sobre la misma regla ── */
  const filaDe = id => $('regla').querySelector(`a[data-id="${CSS.escape(id)}"]`);
  function llenarLista() {
    const filas = sectores.map(f => {
      const id = f.properties.id, r = primarios.get(id);
      return {id, f, estado:estadoDe(id), valor:r?.pendiente_c_decada, inf:r?.ic95_inf, sup:r?.ic95_sup};
    }).sort((a, b) => (Number.isFinite(b.valor) ? b.valor : -Infinity) - (Number.isFinite(a.valor) ? a.valor : -Infinity));
    const limites = dominio(filas);
    $('regla').replaceChildren(...filas.map(d => {
      const li = crear('li'), a = crear('a', `regla-fila regla-fila--${d.estado}`), sin = sinTendencia(d.estado);
      a.href = `?sector=${encodeURIComponent(d.id)}`; a.dataset.id = d.id;
      a.append(crear('span', 'regla-nombre', nombreDe(d.f).nombre), eje(d, limites), crear('span', 'regla-valor', sin ? ESTADOS[d.estado].texto : cifraSigno(d.valor)));
      if (!sin) a.append(crear('span', 'sc-solo-lector', ` °C por década, intervalo del 95 % de ${cifra(d.inf)} a ${cifra(d.sup)}. ${ESTADOS[d.estado].largo}`));
      li.append(a);
      return li;
    }));
    marcas($('regla-escala'), limites);
    $('panel-sectores').removeAttribute('aria-busy');
    const suben = filas.filter(d => d.estado === 'sube').length, bajan = filas.filter(d => d.estado === 'baja').length;
    escribirHallazgo(filas.length, suben, bajan);
  }
  // Lo que se puede afirmar, y con qué reserva. El nivel, solo si todos los sectores lo cumplen en los dos productos;
  // el cambio, diciendo si alguna variante del cálculo no lo confirma
  function escribirHallazgo(total, suben, bajan) {
    const nivelPositivo = datos.niveles.length > 0 && datos.niveles.every(n => !Number.isFinite(n.nivel_c) || n.nivel_c > 0);
    const dif = nivelPositivo ? 'esa diferencia' : 'la diferencia nocturna con el desierto';
    const conCambio = new Set(sectores.map(f => f.properties.id).filter(id => ['sube', 'baja'].includes(estadoDe(id))));
    const firme = datos.resultados.every(r => !conCambio.has(r.sector) || sinTendencia(estadoSector(r)) || estadoSector(r) === estadoDe(r.sector));
    const cambio = suben ? `En ${suben} de ${total} sectores ${dif} crece cada década${bajan ? ` y en ${bajan} se reduce` : ''}`
      : bajan ? `En ${bajan} de ${total} sectores ${dif} se reduce cada década` : `En ningún sector se puede afirmar que ${dif} esté cambiando`;
    $('panel-reserva').hidden = !conCambio.size || firme;
    $('hallazgo').textContent = `${nivelPositivo ? 'De noche, la superficie de Hermosillo está más caliente que su desierto. ' : ''}${cambio}${conCambio.size && !firme ? ', aunque no todas las variantes del cálculo lo confirman' : ''}.`;
  }
  llenarLista();

  /* ── Tabla de sectores (B3): lo mismo que la escena, en texto ── */
  function llenarTabla() {
    $('cuerpo-tabla').replaceChildren(...sectores.map(f => {
      const id = f.properties.id, r = primarios.get(id), e = estadoDe(id), calc = !sinTendencia(e);
      const tr = crear('tr'); tr.dataset.id = id;
      const th = crear('th'); th.scope = 'row'; th.dataset.orden = nombreDe(f).nombre;
      const a = crear('a', 'enlace-sector', nombreDe(f).nombre); a.href = `?sector=${encodeURIComponent(id)}`; a.dataset.id = id;
      th.append(a);
      const dato = (etiqueta, texto, orden, num = true) => {
        const td = crear('td', num ? 'sc-num' : null, texto); td.dataset.etiqueta = etiqueta;
        if (orden !== undefined) td.dataset.orden = Number.isFinite(orden) ? orden : '';
        return td;
      };
      const estado = dato('Estado', null, undefined, false);
      estado.dataset.orden = ['sube', 'neutro', 'baja', 'insuficiente', 'sin-datos'].indexOf(e);
      estado.append(insignia(e));
      tr.append(th,
        dato('Cambio por década', calc ? `${cifraSigno(r.pendiente_c_decada)} °C` : ESTADOS[e].texto, calc ? r.pendiente_c_decada : NaN),
        dato('Intervalo del 95 %', calc ? `${cifra(r.ic95_inf)} a ${cifra(r.ic95_sup)}` : '—', calc ? r.ic95_inf : NaN),
        dato('p ajustado', calc ? fmtP(r.p_fdr) : '—', calc ? r.p_fdr : NaN),
        dato('Superficie', Number.isFinite(f.properties.area_km2) ? fmtKm2(f.properties.area_km2) : 'Sin datos', f.properties.area_km2 ?? NaN),
        dato(datosDePrueba ? 'Población inventada' : 'Población', Number.isFinite(f.properties.poblacion) ? fmtPersonas(f.properties.poblacion) : 'Sin datos', f.properties.poblacion ?? NaN),
        estado);
      return tr;
    }));
    $('marco-tabla').removeAttribute('aria-busy');
    if (window.SC) SC.ordenarTabla($('tabla-sectores'));
  }
  llenarTabla();

  // Lista y tabla abren y señalan igual
  for (const caja of [$('regla'), $('cuerpo-tabla')]) {
    const idEn = e => e.target.closest('[data-id]')?.dataset.id || null;
    caja.addEventListener('click', e => {
      const a = e.target.closest('a[data-id]');
      if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault(); abrir(a.dataset.id, {disparador:a});
    });
    caja.addEventListener('focusin', e => senalar(idEn(e))); caja.addEventListener('focusout', () => senalar(null));
    caja.addEventListener('mouseover', e => senalar(idEn(e))); caja.addEventListener('mouseleave', () => senalar(null));
  }
  const marcarFila = id => { for (const a of $('regla').querySelectorAll('a')) a.classList.toggle('regla-fila--encima', a.dataset.id === id); };
  const senalar = id => { escenario.senalar(id); marcarFila(id); };
  function marcarElegido(id) {
    for (const x of [...$('cuerpo-tabla').rows, ...$('regla').querySelectorAll('a')]) x.dataset.id === id ? x.setAttribute('aria-current', 'true') : x.removeAttribute('aria-current');
    consola.marcarSector(id);
    escenario.elegir(id);
  }

  /* ── Selector y nombres (B7): diálogo, validación en línea y Deshacer ── */
  sectores.forEach(f => $('sector').append(new Option(nombreDe(f).nombre, f.properties.id)));
  for (const b of ['sector', 'exportar-nombres', 'ubicar']) $(b).disabled = false;
  $('sector').addEventListener('change', e => e.target.value ? abrir(e.target.value, {disparador:e.target}) : expediente.cerrar());
  $('exportar-nombres').addEventListener('click', () => {
    const actuales = nombresPersonalizados();
    const personalizados = Object.fromEntries(sectores.filter(f => typeof actuales[f.properties.id] === 'string' && actuales[f.properties.id].trim()).map(f => [f.properties.id, actuales[f.properties.id].trim()]));
    const contenido = JSON.stringify({...configNombres, sectores:personalizados}, null, 2) + '\n';
    const url = URL.createObjectURL(new Blob([contenido], {type:'application/json'}));
    const enlace = document.createElement('a'); enlace.href = url; enlace.download = 'nombres.json'; enlace.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  function refrescarNombres() {
    sectores.forEach(f => {
      const id = f.properties.id, nombre = nombreDe(f).nombre;
      $('sector').querySelector(`option[value="${CSS.escape(id)}"]`).textContent = nombre;
      filaDe(id).querySelector('.regla-nombre').textContent = nombre;
      const tr = [...$('cuerpo-tabla').rows].find(t => t.dataset.id === id);
      if (tr) { tr.cells[0].dataset.orden = nombre; tr.querySelector('a').textContent = nombre; }
    });
    escenario.refrescarNombres(); expediente.escribirNombre();
  }
  const dialogoNombre = $('dialogo-nombre'), entrada = $('entrada-nombre');
  const avisar = (texto, op) => { if (window.SC) SC.toast(texto, op); else $('estado').textContent = texto; };
  // Otro sector que ya se llama así. Un nombre vacío es volver al de origen, que alguien pudo haber usado mientras tanto
  const repetido = (id, nombre) => {
    const busca = (nombre || nombreDeOrigen(porId(id), geojson.features, configNombres).nombre).toLocaleLowerCase('es');
    return sectores.find(f => f.properties.id !== id && nombreDe(f).nombre.toLocaleLowerCase('es') === busca);
  };
  function cambiarNombre(id, nuevo, mensaje) {
    const previo = nombresPersonalizados()[id] || '';
    if (!guardarNombre(id, nuevo)) return false;
    refrescarNombres();
    avisar(mensaje, {tipo:'deshacer', accion:{texto:'Deshacer', alHacer:() => {
      const otro = repetido(id, previo);
      if (otro) avisar(`No se pudo deshacer: ya hay otro sector llamado "${nombreDe(otro).nombre}".`, {tipo:'error'});
      else if (guardarNombre(id, previo)) { refrescarNombres(); avisar('Volvió el nombre anterior.'); }
      else avisar('No se pudo deshacer: este navegador no deja guardar datos.', {tipo:'error'});
    }}});
    return true;
  }
  const errorNombre = m => window.SC ? SC.errorCampo(entrada, m) : entrada.setCustomValidity(m || '');
  $('editar-nombre').addEventListener('click', () => {
    if (!expediente.abierto()) return;
    entrada.value = $('titulo-sector').textContent;
    errorNombre(null);
    if (window.SC) SC.abrir(dialogoNombre, $('editar-nombre')); else dialogoNombre.showModal();
    entrada.select();
  });
  entrada.addEventListener('input', () => errorNombre(null));
  $('form-nombre').addEventListener('submit', e => {
    e.preventDefault();
    const id = expediente.abierto(), nuevo = entrada.value.trim().replace(/\s+/g, ' ');
    if (!nuevo) { errorNombre('Escribe un nombre. Para volver al nombre automático usa "Restaurar el automático".'); entrada.focus(); return; }
    if (nuevo.length > 80) { errorNombre('Usa 80 caracteres o menos.'); entrada.focus(); return; }
    const otro = repetido(id, nuevo);
    if (otro) { errorNombre(`Ya hay un sector llamado "${nombreDe(otro).nombre}". Elige otro nombre.`); entrada.focus(); return; }
    if (nuevo === $('titulo-sector').textContent) { dialogoNombre.close(); return; }
    if (!cambiarNombre(id, nuevo, `Nombre guardado: ${nuevo}.`)) { errorNombre('No se pudo guardar: este navegador no deja guardar datos. Prueba fuera del modo privado.'); return; }
    dialogoNombre.close();
  });
  $('restaurar-nombre').addEventListener('click', () => {
    const id = expediente.abierto(), otro = id && repetido(id, '');
    if (!id) return;
    if (otro) { errorNombre(`Ya hay otro sector llamado "${nombreDe(otro).nombre}". Cambia primero el nombre de ese.`); entrada.focus(); return; }
    if (!cambiarNombre(id, '', 'Se restauró el nombre automático.')) { errorNombre('No se pudo restaurar: este navegador no deja guardar datos.'); return; }
    dialogoNombre.close();
  });

  /* ── Ubicación (B6): abre el sector que contiene el punto o dice que queda fuera ── */
  // Dentro de un polígono: rayo hacia el este, contando cruces (Polygon o MultiPolygon, con huecos)
  function enAnillo(anillo, lon, lat) {
    let dentro = false;
    for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
      const [xi, yi] = anillo[i], [xj, yj] = anillo[j];
      if ((yi > lat) !== (yj > lat) && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) dentro = !dentro;
    }
    return dentro;
  }
  function contiene(f, lon, lat) {
    const g = f.geometry, poligonos = g.type === 'MultiPolygon' ? g.coordinates : [g.coordinates];
    return poligonos.some(([exterior, ...huecos]) => enAnillo(exterior, lon, lat) && !huecos.some(h => enAnillo(h, lon, lat)));
  }
  const km = (lat1, lon1, lat2, lon2) => Math.hypot((lat2 - lat1) * 111.195, (lon2 - lon1) * 111.195 * Math.cos((lat1 + lat2) * Math.PI / 360));
  const nota = notaDeUbicacion($('ubicar-nota'));
  $('ubicar').addEventListener('click', () => {
    const boton = $('ubicar'), problema = {error:true, dura:12000};
    const ocupado = si => { if (window.SC) SC.cargando(boton, si); else boton.disabled = si; };
    if (!navigator.geolocation) { nota.decir('Este navegador no puede dar tu ubicación. Elige tu sector en la escena, en la lista o en el selector.', problema); return; }
    ocupado(true);
    nota.decir('Esperando tu permiso y la posición…');
    navigator.geolocation.getCurrentPosition(p => {
      ocupado(false);
      // Redondeo a 0.01° (alrededor de 1 km, el tamaño del píxel de MODIS): basta para elegir un sector de 15 km² o más
      const lat = Math.round(p.coords.latitude * 100) / 100, lon = Math.round(p.coords.longitude * 100) / 100;
      const coords = `${cifra(lat)}, ${cifra(lon)}`;
      const dentro = sectores.find(f => contiene(f, lon, lat));
      if (dentro) {
        abrir(dentro.properties.id, {disparador:boton});
        nota.decir(`Tu punto aproximado (${coords}) cae en ${nombreDe(dentro).nombre}. Se abrió su expediente.`, {dura:6000});
        return;
      }
      const cercano = sectores.map(f => { const [la, lo] = centroide(f); return {f, d:km(lat, lon, la, lo)}; }).sort((a, b) => a.d - b.d)[0];
      nota.decir(`Tu punto aproximado (${coords}) queda fuera de los ${sectores.length} sectores analizados. El más cercano es ${nombreDe(cercano.f).nombre}, a unos ${Math.round(cercano.d)} km.`, problema);
    }, err => {
      ocupado(false);
      nota.decir(err?.code === 1 ? 'No diste permiso para usar tu ubicación. Elige tu sector en la escena, en la lista o en el selector.'
        : err?.code === 3 ? 'La ubicación tardó demasiado. Inténtalo de nuevo o elige tu sector en la lista.'
        : 'No se pudo determinar tu ubicación. Elige tu sector en la escena, en la lista o en el selector.', problema);
    }, {enableHighAccuracy:false, timeout:12000, maximumAge:600000});
  });

  /* ── Controles de la escena ── */
  $('acercar').addEventListener('click', () => escenario.acercar(.6));
  $('alejar').addEventListener('click', () => escenario.acercar(-.6));
  $('recentrar').addEventListener('click', () => escenario.inicio());
  $('inclinar').addEventListener('click', e => {
    const b = e.currentTarget, plano = b.getAttribute('aria-pressed') !== 'true';
    b.setAttribute('aria-pressed', String(plano));
    b.title = plano ? 'Volver al relieve' : 'Ver desde arriba';
    ponerIcono(b, plano ? 'relieve' : 'plano');
    escenario.plano(plano);
  });
  for (const [control, capa] of CAPAS) $(control).addEventListener('input', e => {
    if (e.target.type === 'range') $(`${control}-valor`).textContent = `${e.target.value} %`;
    escenario.viva()?.capas[capa](valorDe(e.target));
  });

  /* ── Dirección (B8): sector, variante, semana y vista. Abrir un expediente agrega una entrada; Atrás lo cierra ── */
  expediente.ponerVariante(inicial.get('variante'));
  function escribirDireccion(modo, conSector = expediente.abierto()) {
    const q = new URLSearchParams(location.search), p = consola.periodo();
    // La semana solo va en la dirección si se está viendo o si se cambió; la vista, si no se deduce de ella
    const tendencia = consola.lente() === 'tendencia', conSemana = !tendencia || !consola.esDeInicio();
    for (const [clave, valor] of [['sector', conSector], ['variante', expediente.variante() !== ESQUEMA.variantes[0] ? expediente.variante() : null],
      ['anio', conSemana ? p.inicio.slice(0, 4) : null], ['periodo', conSemana ? p.inicio : null], ['vista', tendencia && conSemana ? 'tendencia' : null]]) valor ? q.set(clave, valor) : q.delete(clave);
    const consulta = q.toString(), url = `${location.pathname}${consulta ? `?${consulta}` : ''}`;
    if (url === location.pathname + location.search && modo === 'replace') return;
    history[`${modo}State`](modo === 'push' ? {suncity:'expediente'} : history.state, '', url);
  }
  let cerrandoDesdeHistorial = false;
  window.addEventListener('popstate', () => {
    const q = new URLSearchParams(location.search), id = q.get('sector');
    expediente.ponerVariante(q.get('variante'));
    if (porId(id)) abrir(id, {desdeHistorial:true});
    else if (expediente.estaAbierta()) { cerrandoDesdeHistorial = true; expediente.cerrar(); }
    // Atrás y Adelante abren y cierran; no mueven la escena en el tiempo. Es la dirección la que se pone al día con ella
    escribirDireccion('replace', porId(id) ? id : null);
  });

  $('estado').textContent = `${sectores.length} sectores${datosDePrueba ? ' de prueba' : poligonosEsquematicos ? ' esquemáticos con datos reales de MODIS' : ' analíticos con datos reales de MODIS'}. Toca uno en la escena o elígelo en la lista.`;
  const idEnlace = inicial.get('sector');
  if (porId(idEnlace)) abrir(idEnlace, {desdeHistorial:true});
  // Ancla a una sección (por ejemplo ?sector=S01#exp-serie)
  if (expediente.abierto() && /^#exp-/.test(location.hash)) requestAnimationFrame(() => expediente.irA($(location.hash.slice(1)), false));

  // La entrada: la cámara baja hacia la ciudad mientras la primera pasada levanta los bloques
  escenario.entrada();
  if (consola.lente() === 'semana') escribirDireccion('replace');
  levantar({dura:1900});
}

// ── Pie: la procedencia del conjunto que eligió config.js (C12) ──
document.querySelector('sc-pie').setAttribute('metadatos', new URL(`${RUTA_DATOS}metadatos.json`, import.meta.url).href);
if (datosDePrueba) {
  const pie = document.querySelector('sc-pie');
  pie.setAttribute('datos', 'Datos inventados de prueba');
  pie.querySelector('p').textContent = 'Datos inventados de prueba. Las series de los sectores son sintéticas.';
}

// ── Aviso de datos (B11): el de prueba sale solo con datos/prueba/; con datos reales sobre polígonos
// esquemáticos queda la advertencia del HTML; con datos y polígonos definitivos no hay aviso ──
if (datosDePrueba) {
  const aviso = $('aviso-prueba');
  aviso.hidden = false;
  aviso.className = 'sc-aviso sc-aviso--prueba';
  aviso.querySelector('.sc-aviso__titulo').textContent = 'Sectores y tendencias de prueba';
  aviso.querySelector('.sc-aviso__texto').textContent = 'La temperatura de la escena es real (NASA MODIS). Los polígonos de los sectores, su población y sus resultados son datos sintéticos de prueba.';
  $('serie-descripcion').textContent = 'Diferencia de temperatura superficial nocturna entre sector y desierto. MOD11 Terra, serie sintética.';
  $('expediente-etiqueta').textContent = 'Expediente de prueba';
} else if (poligonosEsquematicos) {
  $('aviso-prueba').hidden = false;
}

// ── Arranque con estados de carga y error (B5) ──
async function iniciar() {
  const escena = document.querySelector('.escenario');
  $('aviso-error').hidden = true;
  escena.classList.remove('sin-datos');
  $('estado').textContent = 'Cargando los datos de los sectores…';
  let datos;
  try { datos = await cargarDatos(); }
  catch (error) {
    $('error-texto').textContent = `${error.message}. Revisa la conexión y vuelve a intentarlo; si se repite, los archivos de ${RUTA_DATOS} están incompletos o dañados y hay que generarlos de nuevo con via-b/procesamiento.`;
    $('aviso-error').hidden = false;
    escena.classList.add('sin-datos');
    $('estado').textContent = 'No se pudieron abrir los datos de los sectores.';
    return;
  }
  montar(datos);
}
$('reintentar').addEventListener('click', async () => {
  const b = $('reintentar');
  if (window.SC) SC.cargando(b, true);
  await iniciar();
  if (window.SC) SC.cargando(b, false);
  if ($('aviso-error').hidden) $('contenido').focus(); else b.focus();
});
iniciar();
