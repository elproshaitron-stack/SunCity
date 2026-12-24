/*
 * SunCity · Vía A · Las ciudades del norte en 3D
 * La usan la Vía A y la portada, para que sea exactamente la misma escena. Cada ciudad es una sola pieza con su silueta
 * real; la altura es el tamaño del cambio por década. De lejos la silueta se agranda para que se reconozca (y su tamaño dice
 * cuánta gente vive ahí); de cerca queda en su tamaño real.
 */
import {crearEscena} from '../../compartido/escena.js';
import {quieto, tokenRGB} from '../../compartido/piezas.js';
import {ESCALAS, estadoDe, rampa, tono} from './escala.js';

const ALTO_PX = [118, 54];   // lo que mide en pantalla un cambio igual al tope de la escala, de lejos y de cerca
export const pasoSuave = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Rejilla nativa de MERRA-2: 0.5° de latitud por 0.625° de longitud, con centros en −90 + 0.5·j y −180 + 0.625·i.
// NASA POWER responde con la celda que contiene el punto, sin interpolar (comprobado el 23 dic 2026)
const D_LAT = .5, D_LON = .625;
export function celda(lat, lon) {
  const cLat = Math.round((lat + 90) / D_LAT) * D_LAT - 90, cLon = Math.round((lon + 180) / D_LON) * D_LON - 180;
  const sur = Math.max(-90, cLat - D_LAT / 2), norte = Math.min(90, cLat + D_LAT / 2), oeste = cLon - D_LON / 2, este = cLon + D_LON / 2;
  return {sur, norte, oeste, este, altoKm:(norte - sur) * 111.2, anchoKm:D_LON * 111.2 * Math.cos(lat * Math.PI / 180)};
}
export const cuadro = c => ({type:'Polygon', coordinates:[[[c.oeste, c.sur], [c.este, c.sur], [c.este, c.norte], [c.oeste, c.norte], [c.oeste, c.sur]]]});

/** Resultado de una ciudad en norte.json: {valor, inf, sup, p, anios, direccion, estado, tamano} o null. */
export function lector(resumen) {
  return (id, variable, mes) => {
    const f = resumen?.resultados?.[id]?.[variable]?.[mes];
    if (!f || f[0] === null) return null;
    const [valor, inf, sup, p, anios, direccion] = f;
    return {valor, inf, sup, p, anios, direccion, estado:estadoDe(direccion, p, variable), tamano:valor / ESCALAS[variable].tope};
  };
}

/** `desde`: zoom en el que las ciudades empiezan a verse, cuando el globo ya se abrió en mapa plano. Un poco después, en
    `desde + APARECE`, ya están completas: ninguna vista del norte debe quedarse más lejos que eso. */
export const APARECE = .2;
export function crearCiudades({ciudades, siluetas, escala = 1, desde = 2.9, alPintar, segun = {}, id = 'ciudades'}) {
  const maxima = Math.max(1, ...ciudades.map(c => c.poblacion)), zoom = m => m.getZoom(), cerca = m => pasoSuave(5.9, 8.2, zoom(m));
  const grupos = ciudades.map(c => ({id:c.id, geometria:siluetas.get(c.id) || cuadro(celda(c.lat, c.lon)), entera:true,
    pxLejos:(24 + 38 * Math.sqrt(c.poblacion / maxima)) * escala}));
  const escena = crearEscena({id, grupos, rampa, alcance:1700, quieto, alPintar,
    luz:tokenRGB('--calor-100'), frio:tokenRGB('--escarcha-300'), neutro:tokenRGB('--pizarra-200'),
    segun:{
      // Las alturas se miden en la pantalla, no en kilómetros: así se comparan igual a cualquier distancia
      alto:m => (ALTO_PX[0] * escala + (ALTO_PX[1] - ALTO_PX[0] * escala) * cerca(m)) / (512 * 2 ** zoom(m) / 32768) * (segun.crece ? segun.crece(m) : 1),
      cerca, techo:m => 1 - .3 * cerca(m), opaco:m => pasoSuave(desde, desde + APARECE, zoom(m)) * (segun.opaco ? segun.opaco(m) : 1)
    }});
  return {
    escena, altoLejos:ALTO_PX[0] * escala, prioridad:c => Math.round(c.poblacion / maxima * 6),
    /** Levanta una variable y una temporada. resultadoDe: lo que devuelve lector(). */
    mostrar:(resultadoDe, variable, mes, opciones) => escena.poner(p => {
      const r = resultadoDe(ciudades[p.grupo].id, variable, mes);
      return r ? {valor:tono(r.valor, variable), altura:Math.max(.012, Math.abs(r.tamano)), hueca:r.estado === 'neutro'} : {valor:.5, altura:.012, sinDato:true};
    }, opciones)
  };
}
