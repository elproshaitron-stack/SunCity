// C5: flujos de punta a punta. Usa roles y textos visibles, no clases ni ids de maquetación,
// para que sobrevivan a los cambios de interfaz de cada vía.
const { test, expect, SECTOR, leerJSON, angosta, botonEscena, escena, CON_ESCENA } = require('./ayuda');

const veredicto = (page) => page.getByRole('article').filter({ hasText: 'Cambio por década' });

test.describe('Portada', () => {
  test('carga y enlaza a las dos vías', async ({ page, request }) => {
    const respuesta = await page.goto('/');
    expect(respuesta.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    for (const [nombre, destino] of [['Abrir Región', /via-a\/$/], ['Abrir Hermosillo', /via-b\/$/]]) {
      const enlace = page.getByRole('link', { name: nombre });
      await expect(enlace).toBeVisible();
      const href = await enlace.getAttribute('href');
      expect(href).toMatch(destino);
      expect((await request.get(new URL(href, page.url()).href)).status()).toBe(200);
    }
    await page.getByRole('link', { name: 'Abrir Región' }).click();
    await expect(page).toHaveURL(/\/via-a\//);
    await expect(page.getByRole('heading', { level: 1, name: /Qué cambia en mi región/ })).toBeVisible();
  });
});

test.describe('Vía A', () => {
  test('ciudad, variable y mes dan un veredicto; Atrás vuelve a la consulta anterior', async ({ page }) => {
    await page.goto('/via-a/');
    await expect(veredicto(page)).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: 'Hermosillo' }))
      .toHaveText(/^(Significativo|Sin evidencia suficiente todavía)\./);

    const mexicali = page.getByRole('button', { name: 'Mexicali, Baja California' });
    await mexicali.click();
    await expect(mexicali).toHaveAttribute('aria-pressed', 'true');
    await expect(veredicto(page)).toContainText('Mexicali, Baja California');

    await page.getByRole('radio', { name: 'Máxima del aire' }).check();
    await expect(veredicto(page)).toContainText('la temperatura máxima del año');

    await page.getByRole('radio', { name: 'Solo julio de cada año' }).check();
    await expect(veredicto(page)).toContainText('la temperatura máxima de julio');
    await expect(veredicto(page).getByRole('heading', { level: 2 })).toHaveText(/por década|sin cambio/i);
    await expect(page).toHaveURL(/var=T2M_MAX&mes=7$/);

    await page.goBack();
    await expect(page).toHaveURL(/var=T2M_MAX&mes=0$/);
    await expect(page.getByRole('radio', { name: 'Año completo' })).toBeChecked();
    await expect(veredicto(page)).toContainText('la temperatura máxima del año');

    await page.goBack();
    await expect(page).toHaveURL(/var=T2M&mes=0$/);
    await expect(page.getByRole('radio', { name: 'Media del aire' })).toBeChecked();
    await expect(veredicto(page)).toContainText('Mexicali, Baja California');
  });

  test('coordenadas fuera de rango: el error sale junto al campo', async ({ page }) => {
    await page.goto('/via-a/');
    await expect(veredicto(page)).toBeVisible();
    const lat = page.getByRole('spinbutton', { name: 'Latitud' });
    const lon = page.getByRole('spinbutton', { name: 'Longitud' });
    await lat.fill('95');
    await lon.fill('10');
    await page.getByRole('button', { name: 'Usar este punto' }).click();
    await expect(lat).toHaveAttribute('aria-invalid', 'true');
    await expect(lat).toHaveAccessibleDescription(/Escribe una latitud entre −90 y 90/);
    await expect(page.getByText('Escribe una latitud entre −90 y 90.')).toBeVisible();
    await expect(lat).toBeFocused();
    await expect(lon).not.toHaveAttribute('aria-invalid', 'true');

    // Al corregirlo, el error se va
    await lat.fill('29.07');
    await lon.fill('-110.97');
    await page.getByRole('button', { name: 'Usar este punto' }).click();
    await expect(lat).not.toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByText('Escribe una latitud entre −90 y 90.')).toBeHidden();
  });

  test.describe('con NASA POWER bloqueado', () => {
    test.beforeEach(async ({ page }) => {
      await page.route('https://power.larc.nasa.gov/**', (ruta) => ruta.abort('connectionrefused'));
    });

    test('Hermosillo usa la copia guardada y lo avisa', async ({ page }) => {
      await page.goto('/via-a/');
      await expect(page.getByText('Sin respuesta de NASA POWER')).toBeVisible();
      await expect(page.getByText(/Se muestra la copia guardada de Hermosillo/)).toBeVisible();
      await expect(page.getByRole('button', { name: 'Intentar en vivo' })).toBeVisible();
      await expect(veredicto(page)).toBeVisible();
    });

    test('otro punto muestra el error con "Reintentar descarga"', async ({ page }) => {
      await page.goto('/via-a/#lat=10.00&lon=10.00&var=T2M&mes=0');
      const alerta = page.getByRole('alert').filter({ hasText: 'No se pudo descargar la serie' });
      await expect(alerta).toBeVisible();
      const reintentar = alerta.getByRole('button', { name: 'Reintentar descarga' });
      await expect(reintentar).toBeFocused();
      await expect(veredicto(page)).toBeHidden();

      // Con la red de vuelta, reintentar trae el veredicto
      await page.unroute('https://power.larc.nasa.gov/**');
      await reintentar.click();
      await expect(veredicto(page)).toBeVisible();
      await expect(alerta).toBeHidden();
    });
  });
});

