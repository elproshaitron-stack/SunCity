/*
 * SunCity · Vía B · Lectura y validación de los archivos de datos
 * Todo lo que puede fallar falla aquí, antes de tocar la página, y dice qué archivo y por qué.
 */
import {ESQUEMA} from './datos/esquema.js';
import {RUTA_DATOS, sectorPrioritario} from './config.js';

const base = new URL(RUTA_DATOS, import.meta.url);
const baseEscena = new URL('datos/escena/', import.meta.url);

function leerCSV(texto, esquema) {
  const filas = []; let fila = [], campo = '', comillas = false;
  texto = texto.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (c === '"') {
      if (comillas && texto[i + 1] === '"') { campo += '"'; i++; }
      else comillas = !comillas;
    } else if (!comillas && (c === ',' || c === '\n')) {
      fila.push(campo); campo = '';
      if (c === '\n') { if (fila.some(Boolean)) filas.push(fila); fila = []; }
    } else campo += c;
  }
  if (comillas) throw new Error('tiene comillas sin cerrar');
  if (campo || fila.length) { fila.push(campo); filas.push(fila); }
  const cabecera = filas.shift() || [];
  for (const nombre of Object.values(esquema)) if (!cabecera.includes(nombre)) throw new Error(`falta la columna ${nombre}`);
  return filas.map((f, n) => Object.fromEntries(Object.entries(esquema).map(([clave, nombre]) => {
    const valor = f[cabecera.indexOf(nombre)];
    if (['sector', 'variante', 'paso', 'producto', 'yale_signo'].includes(clave)) return [clave, valor];
    // Celda vacía = sin dato (sector con menos años válidos que el mínimo); texto no numérico = error
    if (valor !== undefined && valor.trim() === '') return [clave, NaN];
    if (valor === undefined || !Number.isFinite(Number(valor))) throw new Error(`la fila ${n + 2} tiene un valor inválido en ${nombre}`);
    return [clave, Number(valor)];
  })));
}

// Cada error dice qué archivo falló y por qué
async function cargar(nombre, tipo = 'texto', raiz = base) {
  let respuesta;
  try { respuesta = await fetch(new URL(nombre, raiz)); }
  catch { throw new Error(`${nombre}: no se pudo descargar`); }
  if (!respuesta.ok) throw new Error(`${nombre}: el servidor respondió ${respuesta.status}`);
  try { return tipo === 'json' ? await respuesta.json() : await respuesta.text(); }
  catch { throw new Error(`${nombre}: no es un JSON válido`); }
}
async function cargarCSV(nombre, esquema) {
  const texto = await cargar(nombre);
  try { return leerCSV(texto, esquema); } catch (e) { throw new Error(`${nombre}: ${e.message}`); }
}

export async function cargarDatos() {
  const [geojson, series, resultados] = await Promise.all([
    cargar('sectores.geojson', 'json'), cargarCSV('serie.csv', ESQUEMA.serie), cargarCSV('resultados.csv', ESQUEMA.resultados)]);
  if (!Array.isArray(geojson?.features)) throw new Error('sectores.geojson: no trae una lista de polígonos');
  const sectores = geojson.features.filter(f => f.properties?.tipo === 'sector');
  if (!sectores.length) throw new Error('sectores.geojson: no trae ningún sector');
  if (resultados.some(r => !ESQUEMA.variantes.includes(r.variante))) throw new Error('resultados.csv: hay variantes desconocidas');

  // Opcionales: si faltan, la página abre igual y lo dice (datos parciales)
  const faltantes = [];
  const [ciclo, niveles, zoom, nombres] = await Promise.all([
    cargarCSV('ciclo_diario.csv', ESQUEMA.ciclo_diario).then(c => {
      if (c.some(f => !['terra_1030', 'aqua_1330', 'terra_2230', 'aqua_0130'].includes(f.paso) || !['MOD11', 'MOD21'].includes(f.producto) || !['', '+', '-'].includes(f.yale_signo)))
        throw new Error('ciclo_diario.csv: hay pasos o productos desconocidos');
      return c;
    }).catch(e => { faltantes.push(e.message); return []; }),
    cargarCSV('nivel.csv', ESQUEMA.nivel).catch(e => { faltantes.push(e.message); return []; }),
    sectorPrioritario ? cargar('ecostress_zoom.json', 'json').catch(() => null) : null,
    cargar('nombres.json', 'json').catch(() => null)
  ]);
  const primarios = new Map(resultados.filter(r => r.variante === ESQUEMA.variantes[0]).map(r => [r.sector, r]));
  const sinPrimario = sectores.filter(f => !primarios.has(f.properties.id)).map(f => f.properties.id);
  if (sinPrimario.length) faltantes.push(`resultados.csv no trae el resultado primario de ${sinPrimario.join(', ')}; esos sectores se muestran sin cálculo`);
  const sinSerie = sectores.filter(f => !series.some(s => s.sector === f.properties.id)).map(f => f.properties.id);
  if (sinSerie.length) faltantes.push(`serie.csv no trae la serie de ${sinSerie.join(', ')}`);
  const ultimoAnio = Math.max(2019, ...series.filter(s => Number.isFinite(s.valor)).map(s => s.anio));   // el último con dato, no el último pedido
  return {geojson, sectores, series, resultados, primarios, ciclo, niveles, zoom, nombres, faltantes, ultimoAnio};
}

/** Lo que solo usa la escena: la fotografía del suelo y los trazos. No son datos; sin ellos, la ciudad se levanta sobre un fondo liso. */
export async function cargarFondo() {
  const [foto, trazos] = await Promise.all(['escena.json', 'trazos.json'].map(n => cargar(n, 'json', baseEscena).catch(() => null)));
  return {foto, trazos};
}

export const rutaEscena = archivo => new URL(archivo, baseEscena).href;
