# Pruebas de navegador

Desde esta carpeta, con Python y Node disponibles:

```sh
npm ci
npx playwright install chromium firefox webkit
npm run flujos
```

Playwright inicia el servidor local. Los flujos se ejecutan a 375, 768 y 1366 px en Chromium, Firefox y WebKit. NASA POWER responde con la serie guardada de Hermosillo y se bloquean las demás peticiones externas. El informe queda en `informe/`. Para comprobar un motor, ejecuta `npx playwright test --project='webkit-*'`.

La integración continua ejecuta los tres motores por separado y guarda sus informes en GitHub Actions.

El sector y los productos que buscan las pruebas salen de `via-b/datos/reales/` y de los `metadatos.json`, no de textos fijos. La escena 3D se enciende sola a 1366 px; a 375 y 768 px la página abre con su fotografía y la enciende el botón "Explorar en 3D" o elegir algo que la fotografía no muestra. Las pruebas comprueban los dos caminos, y aceptan el aviso de "necesita WebGL" en un equipo que no lo tenga.

## Catálogo y accesibilidad

`npm run axe` analiza las rutas y estados a los tres tamaños en Chromium. Cualquier infracción de las reglas seleccionadas hace fallar la prueba. También recorre cinco páginas con el tabulador, para lo que axe no ve: cada parada tiene que estar a la vista, sin nada que la tape, y al final el foco sale de la página.

`npm run visual` compara las capturas del catálogo, una por componente y por tema, usando la imagen de Docker de Playwright que usa CI. Usa `npm run visual:actualizar` tras un cambio visual aprobado y revisa las diferencias antes de subir las capturas. Sin Docker, sube el cambio: la corrida falla y guarda en `capturas-nuevas` las que no coinciden; revísalas y cópialas a `capturas/` sin el `-actual` del final del nombre.

## Rendimiento móvil

`npm run lighthouse` mide portada, Región, Hermosillo y Método. Realiza tres corridas por ruta y usa la mediana. Exige rendimiento de 90 o más, LCP de hasta 2.5 s y CLS de hasta 0.1. Los informes quedan en `.lighthouseci/`.
