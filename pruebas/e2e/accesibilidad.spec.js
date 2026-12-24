const { test, expect, SECTOR, angosta, botonEscena, escena } = require('./ayuda');
const AxeBuilder = require('@axe-core/playwright').default;

const ETIQUETAS_WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa', 'best-practice'];

// Cada ruta con la señal de que ya terminó de dibujarse
const RUTAS = [
  { nombre: 'portada', url: '/', listo: (p) => p.getByRole('link', { name: 'Abrir Región' }) },
  // La gráfica compartida llega como módulo y vuelve a dibujar el veredicto: se espera a que esté
  { nombre: 'vía A', url: '/via-a/', listo: (p) => p.getByRole('article').getByRole('button', { name: 'Ver datos en tabla' }) },
  { nombre: 'vía A con error de descarga', url: '/via-a/#lat=10.00&lon=10.00&var=T2M&mes=0', sinPower: true,
    listo: (p) => p.getByRole('button', { name: 'Reintentar descarga' }) },
  { nombre: 'vía B', url: '/via-b/', listo: (p) => p.getByRole('combobox', { name: 'Explorar un sector' }).and(p.locator(':enabled')) },
  { nombre: 'vía B con expediente', url: `/via-b/?sector=${SECTOR}`, listo: (p) => p.getByRole('dialog') },
  { nombre: 'vía A con la escena encendida', url: '/via-a/', encender: true, listo: escena },
  { nombre: 'vía B con la escena encendida', url: '/via-b/', encender: true, listo: escena },
  { nombre: 'vía A en otra ciudad, con lluvia', url: '/via-a/#lat=25.66&lon=-100.31&var=PRECTOTCORR&mes=7',
    listo: (p) => p.getByRole('article').getByRole('button', { name: 'Ver datos en tabla' }) },
  { nombre: 'vía B en una semana, sin NASA GIBS', url: '/via-b/?anio=2019&periodo=2019-06-02',
    listo: (p) => p.getByText(/No se pudo leer la temperatura de NASA GIBS/) },
  { nombre: 'método', url: '/metodo/', listo: (p) => p.getByRole('heading', { level: 1, name: 'Método' }) },
  { nombre: '404', url: '/no-existe.html', listo: (p) => p.getByRole('heading', { level: 1, name: 'Esta página no existe' }) },
  { nombre: 'catálogo', url: '/compartido/catalogo.html', listo: (p) => p.getByRole('heading', { level: 2, name: /Íconos/ }) },
];

function resumen(infracciones) {
  return infracciones.map((v) => `${v.impact} · ${v.id}: ${v.help} (${v.nodes.length}) → ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`);
}

for (const ruta of RUTAS) {
  test(`axe: ${ruta.nombre}`, async ({ page }, info) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    if (ruta.sinPower) await page.route('https://power.larc.nasa.gov/**', (r) => r.abort('connectionrefused'));
    await page.goto(ruta.url);
    if (ruta.encender) {
      test.setTimeout(90_000);
      if (angosta(page)) await botonEscena(page).click();
    }
    await expect(ruta.listo(page)).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    // Un cuadro más para que termine cualquier redibujo pendiente
    await page.evaluate(() => new Promise((listo) => requestAnimationFrame(() => requestAnimationFrame(listo))));

    const { violations } = await new AxeBuilder({ page }).withTags(ETIQUETAS_WCAG).analyze();
    await info.attach('axe.json', { body: JSON.stringify(violations, null, 2), contentType: 'application/json' });

    expect(resumen(violations), `Infracciones en ${ruta.url}`).toEqual([]);
  });
}
