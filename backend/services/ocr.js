/**
 * Servicio OCR para verificar cédulas ecuatorianas
 * Extrae fecha de nacimiento y verifica mayoría de edad.
 * Nunca debe bloquear ni tumbar el check-in: ante cualquier problema devuelve
 * { ok: true, ilegible: true } y el hotel revisa la foto a mano.
 */

const fs        = require('fs');
const path      = require('path');
const Tesseract = require('tesseract.js');

const EDAD_MINIMA = 18;
const TIEMPO_MAXIMO_MS = 25000;

// Diccionario de español instalado con npm: así no depende de descargarlo de internet
const RUTA_IDIOMA = path.join(
  path.dirname(require.resolve('@tesseract.js-data/spa/package.json')),
  '4.0.0_best_int'
);

const ILEGIBLE = { ok: true, ilegible: true, edad: null, fechaNac: null };

function esImagenLegible(rutaArchivo) {
  const cabecera = Buffer.alloc(8);
  const fd = fs.openSync(rutaArchivo, 'r');
  try { fs.readSync(fd, cabecera, 0, 8, 0); } finally { fs.closeSync(fd); }
  const esJpeg = cabecera[0] === 0xff && cabecera[1] === 0xd8 && cabecera[2] === 0xff;
  const esPng  = cabecera.toString('hex', 0, 4) === '89504e47';
  return esJpeg || esPng;
}

async function extraerTexto(rutaImagen) {
  let errorWorker = null;
  const worker = await Tesseract.createWorker('spa', 1, {
    langPath: RUTA_IDIOMA,
    cacheMethod: 'none',
    gzip: true,
    logger: () => {},
    // Sin esto, un error interno de Tesseract se lanza fuera de la promesa y cae el servidor
    errorHandler: (err) => { errorWorker = err; },
  });

  let temporizador;
  try {
    const limite = new Promise((_, rechazar) => {
      temporizador = setTimeout(() => rechazar(new Error('OCR excedió el tiempo máximo')), TIEMPO_MAXIMO_MS);
    });
    const { data: { text } } = await Promise.race([worker.recognize(rutaImagen), limite]);
    if (errorWorker) throw new Error(String(errorWorker));
    return text;
  } finally {
    clearTimeout(temporizador);
    worker.terminate().catch(() => {});
  }
}

/**
 * Busca fecha de nacimiento en el texto de una cédula ecuatoriana.
 * Formatos comunes: 12/05/1990, 12 MAY 1990, 12-05-1990
 */
function extraerFechaNacimiento(texto) {
  const t = texto.toUpperCase();

  const regexNumerico = /\b(\d{1,2})[\/\-](\d{1,2})[\/\-](19\d{2}|20\d{2})\b/g;
  const meses = { ENE:1,FEB:2,MAR:3,ABR:4,MAY:5,JUN:6,JUL:7,AGO:8,SEP:9,OCT:10,NOV:11,DIC:12 };
  const regexTexto = /\b(\d{1,2})\s+(ENE|FEB|MAR|ABR|MAY|JUN|JUL|AGO|SEP|OCT|NOV|DIC)\s+(19\d{2}|20\d{2})\b/g;

  let match;
  const candidatos = [];

  while ((match = regexNumerico.exec(t)) !== null) {
    const dia = parseInt(match[1]);
    const mes = parseInt(match[2]);
    const anio = parseInt(match[3]);
    if (dia >= 1 && dia <= 31 && mes >= 1 && mes <= 12) {
      candidatos.push(new Date(anio, mes - 1, dia));
    }
  }

  while ((match = regexTexto.exec(t)) !== null) {
    const dia = parseInt(match[1]);
    const mes = meses[match[2]];
    const anio = parseInt(match[3]);
    candidatos.push(new Date(anio, mes - 1, dia));
  }

  if (candidatos.length === 0) return null;

  // La fecha más antigua entre los candidatos es probablemente la de nacimiento
  candidatos.sort((a, b) => a - b);
  return candidatos[0];
}

function calcularEdad(fechaNac) {
  const hoy = new Date();
  let edad = hoy.getFullYear() - fechaNac.getFullYear();
  const m = hoy.getMonth() - fechaNac.getMonth();
  if (m < 0 || (m === 0 && hoy.getDate() < fechaNac.getDate())) edad--;
  return edad;
}

/**
 * Verifica si la imagen es de una cédula de mayor de edad.
 * Retorna: { ok, edad, fechaNac, ilegible }
 */
async function verificarCedula(rutaImagen) {
  try {
    // PDFs y formatos raros no se pueden leer: van a revisión manual
    if (!esImagenLegible(rutaImagen)) return ILEGIBLE;

    const texto = await extraerTexto(rutaImagen);
    const fechaNac = extraerFechaNacimiento(texto);
    if (!fechaNac) return ILEGIBLE;

    const edad = calcularEdad(fechaNac);
    return { ok: edad >= EDAD_MINIMA, ilegible: false, edad, fechaNac };
  } catch (err) {
    console.error('[OCR] Error:', err.message);
    return ILEGIBLE;
  }
}

module.exports = { verificarCedula };
