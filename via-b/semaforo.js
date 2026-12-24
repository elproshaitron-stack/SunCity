// D16: solo el resultado primario determina el color (D01).
export function semaforo(resultado) {
  if (!resultado || !Number.isFinite(resultado.p_fdr) || resultado.p_fdr >= 0.05) return 'gris';
  if (resultado.pendiente_c_decada > 0 && resultado.ic95_inf > 0 && resultado.ic95_sup > 0) return 'rojo';
  if (resultado.pendiente_c_decada < 0 && resultado.ic95_inf < 0 && resultado.ic95_sup < 0) return 'azul';
  return 'gris';
}

// Estado que ve la persona: el semáforo más dos casos sin tendencia que no se confunden:
//   insuficiente: hay años válidos, pero menos que el mínimo (D08);
//   sin-datos: ningún año válido (por ejemplo, una variante cuyo producto no llegó) o el sector no trae resultado.
// Cada estado tiene insignia, trama en el mapa y texto; el color nunca va solo.
export const ESTADOS = {
  sube: {insignia:'sc-insignia--sube', texto:'Aumenta', largo:'Aumento significativo'},
  baja: {insignia:'sc-insignia--baja', texto:'Disminuye', largo:'Descenso significativo'},
  neutro: {insignia:'sc-insignia--neutro', texto:'No significativa', largo:'Tendencia no significativa'},
  insuficiente: {insignia:'sc-insignia--sin-calculo', texto:'Datos insuficientes', largo:'Información insuficiente para calcular la tendencia'},
  'sin-datos': {insignia:'sc-insignia--sin-calculo', texto:'Sin datos', largo:'Sin datos de la fuente'}
};

export const sinTendencia = estado => estado === 'insuficiente' || estado === 'sin-datos';

export function estadoSector(resultado) {
  if (!resultado || !(resultado.n_anios > 0)) return 'sin-datos';
  if (!Number.isFinite(resultado.pendiente_c_decada)) return 'insuficiente';
  return {rojo:'sube', azul:'baja', gris:'neutro'}[semaforo(resultado)];
}

export function insignia(estado) {
  const span = document.createElement('span');
  span.className = `sc-insignia ${ESTADOS[estado].insignia}`;
  span.textContent = ESTADOS[estado].texto;
  return span;
}