test.describe('Vía B', () => {
  const selector = (page) => page.getByRole('combobox', { name: 'Explorar un sector' });

  test('el selector abre el expediente y Escape lo cierra', async ({ page }) => {
    await page.goto('/via-b/');
    await expect(selector(page)).toBeEnabled();
    const opcion = selector(page).locator('option').nth(1);
    const valor = await opcion.getAttribute('value');
    const nombre = (await opcion.textContent()).trim();
    await selector(page).selectOption(valor);

    const expediente = page.getByRole('dialog', { name: nombre });
    await expect(expediente).toBeVisible();
    await expect(expediente.getByRole('heading', { level: 2, name: nombre })).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(expediente).toBeHidden();
    await expect(selector(page)).toBeFocused();
    await expect(selector(page)).toHaveValue('');
  });

  test('?sector= abre el expediente directo', async ({ page }) => {
    await page.goto(`/via-b/?sector=${SECTOR}`);
    const expediente = page.getByRole('dialog');
    await expect(expediente).toBeVisible();
    await expect(selector(page)).toHaveValue(SECTOR);
    const nombre = (await selector(page).locator(`option[value="${SECTOR}"]`).textContent()).trim();
    await expect(expediente.getByRole('heading', { level: 2 })).toHaveText(nombre);
  });

  test('la tabla de sectores se ordena a cualquier tamaño', async ({ page }) => {
    await page.goto('/via-b/');
    const boton = page.getByRole('button', { name: 'Superficie' });
    // Las celdas, por CSS: con dos consultas seguidas por rol en la misma región, el Firefox de Playwright 1.65 se cae
    const celdas = page.locator('#tabla-sectores [data-etiqueta="Superficie"]');
    const areas = async () => (await celdas.allTextContents()).map(parseFloat);
    await boton.click();   // puede ser antes de que lleguen las filas: también deben quedar en orden
    await expect(celdas.first()).toBeVisible();
    const subiendo = await areas();
    expect(subiendo.length).toBeGreaterThan(1);
    expect(subiendo).toEqual([...subiendo].sort((a, b) => a - b));
    await boton.click();
    expect(await areas()).toEqual([...subiendo].reverse());
  });

  test('sin NASA GIBS, la semana lo dice y el cambio por década sigue', async ({ page }) => {
    await page.goto('/via-b/');
    await page.getByRole('radio', { name: 'Una semana' }).check();
    const aviso = page.getByText(/No se pudo leer la temperatura de NASA GIBS en la semana del/);
    await expect(aviso).toBeVisible(CON_ESCENA);
    await expect(aviso.getByRole('button', { name: 'Reintentar' })).toBeVisible();
    await expect(page).toHaveURL(/periodo=\d{4}-\d\d-\d\d/);
    await page.getByRole('radio', { name: 'Cambio por década' }).check();
    await expect(aviso).toBeHidden();
    await expect(selector(page)).toBeEnabled();
  });
});

