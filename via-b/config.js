// Ruta relativa a via-b/. Todos los archivos de datos se buscan en esta carpeta.
// 'datos/reales/' sale de via-b/procesamiento (exportar_gibs.py o el export de Earth Engine, y procesar.py).
// 'datos/prueba/' son los datos sintéticos de generar_prueba.py.
export const RUTA_DATOS = 'datos/reales/';
// B11: el aviso de datos de prueba sale solo cuando la ruta apunta a datos/prueba/
export const datosDePrueba = /(^|\/)datos\/prueba\/?$/.test(RUTA_DATOS);
// D22: los sectores de datos/reales/ son sectores analíticos construidos con AGEB urbanas de INEGI
// (via-b/procesamiento/sectorizacion). Las referencias de desierto siguen criterios fijos (D27), que aún esperan aprobación.
// En true, la página avisa que las temperaturas son reales pero los polígonos no.
export const poligonosEsquematicos = false;
// D04 cerrada: rango MOD11-MOD21 en los cuatro pasos. Con datos de NASA GIBS (D18) no hay MOD21 y el
// ciclo diario muestra solo MOD11; las pruebas de aceptación lo marcan como faltante.
export const pasosAqua = 'rango';
// Sector cuyo expediente muestra el zoom de ECOSTRESS (D10, AppEEARS). D28: depende de la ruta de datos. Los datos
// de prueba traen un zoom inventado para S01; con datos reales no hay prioritario hasta que lleguen datos de AppEEARS
// y Navarrete y Mario elijan uno de los sectores analíticos (D22).
export const sectorPrioritarioPrueba = 'S01';
export const sectorPrioritario = datosDePrueba ? sectorPrioritarioPrueba : '';
