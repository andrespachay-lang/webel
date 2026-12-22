/**
 * Dónde se guardan la base de datos y los archivos subidos.
 *
 * Hostinger despliega cada versión en su propia carpeta (hbuilds/versions/<id>/nodejs)
 * y borra las versiones viejas: lo que se guarde dentro de la app se pierde en cada
 * despliegue. Por eso los datos viven en una carpeta fija junto al dominio, fuera de
 * las versiones y fuera de public_html.
 */

const fs   = require('fs');
const path = require('path');

const RAIZ_APP = path.join(__dirname, '..');
const MARCA_VERSIONES = `${path.sep}hbuilds${path.sep}versions${path.sep}`;

function carpetaDatos() {
  if (process.env.DATA_DIR) return process.env.DATA_DIR;
  const i = RAIZ_APP.indexOf(MARCA_VERSIONES);
  if (i !== -1) return path.join(RAIZ_APP.slice(0, i), 'datos-app');
  return path.join(RAIZ_APP, 'datos');
}

const DATA_DIR    = carpetaDatos();
const DB_PATH     = process.env.DATABASE_URL && path.isAbsolute(process.env.DATABASE_URL)
  ? process.env.DATABASE_URL
  : path.join(DATA_DIR, 'estacion_del_sol.db');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

// Primer arranque con la carpeta fija: trae la base y las fotos de la versión desplegada más reciente
function migrarDesdeVersionAnterior() {
  if (fs.existsSync(DB_PATH)) return;
  const i = RAIZ_APP.indexOf(MARCA_VERSIONES);
  if (i === -1) return;

  const carpetaVersiones = RAIZ_APP.slice(0, i + MARCA_VERSIONES.length - 1);
  const candidatos = fs.readdirSync(carpetaVersiones)
    .map(v => path.join(carpetaVersiones, v, 'nodejs'))
    .filter(app => app !== RAIZ_APP && fs.existsSync(path.join(app, 'datos', 'estacion_del_sol.db')))
    .sort((a, b) =>
      fs.statSync(path.join(b, 'datos', 'estacion_del_sol.db')).mtimeMs -
      fs.statSync(path.join(a, 'datos', 'estacion_del_sol.db')).mtimeMs);
  if (!candidatos.length) return;

  const origen = candidatos[0];
  try {
    fs.copyFileSync(path.join(origen, 'datos', 'estacion_del_sol.db'), DB_PATH, fs.constants.COPYFILE_EXCL);
    for (const extra of ['-wal', '-shm']) {
      const f = path.join(origen, 'datos', `estacion_del_sol.db${extra}`);
      if (fs.existsSync(f)) fs.copyFileSync(f, DB_PATH + extra);
    }
    if (fs.existsSync(path.join(origen, 'uploads'))) {
      fs.cpSync(path.join(origen, 'uploads'), UPLOADS_DIR, { recursive: true, force: false });
    }
    console.log(`[Datos] Base y archivos copiados desde ${origen}`);
  } catch (err) {
    // Otro proceso que arrancó a la vez ya hizo la copia
    if (err.code !== 'EEXIST') console.error('[Datos] No se pudo copiar la versión anterior:', err.message);
  }
}

function prepararCarpetas() {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  migrarDesdeVersionAnterior();
  fs.mkdirSync(path.join(UPLOADS_DIR, 'cedulas'), { recursive: true });
  fs.mkdirSync(path.join(UPLOADS_DIR, 'comprobantes'), { recursive: true });
}

module.exports = { DATA_DIR, DB_PATH, UPLOADS_DIR, prepararCarpetas };