test.describe('Escena 3D', () => {
  for (const [via, ruta] of [['Vía A', '/via-a/'], ['Vía B', '/via-b/']]) {
    test(`${via}: en pantallas angostas se enciende a pedido; en anchas, al abrir`, async ({ page }) => {
      const pedidos = [];
      page.on('request', (s) => { if (s.url().endsWith('/maplibre-gl.js')) pedidos.push(s.url()); });
      await page.goto(ruta);
      if (angosta(page)) {
        await expect(botonEscena(page)).toBeVisible();
        await page.waitForLoadState('networkidle');
        expect(pedidos).toEqual([]);
        await botonEscena(page).click();
      }
      await expect(escena(page)).toBeVisible(CON_ESCENA);
      await expect(botonEscena(page)).toBeHidden(CON_ESCENA);
    });
  }

  test('si no se puede descargar, se avisa, los resultados siguen y se puede reintentar', async ({ page }) => {
    await page.route('**/maplibre-gl.js', (ruta) => ruta.abort());
    await page.goto('/via-a/');
    if (angosta(page)) await botonEscena(page).click();
    const aviso = page.getByRole('status').filter({ hasText: 'No se pudo cargar la escena 3D' });
    await expect(aviso).toBeVisible();
    await expect(veredicto(page)).toBeVisible();

    await page.unroute('**/maplibre-gl.js');
    await botonEscena(page).click();
    await expect(escena(page)).toBeVisible(CON_ESCENA);
    await expect(aviso).toBeHidden();
    await expect(botonEscena(page)).toBeHidden(CON_ESCENA);
  });

  test('Vía A: elegir una ciudad la enciende también en el celular', async ({ page }) => {
    await page.goto('/via-a/');
    await page.getByRole('combobox', { name: 'Ciudad' }).selectOption({ label: 'Monterrey' });
    await expect(veredicto(page)).toContainText('Monterrey, Nuevo León');
    await expect(escena(page)).toBeVisible(CON_ESCENA);
  });
});

