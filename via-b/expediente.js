/*
 * SunCity · Vía B · Expediente de un sector
 * Panel de vidrio junto a la escena en pantallas anchas (sin velo, la escena sigue activa) y hoja modal en las
 * angostas, donde el foco queda dentro y Escape la cierra.
 */
import {dibujarSerieAnual} from '../compartido/serie-anual.js';
import * as LST from '../compartido/lst-noche.js';
import {ESQUEMA} from './datos/esquema.js';
import {datosDePrueba, poligonosEsquematicos, pasosAqua, sectorPrioritario} from './config.js';
import {insignia, sinTendencia} from './semaforo.js';
import {dibujarVariantes, etiquetas} from './variantes.js';
import {dibujarCicloDiario} from './ciclo-diario.js';
import {dibujarZoom} from './zoom-ecostress.js';
import {suficiente} from './escenario.js';
import {cifra, cifraSigno, vacio} from './tabla-datos.js';
import {dominio, eje, marcas} from '../compartido/regla.js';
import {$, crear, quieto, ancha, esqueleto, fmtC, fmtDif, fmtKm2, fmtP, fmtPct, fmtPersonas, periodoConAnio} from './formato.js';

export function crearExpediente({datos, estadoDe, nombreDe, periodo, alAbrir, alCerrar, alCambiarVariante}) {
  const {geojson, sectores, series, resultados, primarios, ciclo, niveles, zoom} = datos;
  const porId = id => sectores.find(s => s.properties.id === id);
  const referencias = geojson.features.filter(f => f.properties.tipo === 'referencia');
  const hoja = $('expediente'), cuerpo = hoja.querySelector('.sc-hoja__cuerpo');
  let abierto = null, disparadorHoja = null;

  /* ── Variante destacada (B8) ── */
  const ETIQUETAS = etiquetas(datos.ultimoAnio);
  ESQUEMA.variantes.forEach(v => $('variante').append(new Option(ETIQUETAS[v] || v, v)));
  const ponerVariante = v => { $('variante').value = ESQUEMA.variantes.includes(v) ? v : ESQUEMA.variantes[0]; };
  function pintarVariantes() {
    if (!abierto) return;
    const v = $('variante').value, filas = resultados.filter(fila => fila.sector === abierto);
    dibujarVariantes($('curva-variantes'), filas, ESQUEMA.variantes, {ultimo:datos.ultimoAnio, elegida:v});
    const d = filas.find(f => f.variante === v), nombre = ETIQUETAS[v] || v;
    $('variante-lectura').textContent = !d || !Number.isFinite(d.pendiente_c_decada)
      ? `${nombre}: sin cálculo para este sector.`
      : `${nombre}: ${cifraSigno(d.pendiente_c_decada)} °C por década (IC 95 %: ${cifra(d.ic95_inf)} a ${cifra(d.ic95_sup)}), p FDR ${fmtP(d.p_fdr)}, ${d.n_anios} años.` +
        (v === ESQUEMA.variantes[0] ? ' Es la variante que decide el semáforo.' : ' Solo la primaria decide el semáforo; esta sirve para ver si el resultado se sostiene.');
  }
  $('variante').addEventListener('change', () => { pintarVariantes(); alCambiarVariante(); });

  /* ── Resumen en lenguaje llano ── */
  function resumen(id) {
    const r = primarios.get(id), e = estadoDe(id);
    $('resumen-insignia').replaceChildren(insignia(e));
    const cifras = $('resumen-cifras'); cifras.replaceChildren();
    const cifraDl = (t, v) => { const d = crear('div', 'sc-cifra'); d.append(crear('dt', null, t), crear('dd', null, v)); cifras.append(d); };
    const mayor = $('cifra-mayor'), regla = $('regla-sector');
    mayor.className = `cifra-mayor cifra-mayor--${e}`;
    if (sinTendencia(e)) {
      mayor.replaceChildren(crear('span', 'cifra-mayor-texto', 'Sin cálculo'));   // el motivo lo dice la insignia
      regla.replaceChildren();
      $('resumen-texto').textContent = e === 'insuficiente'
        ? `Información insuficiente: solo hay ${r.n_anios} años válidos y el mínimo para calcular una tendencia es 15 (D08). Abajo están los datos que sí hay.`
        : r ? 'Sin datos: la fuente no trae ningún año válido para este sector, así que no hay tendencia que calcular.'
          : 'Sin datos: los archivos no traen el resultado primario de este sector. Abajo están los datos que sí hay.';
      cifraDl('Años válidos', r ? String(r.n_anios) : '—');
      return;
    }
    const ic = `${cifra(r.ic95_inf)} a ${cifra(r.ic95_sup)} °C`;
    mayor.replaceChildren(crear('span', 'cifra-mayor-numero', cifraSigno(r.pendiente_c_decada)), ' ', crear('span', 'cifra-mayor-unidad', '°C por década'));
    // El mismo eje que la lista de sectores: el intervalo de este sector, medido desde el desierto
    const todos = [...primarios.values()].map(x => ({valor:x.pendiente_c_decada, inf:x.ic95_inf, sup:x.ic95_sup})), limites = dominio(todos), escala = crear('div', 'regla-escala');
    marcas(escala, limites);
    regla.replaceChildren(eje({valor:r.pendiente_c_decada, inf:r.ic95_inf, sup:r.ic95_sup, estado:e}, limites), escala);
    $('resumen-texto').textContent = e === 'sube'
      ? `De noche, este sector se calienta más rápido que su desierto de referencia: la diferencia crece unos ${cifra(r.pendiente_c_decada)} °C por década (entre ${cifra(r.ic95_inf)} y ${cifra(r.ic95_sup)} °C con 95 % de confianza).`
      : e === 'baja'
        ? `De noche, la diferencia entre este sector y su desierto de referencia se reduce unos ${cifra(Math.abs(r.pendiente_c_decada))} °C por década (intervalo del 95 %: ${ic}).`
        : `Tendencia no significativa: con ${r.n_anios} años la pendiente estimada es ${cifraSigno(r.pendiente_c_decada)} °C por década, pero ${r.p_fdr >= 0.05 ? `el p ajustado (${fmtP(r.p_fdr)}) no baja de 0.05` : 'el intervalo del 95 % incluye el cero'}. No quiere decir que no haya cambio: ${r.n_anios} años pueden no alcanzar para pendientes chicas.`;
    cifraDl('Intervalo del 95 %', ic);
    cifraDl('p ajustado (FDR)', fmtP(r.p_fdr));
    cifraDl('Años, 2001 a 2019', String(r.n_anios));
  }

  /* ── La semana de la escena, dentro del polígono ── */
  let turnoSector = 0;
  async function semana() {
    if (!abierto) return;
    const turno = ++turnoSector, f = porId(abierto), p = periodo(), destino = $('modis-lectura');
    $('modis-periodo').textContent = `Temperatura de la superficie de noche medida por MODIS Terra, ${periodoConAnio(p)}. Media de las celdas de 1 km ponderada por el área de cada celda que cae dentro del polígono.`;
    esqueleto(destino, 3);
    try {
      const [sector, ...refs] = await Promise.all([LST.mediaEn(p.inicio, f.geometry), ...referencias.map(r => LST.mediaEn(p.inicio, r.geometry))]);
      if (turno !== turnoSector) return;
      const dl = crear('dl', 'ficha-datos');
      const fila = (t, m) => dl.append(crear('dt', null, t), crear('dd', null, m.media === null ? 'Sin dato (nubes)' : `${fmtC(m.media)}, con dato en ${fmtPct(m.cobertura)} del área (${m.n} de ${m.total} celdas)`));
      fila('Este sector', sector);
      referencias.forEach((r, k) => fila(r.properties.nombre, refs[k]));
      // D27: la referencia es la media de los bloques del ensamble, solo si todos tienen dato; sin ensamble (datos de prueba), la primera
      const enEnsamble = referencias.map((r, k) => [r, refs[k]]).filter(([r]) => r.properties.ensamble !== undefined ? r.properties.ensamble : r === referencias[0]);
      const hayCero = enEnsamble.length > 0 && enEnsamble.every(([, m]) => suficiente(m));
      const refMedia = hayCero ? enEnsamble.reduce((s, [, m]) => s + m.media, 0) / enEnsamble.length : null;
      const nombreRef = enEnsamble.length > 1 ? `la media de los ${enEnsamble.length} desiertos de referencia` : enEnsamble.length ? enEnsamble[0][0].properties.nombre : '';
      const partes = [dl, crear('p', null, suficiente(sector) && hayCero
        ? `Diferencia con ${nombreRef}: ${fmtDif(sector.media - refMedia)} en este periodo. Es un solo compuesto de 8 días, no una tendencia.`
        : `No se comparan: ${hayCero ? 'este sector' : 'el desierto de referencia'} no tiene dato en al menos la mitad de su área en este periodo. Prueba otra semana.`)];
      if (datosDePrueba || poligonosEsquematicos) partes.push(crear('p', 'nota', 'Las temperaturas son reales; el polígono del sector todavía es esquemático (D15).'));
      else if (referencias.some(r => r.properties.clase === 'referencia_desierto_objetiva')) partes.push(crear('p', 'nota', 'Lectura del mapa de NASA GIBS. Las referencias son bloques de desierto elegidos con criterios fijos (D27, pendiente de aprobación).'));
      else if (referencias.length) partes.push(crear('p', 'nota', 'Las referencias de desierto siguen siendo cuadros esquemáticos (D15).'));
      destino.removeAttribute('aria-busy');
      destino.replaceChildren(...partes);
    } catch {
      if (turno !== turnoSector) return;
      destino.removeAttribute('aria-busy');
      destino.replaceChildren(vacio('No se pudo leer el compuesto de NASA GIBS', 'Revisa la conexión o elige otra semana en la consola de la escena.'));
    }
  }

  /* ── Ficha: geometría, cobertura e incertidumbre, con su procedencia ── */
  function ficha(f, r) {
    const p = f.properties, dl = crear('dl', 'ficha-datos');
    const fila = (t, v) => dl.append(crear('dt', null, t), crear('dd', null, v));
    const analitico = p.clase === 'sector_analitico';
    fila('Tipo', analitico ? 'Sector analítico de SunCity. No es una división administrativa oficial' : 'Polígono esquemático');
    fila('Superficie', Number.isFinite(p.area_km2) ? `${fmtKm2(p.area_km2)}${Number.isFinite(p.celdas_modis_equivalentes) ? `, unas ${Math.round(p.celdas_modis_equivalentes)} celdas de MODIS de 1 km` : ''}` : 'Sin datos');
    const anios = Array.isArray(p.anios_primario) ? `${p.anios_primario[0]}–${p.anios_primario[1]}` : '2001–2019';
    fila('Periodo analizado', `${anios}, junio a agosto, MODIS Terra de noche (22:30)`);
    fila('Cobertura de datos', Number.isFinite(p.cobertura_media_primario)
      ? `${p.anios_validos_primario} años válidos; en promedio ${fmtPct(p.cobertura_media_primario)} del área con dato cada temporada`
      : 'Sin datos');
    fila('Incertidumbre', r && Number.isFinite(r.pendiente_c_decada)
      ? `IC 95 %: ${cifra(r.ic95_inf)} a ${cifra(r.ic95_sup)} °C por década. Pendiente mínima detectable: ${Number.isFinite(p.pendiente_min_detectable_c_decada) ? `${cifra(p.pendiente_min_detectable_c_decada)} °C por década` : 'no calculada'}`
      : 'No calculable sin tendencia');
    const ir = p.incertidumbre_referencia;
    if (ir && ir.miembros) fila('Incertidumbre de la referencia', ir.miembros > 1
      ? `Contra cada uno de los ${ir.miembros} desiertos de referencia la pendiente va de ${cifra(ir.pendiente_min)} a ${cifra(ir.pendiente_max)} °C por década.${Array.isArray(ir.ic95_bootstrap) ? ` Sumando esa variación a la de la serie, el intervalo del 95 % es de ${cifra(ir.ic95_bootstrap[0])} a ${cifra(ir.ic95_bootstrap[1])} °C por década (informativo; el color usa el IC de arriba, D16).` : ''}`
      : 'Hay un solo desierto de referencia: su incertidumbre no se puede estimar.');
    fila('Unidades incluidas', Number.isFinite(p.n_agebs) ? `${p.n_agebs} AGEB urbanas de INEGI completas${p.partes > 1 ? `, en ${p.partes} partes separadas` : ''}` : 'Sin datos');
    const colonias = Array.isArray(p.colonias_osm) ? p.colonias_osm : [];
    fila('Colonias de referencia', colonias.length ? `${colonias.join(', ')} (nombres de OpenStreetMap, lista incompleta)` : 'OpenStreetMap no tiene nombres de colonia dentro de este sector');
    fila('Fuente cartográfica', p.fuente_cartografica || 'Sin dato de procedencia');
    $('ficha-sector').replaceChildren(dl);
  }

  /* ── Nivel y población ── */
  function nivel(id, f, r) {
    const lectura = $('lectura'), dl = crear('dl', 'ficha-datos'), medias = niveles.filter(d => d.sector === id && Number.isFinite(d.nivel_c));
    const valores = medias.map(d => d.nivel_c);
    const texto = medias.length === 0 ? 'Sin datos' : medias.length === 1
      ? `${fmtDif(medias[0].nivel_c)} (${medias[0].producto})`
      : `entre ${fmtDif(Math.min(...valores))} y ${fmtDif(Math.max(...valores))}`;
    for (const [titulo, valor] of [
      ['Nivel medio 2001–2019 (Modelo F)', texto],
      [datosDePrueba ? 'Población inventada' : 'Población',
        Number.isFinite(f.properties.poblacion) ? `${fmtPersonas(f.properties.poblacion)} personas (${f.properties.poblacion_fuente || 'sin fuente'})` : 'Sin datos']
    ]) dl.append(crear('dt', null, titulo), crear('dd', null, valor));
    lectura.replaceChildren(dl);
    if (medias.length === 2) lectura.append(crear('p', null, 'Rango entre medias MOD11 y MOD21.'));
    if (r && Number.isFinite(r.p_mk) && !Number.isFinite(r.p_hamed_rao)) lectura.append(crear('p', null, 'Hamed–Rao no se pudo calcular. Se usó Mann–Kendall para el FDR.'));
  }

  function pintarSerie(id, r) {
    const d = series.filter(s => s.sector === id).sort((a, b) => a.anio - b.anio);
    if (d.length && r) dibujarSerieAnual($('serie-anual'), {anios:d.map(x => x.anio), valores:d.map(x => x.valor), resultado:r, unidad:'°C', nombreCero:'el desierto', estado:estadoDe(id), aniosPunteados:d.filter(x => x.anio > 2019).map(x => x.anio)});
    else $('serie-anual').replaceChildren(vacio('Sin serie anual para este sector', 'serie.csv o resultados.csv no traen sus datos. Vuelve a generarlos con via-b/procesamiento.'));
  }

  /* ── Abrir y cerrar ── */
  function escribirNombre() {
    if (!abierto) return;
    const {nombre, origen} = nombreDe(porId(abierto));
    $('titulo-sector').textContent = nombre; $('origen-nombre').textContent = origen;
    $('restaurar-nombre').hidden = origen !== 'Nombre personalizado';
  }
  function abrir(id, {desdeHistorial = false, disparador = null} = {}) {
    const f = porId(id);
    if (!f) return false;
    const r = primarios.get(id), yaAbierto = hoja.open;
    abierto = id;
    escribirNombre();
    alAbrir(id, {yaAbierto, desdeHistorial});
    if (!hoja.open) {
      disparadorHoja = disparador || document.activeElement;
      document.body.classList.toggle('con-expediente', ancha());
      document.body.classList.add('ficha-abierta');
      if (ancha()) hoja.show(); else if (window.SC) SC.abrir(hoja, disparadorHoja); else hoja.showModal();
    }
    cuerpo.scrollTop = 0;
    $('impresion-origen').textContent = location.href;
    resumen(id); ficha(f, r); semana(); pintarSerie(id, r); pintarVariantes(); nivel(id, f, r);
    const filas = ciclo.filter(x => x.sector === id);
    if (filas.length) dibujarCicloDiario($('ciclo-diario'), filas, pasosAqua);
    else $('ciclo-diario').replaceChildren(vacio('Sin ciclo diario', ciclo.length ? 'ciclo_diario.csv no trae este sector.' : 'No se pudo leer ciclo_diario.csv. Recarga la página; si se repite, vuelve a generar los datos con via-b/procesamiento.'));
    const destino = $('zoom-ecostress'); destino.replaceChildren();
    if (id === sectorPrioritario && zoom?.sector_id === id) dibujarZoom(destino, zoom, datosDePrueba);
    else destino.append(crear('p', null, id === sectorPrioritario
      ? 'El sector prioritario todavía no tiene datos de ECOSTRESS.'
      : porId(sectorPrioritario) ? 'El acercamiento a 70 m solo se muestra en el sector prioritario.'
        : 'Todavía no hay datos de ECOSTRESS para estos sectores (AppEEARS, D10).'));
    if (!yaAbierto || !desdeHistorial) $('titulo-sector').focus({preventScroll:true});
    // El panel vive arriba, junto a la escena: si se abrió desde la tabla, la página sube a verlo
    if (ancha()) window.scrollTo({top:0, behavior:quieto ? 'auto' : 'smooth'});
    return true;
  }
  hoja.addEventListener('close', () => {
    document.body.classList.remove('con-expediente', 'ficha-abierta');
    if ($('dialogo-nombre').open) $('dialogo-nombre').close();
    const id = abierto; abierto = null;
    alCerrar(id);
    // En la hoja modal SC.abrir devuelve el foco; en el panel fijo se devuelve aquí
    if (ancha() && disparadorHoja?.isConnected) disparadorHoja.focus();
    disparadorHoja = null;
  });
  const cerrar = () => { if (hoja.open) hoja.close(); };
  $('cerrar').addEventListener('click', cerrar);
  // Escape cierra una sola cosa: primero la lista desplegada, el panel de capas o el diálogo de nombre
  const algoEncima = () => $('dialogo-nombre').open || $('capas').matches(':popover-open') || (CSS.supports('selector(:open)') && !!document.querySelector('select:open'));
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && hoja.open && !e.defaultPrevented && !algoEncima()) cerrar(); });

  // Lleva el panel a una sección. Solo se mueve el panel: scrollIntoView también arrastraría la página
  function irA(seccion, conMovimiento = true) {
    if (!seccion || !cuerpo.contains(seccion)) return;
    const top = seccion.getBoundingClientRect().top - cuerpo.getBoundingClientRect().top + cuerpo.scrollTop - 64;
    cuerpo.scrollTo({top, behavior:quieto || !conMovimiento ? 'auto' : 'smooth'});
  }
  // Índice: salta a la sección dentro del panel sin tocar el historial
  hoja.querySelector('.indice').addEventListener('click', e => {
    const a = e.target.closest('a[href^="#"]');
    if (!a) return;
    e.preventDefault();
    const seccion = $(a.getAttribute('href').slice(1)), titulo = seccion.querySelector('h3');
    irA(seccion);
    titulo.tabIndex = -1; titulo.focus({preventScroll:true});
  });
  $('imprimir').addEventListener('click', () => window.print());

  return {abrir, cerrar, irA, semana, escribirNombre, ponerVariante, abierto:() => abierto, estaAbierta:() => hoja.open, variante:() => $('variante').value};
}
