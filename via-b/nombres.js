const CLAVE = 'suncity.via-b.nombres.v1';
const ROSA = ['Norte', 'Noreste', 'Este', 'Sureste', 'Sur', 'Suroeste', 'Oeste', 'Noroeste'];

export function nombresPersonalizados() {
  try {
    const datos = JSON.parse(localStorage.getItem(CLAVE) || '{}');
    return datos && typeof datos === 'object' && !Array.isArray(datos) ? datos : {};
  } catch { return {}; }
}

export function guardarNombre(id, nombre) {
  try {
    const datos = nombresPersonalizados();
    if (nombre?.trim()) datos[id] = nombre.trim(); else delete datos[id];
    localStorage.setItem(CLAVE, JSON.stringify(datos));
    return true;
  } catch { return false; }
}

// [lat, lon] del punto donde va la etiqueta del sector. Si el GeoJSON trae `etiqueta` (polo de
// inaccesibilidad, calculado en via-b/procesamiento/sectorizacion), se usa: siempre cae dentro del polígono.
// Si no, el centroide del anillo exterior más grande (Polygon o MultiPolygon).
export function centroide(sector) {
  const e = sector.properties?.etiqueta;
  if (Array.isArray(e) && e.length === 2 && e.every(Number.isFinite)) return [e[1], e[0]];
  const g = sector.geometry;
  const anillos = g.type === 'MultiPolygon' ? g.coordinates.map(p => p[0]) : [g.coordinates[0]];
  const medir = anillo => {
    let area = 0, x = 0, y = 0;
    for (let i = 0; i < anillo.length - 1; i++) {
      const [x1, y1] = anillo[i], [x2, y2] = anillo[i + 1];
      const cruz = x1 * y2 - x2 * y1;
      area += cruz; x += (x1 + x2) * cruz; y += (y1 + y2) * cruz;
    }
    return {anillo, area, x, y};
  };
  const {anillo, area, x, y} = anillos.map(medir).sort((a, b) => Math.abs(b.area) - Math.abs(a.area))[0];
  if (Math.abs(area) < 1e-10) {
    const puntos = anillo.slice(0, -1);
    return [puntos.reduce((s, p) => s + p[1], 0) / puntos.length, puntos.reduce((s, p) => s + p[0], 0) / puntos.length];
  }
  return [y / (3 * area), x / (3 * area)];
}

function ubicacion(sector, config) {
  const [lat, lon] = centroide(sector), [lat0, lon0] = config.centro;
  const norte = (lat - lat0) * 111.195;
  const este = (lon - lon0) * 111.195 * Math.cos((lat + lat0) * Math.PI / 360);
  const distancia = Math.hypot(norte, este);
  if (distancia < config.radio_centro_km) return {base:`${config.ciudad} Centro`, distancia};
  const rumbo = (Math.atan2(este, norte) * 180 / Math.PI + 360) % 360;
  return {base:`${config.ciudad} ${ROSA[Math.floor((rumbo + 22.5) / 45) % 8]}`, distancia};
}

export function nombreSector(sector, todos, config) {
  const id = sector.properties.id;
  const propio = nombresPersonalizados()[id];
  if (typeof propio === 'string' && propio.trim()) return {nombre:propio.trim(), origen:'Nombre personalizado'};
  return nombreDeOrigen(sector, todos, config);
}

/** El nombre que tiene un sector sin personalizar: al que vuelve con "Restaurar el automático". */
export function nombreDeOrigen(sector, todos, config) {
  const id = sector.properties.id;
  const oficial = config.sectores?.[id];
  if (typeof oficial === 'string' && oficial.trim()) return {nombre:oficial.trim(), origen:'Nombre oficial'};
  const analitico = sector.properties?.clase === 'sector_analitico' ? sector.properties.nombre : null;
  if (typeof analitico === 'string' && analitico.trim()) return {nombre:analitico.trim(), origen:'Sector analítico de SunCity (no es una división oficial)'};
  const actual = ubicacion(sector, config);
  const iguales = todos.filter(f => f.properties.tipo === 'sector')
    .map(f => ({id:f.properties.id, ...ubicacion(f, config)}))
    .filter(f => f.base === actual.base)
    .sort((a, b) => a.distancia - b.distancia || a.id.localeCompare(b.id));
  const numero = iguales.length > 1 ? ` ${iguales.findIndex(f => f.id === id) + 1}` : '';
  return {nombre:actual.base + numero, origen:'Nombre automático por ubicación'};
}
