/*
 * SunCity · Motor de la escena: bloques de dato sobre el mapa (capa WebGL2 propia de MapLibre, sin dependencias)
 *
 * Una sola gramática para las dos vías:
 *   altura y color   el tamaño del cambio o de la diferencia que se midió
 *   lleno            significativo; hueco (solo aristas, sin color): no se distingue de cero. La duda se ve
 *   azul             lo que baja
 *   rayado           sin dato
 * Al cambiar de datos, los bloques se actualizan de sur a norte, como la pasada nocturna de un satélite.
 *
 * Los grupos son polígonos. Hay dos clases:
 *   por celdas   (Vía B, un sector) el polígono se corta con la rejilla de GIBS, nivel 7, alrededor de 1.07 km: cada pieza
 *                es la intersección exacta con una celda, la misma geometría con la que se pondera la media (D23)
 *   entera       (Vía A, una ciudad) el polígono completo es una sola pieza. Con `pxLejos`, de lejos se dibuja como símbolo:
 *                la misma silueta, agrandada desde su centro hasta medir esos píxeles; de cerca queda en su tamaño real
 *
 *   const escena = crearEscena({grupos: [{id, geometria, referencia, entera, pxLejos}], rampa, alPintar});
 *   mapa.addLayer(escena.capa);
 *   escena.poner(pieza => ({valor, altura, hueca, fria, sinDato}), {pasada: true});
 */

const LADO = 256 * 2 ** 7;                   // celdas de GIBS nivel 7 en una vuelta completa
const CIRCUNFERENCIA = 40075016.686;         // m, esfera de Web Mercator

export const aCeldas = (lon, lat) => {
  const r = lat * Math.PI / 180;
  return [(lon + 180) / 360 * LADO, (1 - Math.asinh(Math.tan(r)) / Math.PI) / 2 * LADO];
};
export const aLonLat = (x, y) => [x / LADO * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - 2 * y / LADO))) * 180 / Math.PI];

/* ── Geometría ─────────────────────────────────────────────────── */

const cruz = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const areaDe = p => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };

// Triángulos de un polígono simple sin huecos, por recorte de orejas
export function triangular(anillo) {
  const v = anillo.slice(), sentido = Math.sign(areaDe(v)) || 1, salida = [];
  let i = 0, vueltas = 0;
  while (v.length > 3) {
    const n = v.length, a = v[(i + n - 1) % n], b = v[i % n], c = v[(i + 1) % n];
    const giro = cruz(a, b, c) * sentido;
    let oreja = giro > 0;
    if (oreja) for (const p of v) {
      if (p === a || p === b || p === c) continue;
      if (cruz(a, b, p) * sentido >= 0 && cruz(b, c, p) * sentido >= 0 && cruz(c, a, p) * sentido >= 0) { oreja = false; break; }
    }
    // Un vértice alineado no aporta área: se quita. Si una vuelta entera no da orejas, se corta aquí
    if (oreja || giro === 0 || vueltas > n) {
      if (giro !== 0) salida.push([a, b, c]);
      v.splice(i % n, 1); vueltas = 0; i = i % v.length;
    } else { i = (i + 1) % n; vueltas++; }
  }
  if (v.length === 3 && cruz(v[0], v[1], v[2]) !== 0) salida.push([v[0], v[1], v[2]]);
  return salida;
}

// Recorte de un polígono convexo con la celda [x, x+1] × [y, y+1]
function recortarCelda(poligono, x, y) {
  let p = poligono;
  for (const [eje, limite, signo] of [[0, x, 1], [0, x + 1, -1], [1, y, 1], [1, y + 1, -1]]) {
    const entrada = p; p = [];
    for (let k = 0; k < entrada.length; k++) {
      const a = entrada[(k + entrada.length - 1) % entrada.length], b = entrada[k];
      const da = (a[eje] - limite) * signo, db = (b[eje] - limite) * signo;
      if (da * db < 0) { const t = da / (da - db), q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; q[eje] = limite; p.push(q); }
      if (db >= 0) p.push(b);
    }
    if (p.length < 3) return null;
  }
  return p;
}

/* Piezas y superficies de todos los grupos, en celdas relativas al origen:
   piezas  [{grupo, i, j, area}]               una por celda tocada de cada grupo
   techos  triángulos con su pieza
   muros   segmentos con la pieza que miran y la vecina (-1 si es el borde del grupo) */
