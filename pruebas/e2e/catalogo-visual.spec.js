// C6: capturas de referencia del catálogo, una por sección y por tema.
// Cualquier cambio visual que no venga con capturas nuevas rompe la prueba.
// Las capturas de referencia se generan en la imagen de Docker de Playwright (ver README.md):
// así coinciden píxel a píxel con la integración continua.
const fs = require('fs');
const path = require('path');
const { test, expect, RAIZ } = require('./ayuda');

// Las secciones y los temas salen del propio catálogo: una plantilla o un tema nuevos piden sus capturas
const leer = (archivo) => fs.readFileSync(path.join(RAIZ, 'compartido', archivo), 'utf8');
const SECCIONES = [...leer('catalogo.html').matchAll(/<template data-id="([\w-]+)"/g)].map((m) => m[1]);
const TEMAS = [...leer('catalogo.js').matchAll(/\["tema-(\w+)", "/g)].map((m) => m[1]);

test.describe('Catálogo @visual', () => {
  test.skip(process.platform !== 'linux' && !process.env.E2E_VISUAL_LOCAL,
    'Las capturas de referencia son de Linux: corre `npm run visual` (ver README.md).');

  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/compartido/catalogo.html');
    // Muestrario de íconos (se arma con fetch) y fuentes listas
    await expect(page.locator('#icono .cat-icono').first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
  });

  test('hay secciones y temas que comparar', () => {
    expect(SECCIONES.length).toBeGreaterThan(10);
    expect(TEMAS).toEqual(expect.arrayContaining(['papel', 'noche', 'termico']));
  });

  for (const id of SECCIONES) {
    for (const tema of TEMAS) {
      test(`${id} · ${tema}`, async ({ page }) => {
        // Sola en la página: su captura no se mueve un píxel porque otra sección haya cambiado de alto
        await page.evaluate((sola) => document.querySelectorAll('section.cat-sec').forEach((s) => { s.hidden = s.id !== sola; }), id);
        const caja = page.locator(`section#${id} .cat-tema.tema-${tema}`);
        await caja.scrollIntoViewIfNeeded();
        await expect(caja).toHaveScreenshot(`${id}-${tema}.png`);
      });
    }
  }
});
