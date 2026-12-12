// Ruta relativa a via-b/. Todos los archivos de datos se buscan en esta carpeta.
// 'datos/reales/' sale de via-b/procesamiento (exportar_gibs.py o el export de Earth Engine, y procesar.py).
// 'datos/prueba/' son los datos sintéticos de generar_prueba.py.
export const RUTA_DATOS = 'datos/reales/';
// B11: el aviso de datos de prueba sale solo cuando la ruta apunta a datos/prueba/
export const datosDePrueba = /(^|\/)datos\/prueba\/?$/.test(RUTA_DATOS);
// D22: los sectores de datos/reales/ son sectores analíticos construidos con AGEB urbanas de INEGI
// (via-b/procesamiento/sectorizacion). Las referencias de desierto siguen esquemáticas (D15) y la página lo dice.
// En true, la página avisa que las temperaturas son reales pero los polígonos no.
export const poligonosEsquematicos = false;
// D04 cerrada: rango MOD11-MOD21 en los cuatro pasos. Con datos de NASA GIBS (D18) no hay MOD21 y el
// ciclo diario muestra solo MOD11; las pruebas de aceptación lo marcan como faltante.
export const pasosAqua = 'rango';
// Sector cuyo expediente muestra el zoom de ECOSTRESS (D10, AppEEARS; aún sin datos reales). Es S01 de
// datos/prueba/; con los sectores analíticos (D22) falta elegir el prioritario cuando haya datos de AppEEARS.
export const sectorPrioritario = 'S01';