export function construir(grupos, origen) {
  const piezas = [], techos = [], muros = [], indice = new Map();
  const pieza = (g, i, j, unica = false) => {
    const k = unica ? `${g}` : `${g},${i},${j}`;
    if (!indice.has(k)) { indice.set(k, piezas.length); piezas.push({grupo: g, i: i + origen[0], j: j + origen[1], area: 0}); }
    return indice.get(k);
  };
  grupos.forEach(({geometria, entera}, g) => {
    const poligonos = geometria.type === 'MultiPolygon' ? geometria.coordinates : [geometria.coordinates];
    for (const [exterior] of poligonos) {
      const anillo = exterior.map(([lon, lat]) => { const [x, y] = aCeldas(lon, lat); return [x - origen[0], y - origen[1]]; });
      if (anillo.length > 1 && anillo[0][0] === anillo.at(-1)[0] && anillo[0][1] === anillo.at(-1)[1]) anillo.pop();
      const sentido = Math.sign(areaDe(anillo)) || 1;

      if (entera) {
        const caja = [0, 1].map(e => { const v = anillo.map(p => p[e]); return [Math.min(...v), Math.max(...v)]; });
        const id = pieza(g, Math.floor((caja[0][0] + caja[0][1]) / 2), Math.floor((caja[1][0] + caja[1][1]) / 2), true);
        piezas[id].area += Math.abs(areaDe(anillo));
        for (const [a, b, d] of triangular(anillo)) techos.push([a, b, d, id]);
        anillo.forEach((a, k) => { const b = anillo[(k + 1) % anillo.length]; muros.push({...(sentido > 0 ? {a, b} : {a: b, b: a}), de: id, vecina: -1}); });
        // Unas aristas verticales en las puntas de la silueta: un bloque hueco se lee como caja, no como lámina en el aire
        if (Math.abs(areaDe(anillo)) > 12) {
          const puntas = Array.from({length: 10}, (_, k) => { const t = k / 10 * 2 * Math.PI, d = [Math.cos(t), Math.sin(t)]; return anillo.reduce((m, q) => q[0] * d[0] + q[1] * d[1] > m[0] * d[0] + m[1] * d[1] ? q : m); });
          for (const q of new Set(puntas)) muros.push({a: q, b: q, de: id, vecina: -2, soloTrazo: true});
        }
        continue;
      }

      for (const t of triangular(anillo)) {
        const xs = t.map(p => p[0]), ys = t.map(p => p[1]);
        for (let i = Math.floor(Math.min(...xs)); i <= Math.floor(Math.max(...xs)); i++) for (let j = Math.floor(Math.min(...ys)); j <= Math.floor(Math.max(...ys)); j++) {
          const r = recortarCelda(t, i, j);
          if (!r) continue;
          const area = Math.abs(areaDe(r));
          if (area < 1e-9) continue;
          const id = pieza(g, i, j);
          piezas[id].area += area;
          for (let k = 1; k < r.length - 1; k++) techos.push([r[0], r[k], r[k + 1], id]);
        }
      }

      // Borde del grupo: cada arista se parte en los cruces con la rejilla, para que cada tramo tenga su celda
      for (let k = 0; k < anillo.length; k++) {
        const a = anillo[k], b = anillo[(k + 1) % anillo.length], cortes = [0, 1];
        for (const eje of [0, 1]) {
          const d = b[eje] - a[eje];
          if (!d) continue;
          for (let c = Math.ceil(Math.min(a[eje], b[eje])); c <= Math.floor(Math.max(a[eje], b[eje])); c++) { const t = (c - a[eje]) / d; if (t > 0 && t < 1) cortes.push(t); }
        }
        cortes.sort((p, q) => p - q);
        for (let c = 1; c < cortes.length; c++) {
          if (cortes[c] - cortes[c - 1] < 1e-7) continue;
          const en = t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
          const p = en(cortes[c - 1]), q = en(cortes[c]), m = en((cortes[c] + cortes[c - 1]) / 2);
          const id = indice.get(`${g},${Math.floor(m[0])},${Math.floor(m[1])}`);
          if (id === undefined) continue;
          muros.push(sentido > 0 ? {a: p, b: q, de: id, vecina: -1} : {a: q, b: p, de: id, vecina: -1});
        }
      }

      // Escalones: tramos de la rejilla que caen dentro del polígono, entre dos celdas vecinas
      for (const eje of [0, 1]) {
        const otro = 1 - eje, vs = anillo.map(p => p[eje]);
        for (let c = Math.ceil(Math.min(...vs)); c <= Math.floor(Math.max(...vs)); c++) {
          const cruces = [];
          for (let k = 0; k < anillo.length; k++) {
            const a = anillo[k], b = anillo[(k + 1) % anillo.length];
            if ((a[eje] > c) !== (b[eje] > c)) cruces.push(a[otro] + (b[otro] - a[otro]) * (c - a[eje]) / (b[eje] - a[eje]));
          }
          cruces.sort((p, q) => p - q);
          for (let k = 0; k + 1 < cruces.length; k += 2) {
            for (let f = Math.floor(cruces[k]); f <= Math.floor(cruces[k + 1]); f++) {
              const u = Math.max(cruces[k], f), w = Math.min(cruces[k + 1], f + 1);
              if (w - u < 1e-6) continue;
              const antes = eje ? indice.get(`${g},${f},${c - 1}`) : indice.get(`${g},${c - 1},${f}`);
              const despues = eje ? indice.get(`${g},${f},${c}`) : indice.get(`${g},${c},${f}`);
              if (antes === undefined || despues === undefined) continue;
              const p = eje ? [u, c] : [c, u], q = eje ? [w, c] : [c, w];
              // El muro de cada celda mira hacia la otra; el orden de los extremos fija hacia dónde
              muros.push(eje ? {a: q, b: p, de: antes, vecina: despues} : {a: p, b: q, de: antes, vecina: despues});
              muros.push(eje ? {a: p, b: q, de: despues, vecina: antes} : {a: q, b: p, de: despues, vecina: antes});
            }
          }
        }
      }
    }
  });
  return {piezas, techos, muros};
}

/* ── Sombreadores ──────────────────────────────────────────────── */

