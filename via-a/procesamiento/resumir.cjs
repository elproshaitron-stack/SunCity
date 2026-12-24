/*
 * Resume el cambio por década de las ciudades del norte: node via-a/procesamiento/resumir.cjs
 *
 * Usa el mismo cálculo que corre en la página (via-a/js/tendencia.js y power.js) sobre las copias de NASA POWER de
 * via-a/datos/, así que cada cifra del mapa es idéntica a la que sale al abrir esa ciudad. Sin esto, comparar 22
 * ciudades obligaría a bajar un megabyte de series.
 *
 * Escribe via-a/datos/norte.json: por ciudad y variable, 13 temporadas (0 = año completo, 1 a 12 = cada mes) con
 * [cambio por década, límite inferior, límite superior, p de Mann-Kendall, años, dirección]. La dirección es el signo del
 * estadístico S de Mann-Kendall: dice hacia dónde va la tendencia aunque la pendiente sea 0.00, como pasa con la lluvia de
 * los meses secos. Van diez dígitos, los mismos con los que compartido/piezas.js redondea: así la tabla y el panel, que
 * calcula con la serie completa, siempre muestran la misma cifra.
 */
const fs = require("fs"), path = require("path");
const RAIZ = path.resolve(__dirname, ".."), DATOS = path.join(RAIZ, "datos");
const Tendencia = require(path.join(RAIZ, "js", "tendencia.js")), Power = require(path.join(RAIZ, "js", "power.js"));

const leer = (n) => JSON.parse(fs.readFileSync(path.join(DATOS, n), "utf8"));
const redondear = (v) => (Number.isFinite(v) ? Number(v.toPrecision(10)) : null);
const { ciudades } = leer("ciudades.json");

const resultados = {};
for (const c of ciudades) {
  const datos = leer(c.id + ".json"), porVariable = {};
  for (const variable of Object.keys(Power.VARIABLES)) {
    porVariable[variable] = Array.from({ length: 13 }, (_, mes) => {
      const s = Power.serie(datos, variable, mes), r = Tendencia.tendencia(s.anios, s.valores);
      return [redondear(r.pendiente_c_decada), redondear(r.ic95_inf), redondear(r.ic95_sup), redondear(r.p), r.n_anios, Math.sign(r.s) || 0];
    });
  }
  resultados[c.id] = porVariable;
}
const versiones = [...new Set(ciudades.map((c) => leer(c.id + ".json").header.api.version))].sort();
const salida = {
  que_es: "Cambio por década de cada ciudad, variable y temporada; el mismo cálculo que hace la página",
  columnas: ["cambio_por_decada", "ic95_inf", "ic95_sup", "p_mann_kendall", "anios", "direccion"],
  temporadas: "0 = año completo (llave 13 de POWER), 1 a 12 = ese mes de cada año",
  periodo: [Power.INICIO, Power.FIN], fuente: "NASA POWER, API mensual " + versiones.join(" y ") + " (MERRA-2)",
  resultados,
};
const texto = JSON.stringify(salida);
fs.writeFileSync(path.join(DATOS, "norte.json"), texto);
console.log(ciudades.length + " ciudades en norte.json, " + Math.round(texto.length / 1024) + " KB");
