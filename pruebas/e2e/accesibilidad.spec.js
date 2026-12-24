const { test, expect, SECTOR, angosta, botonEscena, escena, CON_ESCENA } = require('./ayuda');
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

/* Lo que axe no ve: que cada parada del tabulador esté a la vista y nada la tape (WCAG 2.4.7 y 2.4.11), y que del final de
   la página se pueda salir (2.1.2). Devuelve nada cuando el foco ya salió. */
function parada() {
  const e = document.activeElement;
  if (!e || e === document.body) return null;
  const pieza = e.closest('label') || e;
  const r = pieza.getBoundingClientRect();
  let [x0, y0, x1, y1] = [Math.max(0, r.left), Math.max(0, r.top), Math.min(innerWidth, r.right), Math.min(innerHeight, r.bottom)];
  for (let a = pieza.parentElement; a && a !== document.body; a = a.parentElement) {
    if (getComputedStyle(a).overflowX === 'visible') continue;
    const c = a.getBoundingClientRect();
    [x0, y0, x1, y1] = [Math.max(x0, c.left), Math.max(y0, c.top), Math.min(x1, c.right), Math.min(y1, c.bottom)];
  }
  const nombre = `${e.tagName.toLowerCase()} "${(e.getAttribute('aria-label') || pieza.textContent).replace(/\s+/g, ' ').trim().slice(0, 40)}"`;
  // Lo más grande que la ventana (el mapa, una gráfica) basta con que la llene
  const ancho = (x1 - x0) / Math.min(r.width, innerWidth);
  const alto = (y1 - y0) / Math.min(r.height, innerHeight);
  if (!(ancho > .9 && alto > .9)) return { nombre, problema: `a la vista ${Math.round(Math.max(0, ancho) * 100)} % a lo ancho y ${Math.round(Math.max(0, alto) * 100)} % a lo alto` };
  const encima = document.elementFromPoint((x0 + x1) / 2, (y0 + y1) / 2);
  const libre = e.tagName === 'CANVAS' || pieza.contains(encima) || (encima && encima.contains(pieza));
  return { nombre, problema: libre ? null : `tapado por ${encima.tagName.toLowerCase()}.${encima.getAttribute('class')}` };
}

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
    await expect(ruta.listo(page)).toBeVisible(CON_ESCENA);
    await page.evaluate(() => document.fonts.ready);
    // Un cuadro más para que termine cualquier redibujo pendiente
    await page.evaluate(() => new Promise((listo) => requestAnimationFrame(() => requestAnimationFrame(listo))));

    const { violations } = await new AxeBuilder({ page }).withTags(ETIQUETAS_WCAG).analyze();
    await info.attach('axe.json', { body: JSON.stringify(violations, null, 2), contentType: 'application/json' });

    expect(resumen(violations), `Infracciones en ${ruta.url}`).toEqual([]);
  });
}

for (const ruta of RUTAS.filter((r) => ['portada', 'vía A', 'vía B', 'vía B con expediente', 'método'].includes(r.nombre))) {
  test(`teclado: ${ruta.nombre}`, async ({ page }) => {
    test.setTimeout(90_000);   // más de cincuenta paradas, con la escena encendida
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(ruta.url);
    await expect(ruta.listo(page)).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const problemas = [];
    let paradas = 0;
    for (; paradas < 150; paradas++) {
      await page.keyboard.press('Tab');
      const p = await page.evaluate(parada);
      if (!p) break;
      if (p.problema) problemas.push(`${p.nombre}: ${p.problema}`);
    }
    expect(problemas, `Paradas escondidas en ${ruta.url}`).toEqual([]);
    expect(paradas).toBeGreaterThan(8);
    expect(paradas, 'El foco no sale de la página').toBeLessThan(150);
  });
}