const COMUN = `#version 300 es
precision highp float;
uniform mat4 uMatriz;
uniform sampler2D uPiezas;   // fila 0: altura y valor (antes, ahora); fila 1: norte, -, hueca (antes, ahora);
                             // fila 2: sin dato, realce, fría, oculta; fila 3: centro, diámetro en celdas, píxeles de lejos
uniform float uPasada;       // avance de la pasada del satélite, 0 a 1
uniform float uAlto;         // escala de las alturas: en la Vía A cambia con el zoom
const float FRENTE = .34;    // ancho del frente de la pasada
uniform vec2 uSimbolo;       // píxeles por celda y cercanía (0: símbolo agrandado; 1: tamaño real)
vec4 dato(float id, int fila) { return texelFetch(uPiezas, ivec2(int(id + .5), fila), 0); }
vec2 lugar(vec2 p, float id) {
  vec4 g = dato(id, 3);
  return g.w > 0. ? g.xy + (p - g.xy) * max(1., mix(g.w / (g.z * uSimbolo.x), 1., uSimbolo.y)) : p;
}
float avance(float norte) { return smoothstep(0., 1., clamp((uPasada * (1. + FRENTE) - norte) / FRENTE, 0., 1.)); }
`;
const VERTICE_CARA = `${COMUN}
in vec2 aPos;
in vec4 aInfo;               // pieza, vecina (-1 borde), arriba (1) o abajo (0), 0 techo / 1 muro
in vec2 aNormal;
uniform float uCortina;      // 0: bloques; >0: altura de la cortina de luz sobre el borde
uniform float uPase;         // 0: solo los llenos; 1: solo los huecos; 2: todos
out float vValor; out float vAltura; out float vLibre; out float vHueca; out float vSinDato; out float vRealce; out float vMuro; out float vLuz; out float vFria; out vec2 vPos;
void main() {
  vec4 d = dato(aInfo.x, 0), e = dato(aInfo.x, 1), f = dato(aInfo.x, 2);
  vFria = f.z;
  float t = avance(e.x);
  float h = mix(d.x, d.y, t), base = 0.;
  if (aInfo.y >= 0.) { vec4 v = dato(aInfo.y, 0); base = min(h, mix(v.x, v.y, avance(dato(aInfo.y, 1).x))); }
  float z = aInfo.w < .5 ? h : mix(base, h, aInfo.z);
  if (uCortina > 0.) z = h + aInfo.z * uCortina;
  // Cuánto sube este punto respecto al bloque: la luz se apaga hacia el suelo, no hacia la base de cada escalón
  vLibre = uCortina > 0. ? aInfo.z : aInfo.w < .5 ? 1. : z / max(h, .001);
  vValor = mix(d.z, d.w, t); vAltura = h; vMuro = aInfo.w;
  vHueca = mix(e.z, e.w, t); vSinDato = f.x; vRealce = f.y; vPos = aPos;
  vLuz = aInfo.w < .5 ? 1. : .80 + .20 * dot(aNormal, normalize(vec2(-.55, .84)));
  gl_Position = uMatriz * vec4(lugar(aPos, aInfo.x), z * uAlto, 1.);
  bool hueca = vHueca > .5;
  if (f.w > .5 || (uPase < .5 && hueca) || (uPase > .5 && uPase < 1.5 && !hueca)) gl_Position = vec4(2., 2., 2., 1.);
}`;
const FRAGMENTO_CARA = `#version 300 es
precision highp float;
in float vValor; in float vAltura; in float vLibre; in float vHueca; in float vSinDato; in float vRealce; in float vMuro; in float vLuz; in float vFria; in vec2 vPos;
uniform sampler2D uRampa;
uniform float uOpacidad;
uniform float uCortina;
uniform vec3 uLuz;
uniform vec3 uFrio;
uniform vec3 uNeutro;
uniform float uTecho;       // opacidad de los techos: en la Vía A se vuelven transparentes al acercarse
uniform float uTrama;       // celdas por raya de lo que no tiene dato
out vec4 color;
void main() {
  if (uCortina > 0.) { float a = pow(1. - vLibre, 2.6) * .15 * smoothstep(.5, 1., vRealce) * uOpacidad; color = vec4(mix(mix(mix(texture(uRampa, vec2(clamp(vValor, 0., 1.), .5)).rgb, uLuz, .35), uFrio, vFria), uNeutro, vHueca) * a, 0.); return; }
  vec3 c = mix(mix(texture(uRampa, vec2(clamp(vValor, 0., 1.), .5)).rgb, uFrio, vFria), uNeutro, vHueca);
  float brillo = mix(.42, 1.12, vRealce);
  float a;
  if (vMuro < .5) a = .78 * uTecho;
  else { float s = pow(clamp(vLibre, 0., 1.), 1.5); a = mix(.16, .92, s); c *= mix(.45, .96, s) * vLuz; }
  // Hueca: una lámina apenas visible; el contorno lo pone el trazo
  a = mix(a, vMuro < .5 ? .17 * uTecho : .07 + .07 * vLibre, vHueca);
  // Sin dato: rayas finas sobre la escena, sin color de temperatura
  if (vSinDato > .5) { float r = step(.5, fract((vPos.x + vPos.y) * uTrama)); c = vec3(.45, .55, .60) * r; a = .30 * r + .10; }
  a *= uOpacidad * mix(.62, 1., vRealce);
  color = vec4(c * brillo * a, a);
}`;
const VERTICE_TRAZO = `${COMUN}
in vec2 aLado;               // extremo (0, 1) y lado (-1, 1)
in vec4 aTramo;              // x1, y1, x2, y2
in vec2 aQuien;              // pieza, vecina
uniform vec2 uPantalla;
uniform float uGrosor;
out float vLado; out float vValor; out float vHueca; out float vRealce; out float vVer; out float vFria;
void main() {
  vec4 d = dato(aQuien.x, 0), e = dato(aQuien.x, 1), f = dato(aQuien.x, 2);
  float t = avance(e.x), h = mix(d.x, d.y, t);
  bool poste = aQuien.y < -1.5;
  float vecina = -1.;
  if (aQuien.y >= 0.) { vec4 v = dato(aQuien.y, 0); vecina = mix(v.x, v.y, avance(dato(aQuien.y, 1).x)); }
  vec4 a = uMatriz * vec4(lugar(aTramo.xy, aQuien.x), poste ? 0. : h * uAlto, 1.), b = uMatriz * vec4(lugar(aTramo.zw, aQuien.x), h * uAlto, 1.);
  vec4 p = aLado.x < .5 ? a : b;
  vec2 pa = a.xy / a.w * uPantalla, pb = b.xy / b.w * uPantalla, dir = pb - pa;
  float largo = length(dir);
  dir = largo > .001 ? dir / largo : vec2(1., 0.);
  vec2 n = vec2(-dir.y, dir.x);
  p.xy += (n * aLado.y * uGrosor + dir * (aLado.x * 2. - 1.) * uGrosor * .35) / uPantalla * p.w;
  p.z -= .0006 * p.w;
  gl_Position = f.w > .5 ? vec4(2., 2., 2., 1.) : p;
  vFria = f.z;
  vLado = aLado.y; vValor = mix(d.z, d.w, t); vHueca = mix(e.z, e.w, t); vRealce = f.y;
  // Un escalón solo se traza por el lado alto; el borde del sector, siempre
  vVer = poste ? mix(.25, .7, vHueca) : aQuien.y < 0. ? 1. : smoothstep(.01, .09, h - vecina) * .55 * (1. - vHueca);
  vVer *= 1. - f.x * .6;
}`;
const FRAGMENTO_TRAZO = `#version 300 es
precision highp float;
in float vLado; in float vValor; in float vHueca; in float vRealce; in float vVer; in float vFria;
uniform sampler2D uRampa;
uniform float uOpacidad;
uniform float uHalo;
uniform float uCercania;
uniform vec3 uLuz;
uniform vec3 uFrio;
uniform vec3 uNeutro;
out vec4 color;
void main() {
  vec3 c = mix(mix(mix(texture(uRampa, vec2(clamp(vValor, 0., 1.), .5)).rgb, uLuz, .42), uFrio, vFria), uNeutro, vHueca);
  float borde = 1. - abs(vLado);
  // De lejos una silueta chica junta muchos trazos: el halo se modera para que no se empaste
  float a = uHalo > .5 ? borde * borde * mix(.07, .20, uCercania) : smoothstep(0., .6, borde) * mix(.6, .85, uCercania);
  a *= vVer * uOpacidad * mix(.38, 1., vRealce);
  color = vec4(c * a, uHalo > .5 ? a * .2 : a);
}`;
const VERTICE_SUELO = `#version 300 es
precision highp float;
uniform mat4 uMatriz;
in vec2 aPos;
out vec2 vPos;
void main() { vPos = aPos; gl_Position = uMatriz * vec4(aPos, 0., 1.); }`;
// Línea de barrido de la pasada: una raya de luz sobre el suelo, en el frente que avanza de sur a norte
const FRAGMENTO_SUELO = `#version 300 es
precision highp float;
in vec2 vPos;
uniform vec4 uBarrido;       // y del frente, intensidad, centro x, medio ancho
uniform float uPaso;         // tamaño de la raya respecto a la de la Vía B
uniform vec3 uLuz;
out vec4 color;
void main() {
  float d = (vPos.y - uBarrido.x) / uPaso;
  float raya = exp(-abs(d) * 9.) * .85 + (d > 0. ? exp(-d * .55) * .16 : 0.);
  float lados = 1. - smoothstep(.45, 1., abs(vPos.x - uBarrido.z) / uBarrido.w);
  float a = raya * lados * uBarrido.y;
  color = vec4(uLuz * a, a * .1);
}`;