test.describe('Método y 404', () => {
  test('Método carga el texto con su glosario', async ({ page }) => {
    await page.goto('/metodo/');
    await expect(page.getByRole('heading', { level: 1, name: 'Método' })).toBeVisible();
    await expect(page.getByRole('heading', { name: /Glosario/i }).first()).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('una ruta que no existe responde 404 con salida a la portada', async ({ page }) => {
    const respuesta = await page.goto('/no-existe.html');
    expect(respuesta.status()).toBe(404);
    await expect(page.getByRole('heading', { level: 1, name: 'Esta página no existe' })).toBeVisible();
    await page.getByRole('link', { name: 'Ir a la portada' }).click();
    await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/$/);
    await expect(page.getByRole('link', { name: 'Abrir Región' })).toBeVisible();
  });
});

test('las dos vías muestran la procedencia de sus datos', async ({ page }) => {
  for (const [ruta, archivo] of [['/via-a/', '/via-a/datos/metadatos.json'], ['/via-b/', '/via-b/datos/reales/metadatos.json']]) {
    const producto = leerJSON(archivo).productos.map((p) => p.producto).join(', ');
    expect(producto).not.toBe('');
    await page.goto(ruta);
    // Con la página ya completa: mientras crece, el pie se mueve bajo el cursor
    await expect(ruta === '/via-a/' ? veredicto(page) : page.locator('#sector:enabled')).toBeVisible();
    const pie = page.locator('sc-pie');
    await pie.getByText('Procedencia de los datos', { exact: true }).click();
    await expect(pie.getByText(`Producto: ${producto}`, { exact: true })).toBeVisible();
    await expect(pie.getByText(/Completitud:/)).toBeVisible();
    const enlace = await pie.getByRole('link', { name: 'Ver metadatos completos' }).getAttribute('href');
    expect(new URL(enlace, page.url()).pathname).toBe(archivo);
  }
});

test('Vía A muestra la carga y avisa si POWER devuelve una serie vacía', async ({ page }) => {
  let completar;
  const esperando = new Promise((resolver) => { completar = resolver; });
  await page.route('https://power.larc.nasa.gov/**', async (ruta) => {
    await esperando;
    await ruta.fulfill({
      json: { properties: { parameter: { T2M: {} } } },
      headers: { 'access-control-allow-origin': '*' },
    });
  });

  try {
    await page.goto('/via-a/#lat=10.00&lon=10.00&var=T2M&mes=0');
    await expect(page.locator('#esqueleto')).toBeVisible();
  } finally {
    completar();
  }
  await expect(page.getByText('Sin datos para este punto', { exact: true })).toBeVisible();
  await expect(veredicto(page)).toBeHidden();
});

test('Vía B se recupera de un CSV dañado y explica los datos parciales', async ({ page }) => {
  const resultados = '**/via-b/datos/reales/resultados.csv';
  await page.route(resultados, (ruta) => ruta.fulfill({ body: 'columna_invalida\n1' }));
  await page.route('**/via-b/datos/reales/ciclo_diario.csv', (ruta) => ruta.abort());
  await page.goto('/via-b/');

  const alerta = page.getByRole('alert').filter({ hasText: 'No se pudieron abrir los datos de los sectores' });
  await expect(alerta).toContainText('resultados.csv');
  await page.unroute(resultados);
  await page.route(resultados, async (ruta) => {
    const respuesta = await ruta.fetch();
    const [cabecera, ...filas] = (await respuesta.text()).split(/\r?\n/);
    const columnas = cabecera.split(',');
    const inicioEstadisticas = columnas.indexOf('pendiente_c_decada');
    const anios = columnas.indexOf('n_anios');
    expect(inicioEstadisticas).toBeGreaterThan(anios);
    expect(anios).toBeGreaterThanOrEqual(0);
    const nuevas = filas.map((fila) => {
      if (!fila.startsWith(`${SECTOR},primario,`)) return fila;
      const celdas = fila.split(',');
      celdas[anios] = '14';
      celdas.fill('', inicioEstadisticas);
      return celdas.join(',');
    });
    await ruta.fulfill({ response: respuesta, body: [cabecera, ...nuevas].join('\n') });
  });
  await alerta.getByRole('button', { name: 'Reintentar' }).click();
  await expect(alerta).toBeHidden();
  await expect(page.getByText('Datos parciales', { exact: true })).toBeVisible();
  const selector = page.getByRole('combobox', { name: 'Explorar un sector' });
  await expect(selector).toBeEnabled();
  await selector.selectOption(SECTOR);
  const lectura = page.getByRole('dialog').getByRole('region', { name: 'Lectura del sector' });
  await expect(lectura.getByText('Sin cálculo', { exact: true })).toBeVisible();
});

test('Método muestra una alternativa y permite reintentar', async ({ page }) => {
  const documento = '**/docs/METODO.md';
  await page.route(documento, (ruta) => ruta.abort());
  await page.goto('/metodo/');
  const alerta = page.getByRole('alert').filter({ hasText: 'No se pudo cargar el método' });
  await expect(alerta.getByRole('link', { name: 'docs/METODO.md' })).toBeVisible();
  await page.unroute(documento);
  await alerta.getByRole('button', { name: 'Reintentar' }).click();
  await expect(page.getByRole('heading', { name: 'Glosario' })).toBeVisible();
});
