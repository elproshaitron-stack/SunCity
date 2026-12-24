// Ayudas comunes: la red externa queda cerrada para que ninguna prueba dependa de internet.
// NASA POWER responde con la serie guardada de Hermosillo (via-a/datos/hermosillo.json);
// NASA GIBS se bloquea. MapLibre, las fuentes y los fondos de la escena son del propio sitio.
const base = require('@playwright/test');
const fs = require('fs');
const path = require('path');

const RAIZ = path.resolve(__dirname, '..', '..');
const SERIE_POWER = fs.readFileSync(path.join(RAIZ, 'via-a', 'datos', 'hermosillo.json'));
const LOCALES = new Set(['127.0.0.1', 'localhost', '[::1]']);

// Los datos mandan: el sector de las pruebas y los productos salen de los archivos del sitio
const leerJSON = (ruta) => JSON.parse(fs.readFileSync(path.join(RAIZ, ruta), 'utf8'));
const SECTOR = leerJSON('via-b/datos/reales/sectores.geojson').features.find((f) => f.properties.tipo === 'sector').properties.id;

/* La escena 3D se enciende sola en pantallas anchas. En las angostas la página abre con su fotografía y la enciende
   un botón, o elegir algo que la fotografía no muestra (compartido/vista.js, diferir). */
const angosta = (page) => page.viewportSize().width < 900;
const botonEscena = (page) => page.getByRole('button', { name: 'Explorar en 3D' });
// Encendida: el lienzo o, en un equipo sin WebGL, el aviso que dice cómo seguir
const escena = (page) => page.getByRole('region', { name: /^(Mapa para elegir un punto|Escena de Hermosillo)/ })
  .or(page.getByText(/necesita WebGL/));

const test = base.test.extend({
  context: async ({ context }, usar) => {
    await context.route('**/*', (ruta) => {
      const url = new URL(ruta.request().url());
      if (LOCALES.has(url.hostname)) return ruta.continue();
      if (url.hostname === 'power.larc.nasa.gov') {
        return ruta.fulfill({
          status: 200, contentType: 'application/json', body: SERIE_POWER,
          headers: { 'access-control-allow-origin': '*' },
        });
      }
      return ruta.abort('blockedbyclient');
    });
    await usar(context);
  },
});

// Crear la escena sin tarjeta gráfica, como en la integración continua, toma varios segundos
const CON_ESCENA = { timeout: 25_000 };

module.exports = { test, expect: base.expect, RAIZ, SECTOR, leerJSON, angosta, botonEscena, escena, CON_ESCENA };