function programa(gl, v, f) {
  const p = gl.createProgram();
  for (const [tipo, codigo] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) {
    const s = gl.createShader(tipo);
    gl.shaderSource(s, codigo); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`Escena: ${gl.getShaderInfoLog(s)}`);
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`Escena: ${gl.getProgramInfoLog(p)}`);
  const u = {};
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); }
  return {p, u, a: n => gl.getAttribLocation(p, n)};
}

/* ── Matrices 4×4 por columnas, en doble precisión ─────────────── */

function multiplicar(a, b) {
  const r = new Float64Array(16);
  for (let c = 0; c < 4; c++) for (let f = 0; f < 4; f++) r[c * 4 + f] = a[f] * b[c * 4] + a[4 + f] * b[c * 4 + 1] + a[8 + f] * b[c * 4 + 2] + a[12 + f] * b[c * 4 + 3];
  return r;
}
function invertir(m) {
  const r = new Float64Array(16), i = new Float64Array(16);
  const [a, b, c, d, e, f, g, h, j, k, l, n, o, p, q, s] = m;
  i[0] = f * l * s - f * n * q - k * g * s + k * h * q + p * g * n - p * h * l;
  i[4] = -e * l * s + e * n * q + j * g * s - j * h * q - o * g * n + o * h * l;
  i[8] = e * k * s - e * n * p - j * f * s + j * h * p + o * f * n - o * h * k;
  i[12] = -e * k * q + e * l * p + j * f * q - j * g * p - o * f * l + o * g * k;
  i[1] = -b * l * s + b * n * q + k * c * s - k * d * q - p * c * n + p * d * l;
  i[5] = a * l * s - a * n * q - j * c * s + j * d * q + o * c * n - o * d * l;
  i[9] = -a * k * s + a * n * p + j * b * s - j * d * p - o * b * n + o * d * k;
  i[13] = a * k * q - a * l * p - j * b * q + j * c * p + o * b * l - o * c * k;
  i[2] = b * g * s - b * h * q - f * c * s + f * d * q + p * c * h - p * d * g;
  i[6] = -a * g * s + a * h * q + e * c * s - e * d * q - o * c * h + o * d * g;
  i[10] = a * f * s - a * h * p - e * b * s + e * d * p + o * b * h - o * d * f;
  i[14] = -a * f * q + a * g * p + e * b * q - e * c * p - o * b * g + o * c * f;
  i[3] = -b * g * n + b * h * l + f * c * n - f * d * l - k * c * h + k * d * g;
  i[7] = a * g * n - a * h * l - e * c * n + e * d * l + j * c * h - j * d * g;
  i[11] = -a * f * n + a * h * k + e * b * n - e * d * k - j * b * h + j * d * f;
  i[15] = a * f * l - a * g * k - e * b * l + e * c * k + j * b * g - j * c * f;
  const det = a * i[0] + b * i[4] + c * i[8] + d * i[12];
  for (let t = 0; t < 16; t++) r[t] = i[t] / det;
  return r;
}
const aplicar = (m, x, y, z) => { const w = m[3] * x + m[7] * y + m[11] * z + m[15]; return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w, (m[1] * x + m[5] * y + m[9] * z + m[13]) / w, (m[2] * x + m[6] * y + m[10] * z + m[14]) / w, w]; };

