/**
 * Enlaces privados con los que el hotel confirma o rechaza una solicitud, sin contraseña.
 * La firma sale de ADMIN_API_KEY: quien no tenga el enlace no puede inventarlo.
 */

const crypto = require('crypto');

const SITIO = 'https://hotelestaciondelsol.com';

function firmar(codigo) {
  return crypto.createHmac('sha256', process.env.ADMIN_API_KEY).update(`gestion:${codigo}`).digest('hex').slice(0, 32);
}

function firmaValida(codigo, firma) {
  if (!process.env.ADMIN_API_KEY || typeof firma !== 'string' || firma.length !== 32) return false;
  const recibida = Buffer.from(firma);
  const esperada = Buffer.from(firmar(codigo));
  return recibida.length === esperada.length && crypto.timingSafeEqual(recibida, esperada);
}

function enlaceGestion(codigo) {
  if (!process.env.ADMIN_API_KEY) return null;
  return `${process.env.FRONTEND_URL || SITIO}/api/gestion/${codigo}?f=${firmar(codigo)}`;
}

// 0991234567 → 593991234567; los números con código de país se dejan igual
function numeroWhatsApp(telefono) {
  const n = String(telefono).replace(/\D/g, '').replace(/^00/, '');
  if (/^0\d{9}$/.test(n)) return `593${n.slice(1)}`;
  if (/^9\d{8}$/.test(n)) return `593${n}`;
  return n;
}

module.exports = { enlaceGestion, firmaValida, numeroWhatsApp, SITIO };
