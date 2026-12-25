/**
 * Servicio WhatsApp — CallMeBot (gratis, sin cuenta Twilio)
 *
 * Configuración:
 *   1. Agrega el número +34 644 47 93 97 a tus contactos de WhatsApp
 *   2. Envía el mensaje: "I allow callmebot to send me messages"
 *   3. Recibirás tu API key en respuesta
 *   4. Guárdala en CALLMEBOT_API_KEY en el .env
 */

const https = require('https');

function enviarWhatsApp(mensaje) {
  const apiKey  = process.env.CALLMEBOT_API_KEY;
  const telefono = process.env.HOTEL_WHATSAPP;

  if (!apiKey || !telefono) {
    console.warn('[WhatsApp] CALLMEBOT_API_KEY o HOTEL_WHATSAPP no configurados — omitiendo envío');
    return Promise.resolve();
  }

  const texto = encodeURIComponent(mensaje);
  const url   = `https://api.callmebot.com/whatsapp.php?phone=${telefono}&text=${texto}&apikey=${apiKey}`;

  return new Promise((resolve, reject) => {
    https.get(url, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        if (res.statusCode === 200) {
          console.log('[WhatsApp] Mensaje enviado');
          resolve(data);
        } else {
          console.error('[WhatsApp] Error HTTP', res.statusCode, data);
          reject(new Error(`WhatsApp HTTP ${res.statusCode}`));
        }
      });
    }).on('error', reject);
  });
}

// ── Mensajes predefinidos ──────────────────────────────────────────────────────

function mensajeNuevaReserva(reservas, urlGestion) {
  const r = reservas[0];
  const total = reservas.reduce((s, f) => s + f.total, 0);
  return [
    '🏨 NUEVA SOLICITUD DE RESERVA',
    `${r.nombre} · ${r.telefono}`,
    ...reservas.map(f => `Hab. ${f.habitacion}: ${f.fecha_entrada} a ${f.fecha_salida} (${f.noches}n) · ${f.detalles}`),
    `Total: $${total.toFixed(2)}`,
    r.mensaje_anfitrion && `Mensaje: ${r.mensaje_anfitrion}`,
    `Código: ${r.grupo_id}`,
    urlGestion && `Confirmar o rechazar: ${urlGestion}`,
  ].filter(Boolean).join('\n');
}

function mensajeCheckin(checkin, reserva, verificacion) {
  return (
    (verificacion && verificacion.alerta ? `⚠️ REVISAR: ${verificacion.texto}\n\n` : '') +
    `☀ CHECK-IN EN LÍNEA\n` +
    `Código: ${checkin.codigo_reserva}\n` +
    `Huésped: ${checkin.nombre} ${checkin.apellido}\n` +
    `Teléfono: ${checkin.telefono}\n` +
    (reserva.habitacion && reserva.habitacion !== '-' ? `Habitación: ${reserva.habitacion}\n` : '') +
    `Llegada estimada: ${checkin.hora_llegada}\n` +
    (checkin.fecha_salida ? `Salida: ${checkin.fecha_salida}\n` : '') +
    `Personas: ${checkin.personas}` +
    (verificacion && !verificacion.alerta ? `\nCédula: ${verificacion.texto}` : '') +
    (checkin.solicitudes ? `\nSolicitudes: ${checkin.solicitudes}` : '')
  );
}

module.exports = {
  enviarWhatsApp,
  mensajeNuevaReserva,
  mensajeCheckin,
};