/* ── La capa ───────────────────────────────────────────────────── */

/* Opciones que dependen del zoom, como funciones (mapa) → número; sin ellas valen 1:
     alto    escala de las alturas       opaco    opacidad general (0: la capa no se dibuja)
     techo   opacidad de los techos      cerca    0: las piezas enteras se ven como símbolo; 1: en su tamaño real
   `alcance` es el tamaño de la escena en celdas y ajusta la raya de la pasada. */
export function crearEscena({id: idCapa = 'calor', grupos, rampa, luz = [1, .93, .80], frio = [.62, .83, .93], neutro = [.80, .85, .87],
  quieto = false, alPintar = null, alcance = 46, segun = {}}) {
  // Origen cerca del centro de los sectores: los números chicos no pierden precisión en la GPU
  const todos = grupos.filter(g => !g.referencia).flatMap(g => (g.geometria.type === 'MultiPolygon' ? g.geometria.coordinates.flat(2) : g.geometria.coordinates.flat(1)));
  const cx = todos.reduce((s, p) => s + p[0], 0) / todos.length, cy = todos.reduce((s, p) => s + p[1], 0) / todos.length;
  const [ox, oy] = aCeldas(cx, cy).map(Math.floor);
  const metros = LADO / (CIRCUNFERENCIA * Math.cos(cy * Math.PI / 180));   // celdas por metro, en horizontal y en alto
  const {piezas, techos, muros} = construir(grupos, [ox, oy]);
  const n = piezas.length;

  // Textura de datos: 4 filas de RGBA32F, una columna por pieza (ver COMUN)
  const datos = new Float32Array(n * 4 * 4);
  const F = (fila, k) => (fila * n + k) * 4;
  const js = piezas.map(p => p.j), jMin = Math.min(...js), jMax = Math.max(...js);
  piezas.forEach((p, k) => {
    datos[F(1, k)] = 1 - (p.j - jMin) / (jMax - jMin || 1) - .0001; datos[F(2, k) + 1] = 1;
    if (!grupos[p.grupo].entera) return;
    // Centro y diámetro del polígono más grande de la silueta
    const suyos = techos.filter(t => t[3] === k).flatMap(t => t.slice(0, 3)), e = [0, 1].map(q => suyos.map(v => v[q])).map(v => [Math.min(...v), Math.max(...v)]);
    datos.set([(e[0][0] + e[0][1]) / 2, (e[1][0] + e[1][1]) / 2, Math.max(e[0][1] - e[0][0], e[1][1] - e[1][0]), grupos[p.grupo].pxLejos || 0], F(3, k));
  });
  let sucia = true;

  let mapa = null, gl = null, caras, trazo, suelo, vCaras, vTrazo, vSuelo, texPiezas, texRampa, nTechos = 0, nMuros = 0, nBorde = 0, nTrazos = 0;
  let matriz = null, inversa = null;
  let pasada = 1, animacion = null, opacidad = 1, cortina = 0, metaCortina = 0, alto = 1, opaco = 1, pxCelda = 1, cerca = 1;
  const meta = new Float32Array(n).fill(1);   // realce al que tiende cada pieza

  // Piezas enteras y cuánto se agrandan ahora mismo (1: su tamaño real)
  const enteras = piezas.map((_, k) => k).filter(k => grupos[piezas[k].grupo].entera);
  const agranda = k => { const c = F(3, k), t = datos[c + 3] / (datos[c + 2] * pxCelda); return datos[c + 3] > 0 ? Math.max(1, t + (1 - t) * cerca) : 1; };

  // Vértices: primero los techos, luego los muros del borde (que también son la cortina) y al final los escalones
  function vertices() {
    const v = [];
    for (const [a, b, c, id] of techos) for (const p of [a, b, c]) v.push(p[0], p[1], id, -1, 1, 0, 0, 0);
    nTechos = v.length / 8;
    const muro = ({a, b, de, vecina}) => {
      const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = dy / l, ny = -dx / l;
      for (const [p, z] of [[a, 0], [b, 0], [b, 1], [a, 0], [b, 1], [a, 1]]) v.push(p[0], p[1], de, vecina, z, 1, nx, ny);
    };
    muros.filter(m => m.vecina < 0 && !m.soloTrazo).forEach(muro); nBorde = v.length / 8 - nTechos;
    muros.filter(m => m.vecina >= 0).forEach(muro); nMuros = v.length / 8 - nTechos;
    return new Float32Array(v);
  }

  const capa = {
    id: idCapa, type: 'custom', renderingMode: '3d',
    onAdd(m, contexto) {
      mapa = m; gl = contexto;
      caras = programa(gl, VERTICE_CARA, FRAGMENTO_CARA);
      trazo = programa(gl, VERTICE_TRAZO, FRAGMENTO_TRAZO);
      suelo = programa(gl, VERTICE_SUELO, FRAGMENTO_SUELO);
      const bufer = (tipo, contenido) => { const b = gl.createBuffer(); gl.bindBuffer(tipo, b); gl.bufferData(tipo, contenido, gl.STATIC_DRAW); return b; };
      const attr = (prog, nombre, tam, paso, desde, div = 0) => {
        const l = prog.a(nombre); if (l < 0) return;
        gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, tam, gl.FLOAT, false, paso * 4, desde * 4); gl.vertexAttribDivisor(l, div);
      };
      vCaras = gl.createVertexArray(); gl.bindVertexArray(vCaras);
      bufer(gl.ARRAY_BUFFER, vertices());
      attr(caras, 'aPos', 2, 8, 0); attr(caras, 'aInfo', 4, 8, 2); attr(caras, 'aNormal', 2, 8, 6);
      vTrazo = gl.createVertexArray(); gl.bindVertexArray(vTrazo);
      bufer(gl.ARRAY_BUFFER, new Float32Array([0, -1, 1, -1, 1, 1, 0, -1, 1, 1, 0, 1]));
      attr(trazo, 'aLado', 2, 2, 0);
      const tramos = new Float32Array(muros.flatMap(m => [m.a[0], m.a[1], m.b[0], m.b[1], m.de, m.vecina]));
      nTrazos = muros.length;
      bufer(gl.ARRAY_BUFFER, tramos);
      attr(trazo, 'aTramo', 4, 6, 0, 1); attr(trazo, 'aQuien', 2, 6, 4, 1);
      vSuelo = gl.createVertexArray(); gl.bindVertexArray(vSuelo);
      const L = alcance; bufer(gl.ARRAY_BUFFER, new Float32Array([-L, -L, L, -L, L, L, -L, -L, L, L, -L, L]));
      attr(suelo, 'aPos', 2, 2, 0);
      gl.bindVertexArray(null);
      const textura = () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
      texPiezas = textura();
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      texRampa = textura();
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      const tonos = new Uint8Array(256 * 4);
      for (let k = 0; k < 256; k++) tonos.set([...rampa(k / 255), 255], k * 4);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, tonos);
      gl.bindTexture(gl.TEXTURE_2D, null);
      sucia = true;
    },
    onRemove() { mapa = null; },
    render(contexto, args) {
      // De celdas relativas al origen a mercator (0 a 1): traslación y escala en doble precisión
      const S = 1 / LADO, T = new Float64Array([S, 0, 0, 0, 0, S, 0, 0, 0, 0, S, 0, ox * S, oy * S, 0, 1]);
      matriz = multiplicar(args.defaultProjectionData.mainMatrix, T); inversa = null;
      alto = segun.alto ? segun.alto(mapa) : 1; opaco = segun.opaco ? segun.opaco(mapa) : 1;
      pxCelda = 512 * 2 ** mapa.getZoom() / LADO; cerca = segun.cerca ? segun.cerca(mapa) : 1;
      avanzar();
      if (opaco > .004) pintar();
      if (alPintar) alPintar();
    }
  };

  function avanzar() {
    const ahora = performance.now();
    if (animacion) {
      if (!animacion.inicio) animacion.inicio = ahora;
      pasada = Math.min(1, (ahora - animacion.inicio) / animacion.dura);
      if (pasada >= 1) { const fin = animacion.fin; animacion = null; asentar(); fin(); }
      mapa.triggerRepaint();
    }
    // El realce y la cortina se acercan a su meta con un suavizado por cuadro
    let falta = false;
    const paso = quieto ? 1 : .16;
    for (let k = 0; k < n; k++) {
      const i = F(2, k) + 1, d = meta[k] - datos[i];
      if (Math.abs(d) > .004) { datos[i] += d * paso; falta = sucia = true; } else if (d) { datos[i] = meta[k]; sucia = true; }
    }
    const dc = metaCortina - cortina;
    if (Math.abs(dc) > .004) { cortina += dc * paso; falta = true; } else cortina = metaCortina;
    if (falta) mapa.triggerRepaint();
  }

  // La pasada terminó: lo de ahora pasa a ser el punto de partida de la siguiente
  function asentar() {
    for (let k = 0; k < n; k++) { const a = F(0, k), b = F(1, k); datos[a] = datos[a + 1]; datos[a + 2] = datos[a + 3]; datos[b + 2] = datos[b + 3]; }
    sucia = true;
  }

  function pintar() {
    const lienzo = gl.canvas, M = new Float32Array(matriz);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texPiezas);
    if (sucia) { gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, n, 4, 0, gl.RGBA, gl.FLOAT, datos); sucia = false; }
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, texRampa);
    const usar = prog => {
      gl.useProgram(prog.p); gl.uniformMatrix4fv(prog.u.uMatriz, false, M);
      if (prog.u.uPiezas) gl.uniform1i(prog.u.uPiezas, 0);
      if (prog.u.uRampa) gl.uniform1i(prog.u.uRampa, 1);
      if (prog.u.uPasada) gl.uniform1f(prog.u.uPasada, pasada);
      if (prog.u.uOpacidad) gl.uniform1f(prog.u.uOpacidad, opacidad * opaco);
      if (prog.u.uAlto) gl.uniform1f(prog.u.uAlto, alto);
      if (prog.u.uSimbolo) gl.uniform2f(prog.u.uSimbolo, pxCelda, cerca);
      if (prog.u.uCercania) gl.uniform1f(prog.u.uCercania, cerca);
      if (prog.u.uTecho) gl.uniform1f(prog.u.uTecho, segun.techo ? segun.techo(mapa) : 1);
      if (prog.u.uTrama) gl.uniform1f(prog.u.uTrama, 5 * 46 / alcance);
      if (prog.u.uLuz) gl.uniform3fv(prog.u.uLuz, luz);
      if (prog.u.uFrio) gl.uniform3fv(prog.u.uFrio, frio);
      if (prog.u.uNeutro) gl.uniform3fv(prog.u.uNeutro, neutro);
    };
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.STENCIL_TEST);

    if (animacion && !quieto) {
      usar(suelo); gl.bindVertexArray(vSuelo); gl.depthMask(false);
      const y = (jMax + 1 - oy) - pasada * (jMax + 1 - jMin) * 1.12, fuerza = Math.sin(Math.PI * Math.min(1, pasada * 1.02));
      gl.uniform4f(suelo.u.uBarrido, y, fuerza, 0, alcance * .65); gl.uniform1f(suelo.u.uPaso, alcance / 46);
      gl.disable(gl.CULL_FACE); gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    // Primero solo la profundidad de los llenos: así cada píxel pinta una sola cara y el orden no importa al girar.
    // Los huecos van después y dejan ver lo que tienen detrás
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.frontFace(gl.CW);   // en mercator el norte va hacia abajo: el giro se invierte
    usar(caras); gl.bindVertexArray(vCaras); gl.uniform1f(caras.u.uCortina, 0);
    gl.uniform1f(caras.u.uPase, 0);
    gl.colorMask(false, false, false, false); gl.depthMask(true);
    dibujarCaras();
    gl.colorMask(true, true, true, true); gl.depthMask(false);
    dibujarCaras();
    gl.uniform1f(caras.u.uPase, 1);
    dibujarCaras();

    gl.disable(gl.CULL_FACE);
    usar(trazo); gl.bindVertexArray(vTrazo);
    gl.uniform2f(trazo.u.uPantalla, lienzo.width / 2, lienzo.height / 2);
    const dpr = Math.min(2, lienzo.width / (lienzo.clientWidth || lienzo.width));
    for (const [halo, grosor] of [[1, 5], [0, .85]]) {
      gl.uniform1f(trazo.u.uHalo, halo); gl.uniform1f(trazo.u.uGrosor, grosor * dpr);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, nTrazos);
    }

    if (cortina > .02) {
      usar(caras); gl.bindVertexArray(vCaras); gl.uniform1f(caras.u.uCortina, cortina); gl.uniform1f(caras.u.uPase, 2);
      gl.drawArrays(gl.TRIANGLES, nTechos, nBorde);
    }
    gl.bindVertexArray(null); gl.depthMask(true); gl.activeTexture(gl.TEXTURE0);
  }
  function dibujarCaras() {
    gl.disable(gl.CULL_FACE); gl.drawArrays(gl.TRIANGLES, 0, nTechos);
    gl.enable(gl.CULL_FACE); gl.drawArrays(gl.TRIANGLES, nTechos, nMuros);
  }

  const repintar = () => mapa?.triggerRepaint();

  return {
    capa, piezas, ox, oy, metros,

    /** Pone un valor a cada pieza. fn(pieza, k) → {valor 0-1 (color), altura en celdas, hueca, fria, sinDato}. */
    poner(fn, {pasada: con = true, dura = 1500} = {}) {
      // Si una pasada seguía en curso, se congela donde va y desde ahí sale la nueva
      if (animacion) { congelar(); const fin = animacion.fin; animacion = null; fin(); }
      piezas.forEach((p, k) => {
        const r = fn(p, k), a = F(0, k), b = F(1, k);
        datos[a + 1] = r.altura; datos[a + 3] = r.valor; datos[b + 3] = r.hueca ? 1 : 0; datos[F(2, k)] = r.sinDato ? 1 : 0; datos[F(2, k) + 2] = r.fria ? 1 : 0;
      });
      sucia = true;
      if (!con || quieto || !mapa) { pasada = 1; asentar(); repintar(); return Promise.resolve(); }
      pasada = 0;
      return new Promise(fin => { animacion = {inicio: 0, dura, fin}; repintar(); });
    },

    /** Resalta un grupo (o ninguno), atenúa los demás y levanta la cortina de luz sobre su borde. */
    elegir(grupo, {atenuar = .12, cortina: luzDelBorde = 2.1} = {}) {
      piezas.forEach((p, k) => { meta[k] = grupo == null || p.grupo === grupo ? 1 : atenuar; });
      metaCortina = grupo == null ? 0 : luzDelBorde;
      repintar();
    },
    /** Realce suave de un grupo bajo el cursor, sin cortina. Con uno elegido no cambia nada. */
    encima(grupo, elegido) {
      if (elegido != null) return;
      piezas.forEach((p, k) => { meta[k] = grupo == null || p.grupo === grupo ? 1 : .55; });
      repintar();
    },
    opacidad(v) { opacidad = v; repintar(); },
    /** Muestra u oculta los grupos que cumplan la condición. */
    mostrar(cuales, si) {
      piezas.forEach((p, k) => { if (cuales(grupos[p.grupo])) datos[F(2, k) + 3] = si ? 0 : 1; });
      sucia = true; repintar();
    },
    enPasada: () => !!animacion,
    repintar,
    /** Centro de una pieza entera, en celdas relativas. */
    centro: k => [datos[F(3, k)], datos[F(3, k) + 1]],
    /** Pieza que contiene un punto del suelo (celdas relativas), o -1. */
    piezaEn: (x, y) => buscar(x, y),

    /** Altura actual de una pieza, en celdas de pantalla (con la pasada en curso y la escala del zoom). */
    altura(k) {
      const a = F(0, k), t0 = Math.min(1, Math.max(0, (pasada * 1.34 - datos[F(1, k)]) / .34)), t = t0 * t0 * (3 - 2 * t0);
      return (datos[a] + (datos[a + 1] - datos[a]) * t) * alto;
    },
    /** De celdas relativas y altura a píxeles de la pantalla (CSS). null si queda detrás de la cámara. */
    proyectar(x, y, z) {
      if (!matriz || !gl) return null;
      const [px, py, , w] = aplicar(matriz, x, y, z), c = gl.canvas;
      return w > 0 ? [(px + 1) / 2 * c.clientWidth, (1 - py) / 2 * c.clientHeight] : null;
    },
    /** Qué pieza está bajo un punto de la pantalla: recorre el rayo de la cámara desde arriba hasta el suelo. */
    tocar(px, py) {
      if (!matriz || !gl) return null;
      inversa = inversa || invertir(matriz);
      const c = gl.canvas, X = px / c.clientWidth * 2 - 1, Y = 1 - py / c.clientHeight * 2;
      const a = aplicar(inversa, X, Y, -1), b = aplicar(inversa, X, Y, .9);
      if (Math.abs(a[2] - b[2]) < 1e-12) return null;
      const en = z => { const t = (z - a[2]) / (b[2] - a[2]); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
      const suelo = en(0);
      const cima = Math.max(.02, ...piezas.map((_, k) => this.altura(k))), pasos = 56;
      for (let s = 0; s <= pasos; s++) {
        const z = cima * (1 - s / pasos), [x, y] = en(z), k = buscar(x, y);
        if (k >= 0 && !datos[F(2, k) + 3] && this.altura(k) >= z - 1e-6) return {pieza: k, x, y, suelo};
      }
      return {pieza: -1, x: suelo[0], y: suelo[1], suelo};
    }
  };

  function congelar() {
    for (let k = 0; k < n; k++) {
      const a = F(0, k), b = F(1, k), t0 = Math.min(1, Math.max(0, (pasada * 1.34 - datos[b]) / .34)), t = t0 * t0 * (3 - 2 * t0);
      datos[a] += (datos[a + 1] - datos[a]) * t; datos[a + 2] += (datos[a + 3] - datos[a + 2]) * t; datos[b + 2] += (datos[b + 3] - datos[b + 2]) * t;
    }
  }

  // Pieza que contiene el punto (celdas relativas), o -1
  function buscar(x, y) {
    const i = Math.floor(x) + ox, j = Math.floor(y) + oy;
    for (const k of porCelda().get(`${i},${j}`) || []) if (dentroDeGrupo(piezas[k].grupo, x, y)) return k;
    // Una pieza entera puede estar agrandada: el punto se lleva a su tamaño real antes de buscarlo
    return enteras.find(k => { const c = F(3, k), f = agranda(k); return dentroDeGrupo(piezas[k].grupo, datos[c] + (x - datos[c]) / f, datos[c + 1] + (y - datos[c + 1]) / f); }) ?? -1;
  }
  function porCelda() {
    if (!porCelda.m) { porCelda.m = new Map(); piezas.forEach((p, k) => { if (grupos[p.grupo].entera) return; const c = `${p.i},${p.j}`; if (!porCelda.m.has(c)) porCelda.m.set(c, []); porCelda.m.get(c).push(k); }); }
    return porCelda.m;
  }
  function dentroDeGrupo(g, x, y) {
    if (!dentroDeGrupo.anillos) dentroDeGrupo.anillos = grupos.map(({geometria}) => (geometria.type === 'MultiPolygon' ? geometria.coordinates : [geometria.coordinates])
      .map(([e]) => e.map(([lon, lat]) => { const [cx2, cy2] = aCeldas(lon, lat); return [cx2 - ox, cy2 - oy]; })));
    return dentroDeGrupo.anillos[g].some(r => {
      let d = false;
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) d = !d;
      return d;
    });
  }
}
