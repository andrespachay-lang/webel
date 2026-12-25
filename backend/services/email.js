/**
 * Servicio de correo — Nodemailer vía SMTP de Hostinger
 */

const nodemailer = require('nodemailer');
const { totalConTransferencia, HORAS_APARTADO } = require('../models/Reserva');
const { numeroWhatsApp } = require('./enlaces');

function crearTransporte() {
  return nodemailer.createTransport({
    host:   process.env.EMAIL_HOST || 'smtp.hostinger.com',
    port:   Number(process.env.EMAIL_PORT) || 465,
    secure: true,
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASS,
    },
  });
}

// ── Plantilla base HTML ────────────────────────────────────────────────────────
function plantillaBase(contenido) {
  return `
  <!DOCTYPE html>
  <html lang="es">
  <head>
    <meta charset="UTF-8">
    <style>
      body { font-family: Georgia, serif; background: #FAF6F0; margin: 0; padding: 0; color: #2C3E50; }
      .sobre { max-width: 600px; margin: 40px auto; background: #fff; border-radius: 8px; overflow: hidden; box-shadow: 0 2px 12px rgba(0,0,0,0.08); }
      .cabecera { background: #1B4965; padding: 36px 40px; text-align: center; }
      .cabecera h1 { color: #FAF6F0; font-size: 1.6rem; font-weight: 300; margin: 0 0 4px; }
      .cabecera p  { color: #D4A574; font-size: 0.85rem; letter-spacing: 0.2em; text-transform: uppercase; margin: 0; }
      .cuerpo { padding: 36px 40px; }
      .cuerpo p { line-height: 1.7; margin-bottom: 1rem; }
      .caja-codigo { background: #F4ECDE; border-radius: 6px; padding: 20px; text-align: center; margin: 24px 0; }
      .caja-codigo .codigo { font-size: 1.6rem; color: #1B4965; letter-spacing: 0.2em; font-weight: 600; }
      .tabla { width: 100%; border-collapse: collapse; margin: 20px 0; }
      .tabla td { padding: 10px 0; border-bottom: 1px solid #E8D5B7; font-size: 0.95rem; }
      .tabla td:last-child { text-align: right; font-weight: 600; color: #1B4965; }
      .total-fila td { border-bottom: none; font-size: 1.1rem; color: #1B4965; font-weight: 700; }
      .pie { background: #2C3E50; padding: 24px 40px; text-align: center; color: rgba(250,246,240,0.6); font-size: 0.8rem; }
      .pie a { color: #D4A574; text-decoration: none; }
      .btn { display: inline-block; background: #1B4965; color: #FAF6F0 !important; padding: 14px 28px; border-radius: 100px; text-decoration: none; font-size: 0.85rem; letter-spacing: 0.1em; text-transform: uppercase; margin-top: 16px; }
    </style>
  </head>
  <body>
    <div class="sobre">
      <div class="cabecera">
        <h1>Estación del Sol</h1>
        <p>· Las Núñez · Santa Elena, Ecuador ·</p>
      </div>
      <div class="cuerpo">${contenido}</div>
      <div class="pie">
        <a href="https://wa.me/593986721666">WhatsApp +593 98 672 1666</a> ·
        <a href="mailto:Andres.pachay@gmail.com">Andres.pachay@gmail.com</a><br>
        Las Núñez · Santa Elena · Ruta del Spondylus, Ecuador
      </div>
    </div>
  </body>
  </html>`;
}

// Lo que escribe el huésped va siempre escapado en los correos
function escaparHtml(texto) {
  return String(texto ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// ── Reservas ──────────────────────────────────────────────────────────────────
// Todas reciben la lista de habitaciones de una misma solicitud
function tablaReserva(reservas) {
  const e = escaparHtml;
  const subtotal = reservas.reduce((s, r) => s + r.subtotal, 0);
  const total    = reservas.reduce((s, r) => s + r.total, 0);
  return `
    <table class="tabla">
      ${reservas.map(r => `
      <tr><td>Habitación</td><td>${e(r.habitacion)}</td></tr>
      <tr><td>Llegada</td><td>${formatearFecha(r.fecha_entrada)}</td></tr>
      <tr><td>Salida</td><td>${formatearFecha(r.fecha_salida)} (${r.noches} ${r.noches === 1 ? 'noche' : 'noches'})</td></tr>
      <tr><td>Huéspedes</td><td>${e(r.detalles || r.huespedes)}</td></tr>`).join('')}
      <tr class="total-fila"><td>Total con IVA</td><td>$${total.toFixed(2)}</td></tr>
      <tr><td>Pagando por transferencia (−5%)</td><td>$${totalConTransferencia(subtotal).toFixed(2)}</td></tr>
    </table>`;
}

function codigoDestacado(codigo) {
  return `
    <div class="caja-codigo">
      <div style="font-size:0.75rem;letter-spacing:0.2em;text-transform:uppercase;color:#5A6C7D;margin-bottom:8px;">Tu código</div>
      <div class="codigo">${escaparHtml(codigo)}</div>
    </div>`;
}

function datosBancarios() {
  return [1, 2].filter(n => process.env[`BANCO_${n}_CUENTA`]).map(n => {
    const v = (campo) => escaparHtml(process.env[`BANCO_${n}_${campo}`]);
    return `
      <div style="background:#F4ECDE;border-radius:6px;padding:1rem 1.2rem;margin-bottom:0.75rem;font-size:0.92rem;line-height:1.8;">
        <strong style="color:#1B4965;">${v('NOMBRE')}</strong><br>
        ${v('TIPO_CUENTA')} <strong>${v('CUENTA')}</strong><br>
        ${v('TITULAR')} · C.I. ${v('CEDULA')}
      </div>`;
  }).join('');
}

// Al recibir la solicitud: todavía NO está confirmada
async function enviarSolicitudHuesped(reservas) {
  const r = reservas[0];
  const bancos = datosBancarios();
  await crearTransporte().sendMail({
    from: `"Estación del Sol" <${process.env.EMAIL_USER}>`,
    to: r.correo,
    subject: `Recibimos tu solicitud ${r.grupo_id} — Estación del Sol`,
    html: plantillaBase(`
      <p>Hola <strong>${escaparHtml(r.nombre)}</strong>,</p>
      <p>Recibimos tu solicitud de reserva. Te escribiremos por WhatsApp para confirmarla y coordinar el pago.</p>
      ${codigoDestacado(r.grupo_id)}
      ${tablaReserva(reservas)}
      ${bancos ? `<p>Si prefieres pagar por transferencia, espera nuestra confirmación y usa cualquiera de estas cuentas. Luego envíanos el comprobante por WhatsApp.</p>${bancos}` : ''}
      <a href="https://wa.me/593986721666?text=${encodeURIComponent(`Hola, escribo por mi solicitud ${r.grupo_id}`)}" class="btn">Escribir por WhatsApp</a>`),
  });
}

// Cuando el hotel la confirma desde su enlace
async function enviarConfirmacionHuesped(reservas) {
  const r = reservas[0];
  await crearTransporte().sendMail({
    from: `"Estación del Sol" <${process.env.EMAIL_USER}>`,
    to: r.correo,
    subject: `✔ Reserva confirmada ${r.grupo_id} — Estación del Sol`,
    html: plantillaBase(`
      <p>Hola <strong>${escaparHtml(r.nombre)}</strong>,</p>
      <p>¡Tu reserva en Estación del Sol está confirmada! Te esperamos con las puertas abiertas.</p>
      ${codigoDestacado(r.grupo_id)}
      ${tablaReserva(reservas)}
      <p style="font-size:0.85rem;color:#5A6C7D;">
        El <strong>check-in</strong> es a partir de las <strong>15:00</strong>
        y el <strong>check-out</strong> hasta las <strong>12:00</strong> mediodía.
      </p>
      <p>Agiliza tu llegada haciendo el check-in en línea:</p>
      <a href="https://hotelestaciondelsol.com/checkin.html" class="btn">Hacer check-in en línea</a>`),
  });
}

async function enviarNotificacionHotel(reservas, urlGestion) {
  const e = escaparHtml;
  const r = reservas[0];
  const aviso = {
    from: `"Estación del Sol Sistema" <${process.env.EMAIL_USER}>`,
    to: process.env.EMAIL_USER,
    subject: `🏨 Nueva solicitud ${r.grupo_id} — ${r.nombre}`,
    html: plantillaBase(`
      <p><strong>Nueva solicitud de reserva.</strong> La habitación queda apartada ${HORAS_APARTADO} horas; si no la confirmas, se libera.</p>
      ${urlGestion ? `<a href="${e(urlGestion)}" class="btn">Confirmar o rechazar</a>` : ''}
      <table class="tabla">
        <tr><td>Código</td><td>${e(r.grupo_id)}</td></tr>
        <tr><td>Huésped</td><td>${e(r.nombre)}</td></tr>
        <tr><td>WhatsApp</td><td><a href="https://wa.me/${numeroWhatsApp(r.telefono)}">${e(r.telefono)}</a></td></tr>
        <tr><td>Correo</td><td>${e(r.correo || 'No dejó correo')}</td></tr>
      </table>
      ${tablaReserva(reservas)}
      ${r.mensaje_anfitrion ? `<p><strong>Mensaje del huésped:</strong> ${e(r.mensaje_anfitrion)}</p>` : ''}`),
  };
  if (r.correo) aviso.replyTo = r.correo;
  await crearTransporte().sendMail(aviso);
}

// ── Confirmación de check-in al huésped ───────────────────────────────────────
// Filas de la reserva web; un check-in directo (sin reserva) no las tiene
function filasReserva(reserva) {
  if (!reserva || reserva.habitacion === '-') return '';
  return `
      <tr><td>Habitación</td><td>${escaparHtml(reserva.habitacion)}</td></tr>
      <tr><td>Llegada</td><td>${formatearFecha(reserva.fecha_entrada)}</td></tr>`;
}

function filaSalida(checkin) {
  return checkin.fecha_salida ? `<tr><td>Salida</td><td>${formatearFecha(checkin.fecha_salida)}</td></tr>` : '';
}

async function enviarConfirmacionCheckin(checkin, reserva, destinatario) {
  const transporte = crearTransporte();
  const e = escaparHtml;
  const esDirecto = String(checkin.codigo_reserva).startsWith('DIRECTO-');

  const contenido = `
    <p>Hola <strong>${e(checkin.nombre)} ${e(checkin.apellido)}</strong>,</p>
    <p>Tu check-in ${esDirecto ? '' : `para la reserva <strong>${e(checkin.codigo_reserva)}</strong> `}ha sido recibido. ¡Ya tienes todo listo para llegar!</p>

    <table class="tabla">
      ${filasReserva(reserva)}
      ${filaSalida(checkin)}
      <tr><td>Hora estimada</td><td>${e(checkin.hora_llegada)}</td></tr>
      <tr><td>Personas</td><td>${e(checkin.personas)}</td></tr>
      <tr><td>Dirección registrada</td><td>${e(checkin.direccion)}</td></tr>
      <tr><td>Teléfono</td><td>${e(checkin.telefono)}</td></tr>
      <tr><td>Contacto de emergencia</td><td>${e(checkin.contacto_emergencia)}</td></tr>
    </table>

    ${checkin.solicitudes ? `<p><strong>Solicitudes registradas:</strong> ${e(checkin.solicitudes)}</p>` : ''}

    <p style="font-size:0.85rem;color:#5A6C7D;">
      Recuerda: el horario de <strong>check-in</strong> es a partir de las <strong>15:00</strong>
      y el <strong>check-out</strong> hasta las <strong>11:00</strong>.
    </p>

    <p>El anfitrión ya tiene tu información. Si necesitas algo antes de llegar, escríbenos.</p>
    <a href="https://wa.me/593986721666" class="btn">Contactar por WhatsApp</a>`;

  await transporte.sendMail({
    from: `"Estación del Sol" <${process.env.EMAIL_USER}>`,
    to: destinatario,
    subject: `☀ Check-in recibido — Estación del Sol`,
    html: plantillaBase(contenido),
  });
}

// ── Notificación interna de check-in al hotel (con foto de cédula) ────────────
async function enviarNotificacionCheckinHotel(checkin, reserva, rutaFotoCedula = null, verificacion = null) {
  const transporte = crearTransporte();
  const e = escaparHtml;

  const contenido = `
    ${verificacion && verificacion.alerta
      ? `<div style="background:#FDECEA;border:1px solid #F5B7B1;border-radius:6px;padding:14px 16px;margin-bottom:16px;color:#922B21;"><strong>⚠ Revisar:</strong> ${e(verificacion.texto)}</div>`
      : ''}
    <p><strong>Nuevo check-in en línea registrado.</strong></p>
    <table class="tabla">
      <tr><td>Código</td><td>${e(checkin.codigo_reserva)}</td></tr>
      <tr><td>Huésped</td><td>${e(checkin.nombre)} ${e(checkin.apellido)}</td></tr>
      <tr><td>Cédula / Pasaporte</td><td>${e(checkin.cedula)}</td></tr>
      <tr><td>Correo</td><td>${e(checkin.correo || '—')}</td></tr>
      <tr><td>Dirección</td><td>${e(checkin.direccion)}</td></tr>
      <tr><td>Teléfono</td><td>${e(checkin.telefono)}</td></tr>
      <tr><td>Contacto de emergencia</td><td>${e(checkin.contacto_emergencia)}</td></tr>
      ${filasReserva(reserva)}
      ${filaSalida(checkin)}
      <tr><td>Hora estimada</td><td>${e(checkin.hora_llegada)}</td></tr>
      <tr><td>Personas</td><td>${e(checkin.personas)}</td></tr>
      <tr><td>Condiciones de la estancia</td><td>${checkin.acepto_terminos ? '<span style="color:#27ae60;font-weight:600;">✔ Aceptadas</span>' : '<span style="color:#c0392b;">No marcadas: pedir firma al llegar</span>'}</td></tr>
      ${verificacion ? `<tr><td>Verificación de cédula</td><td>${e(verificacion.texto)}</td></tr>` : ''}
      <tr><td>Foto de identificación</td><td>${rutaFotoCedula ? '✔ Adjunta en este correo' : 'No adjuntada'}</td></tr>
    </table>
    ${checkin.solicitudes ? `<p><strong>Solicitudes:</strong> ${e(checkin.solicitudes)}</p>` : ''}`;

  const adjuntos = [];
  if (rutaFotoCedula) {
    adjuntos.push({
      path: rutaFotoCedula,
      filename: `cedula-${checkin.codigo_reserva}${require('path').extname(rutaFotoCedula)}`,
    });
  }

  await transporte.sendMail({
    from: `"Estación del Sol Sistema" <${process.env.EMAIL_USER}>`,
    to: process.env.EMAIL_USER,
    subject: `${verificacion && verificacion.alerta ? '⚠ ' : ''}🪪 Check-in ${checkin.codigo_reserva} — ${checkin.nombre} ${checkin.apellido}`,
    html: plantillaBase(contenido),
    attachments: adjuntos,
  });
}

// ── Correo de contacto al hotel ───────────────────────────────────────────────
async function enviarMensajeContacto({ nombre, correo, mensaje }) {
  const transporte = crearTransporte();

  await transporte.sendMail({
    from: `"Estación del Sol Sistema" <${process.env.EMAIL_USER}>`,
    to: process.env.EMAIL_USER,
    replyTo: correo,
    subject: `📩 Mensaje de contacto de ${nombre}`,
    html: plantillaBase(`
      <p><strong>Nombre:</strong> ${escaparHtml(nombre)}</p>
      <p><strong>Correo:</strong> ${escaparHtml(correo)}</p>
      <p><strong>Mensaje:</strong></p>
      <p>${escaparHtml(mensaje)}</p>
    `),
  });
}

// ── Utilidad de fecha ─────────────────────────────────────────────────────────
function formatearFecha(fecha) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(fecha ?? ''))) return '—';
  const [año, mes, dia] = fecha.split('-');
  const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  return `${dia} ${meses[parseInt(mes, 10) - 1]} ${año}`;
}

// ── Recordatorio de checkout al huésped ───────────────────────────────────────
async function enviarRecordatorioCheckout(checkin) {
  const transporte = crearTransporte();

  const contenido = `
    <p>Hola <strong>${checkin.nombre} ${checkin.apellido}</strong>,</p>
    <p>Te recordamos que hoy es tu día de salida. El horario de <strong>check-out es hasta las 11:00</strong>.</p>

    <div class="caja-codigo" style="background:#F4ECDE;border-radius:6px;padding:20px;text-align:center;margin:24px 0;">
      <div style="font-size:0.85rem;color:#5A6C7D;">Fecha de salida</div>
      <div style="font-size:1.4rem;color:#1B4965;font-weight:600;margin:8px 0;">${formatearFecha(checkin.fecha_salida)}</div>
      <div style="font-size:0.85rem;color:#5A6C7D;">Hora límite: <strong>11:00 am</strong></div>
    </div>

    <p>Por favor deja las llaves en recepción o entrégalas al anfitrión antes de salir.</p>
    <p style="font-size:0.85rem;color:#5A6C7D;">
      Si necesitas más tiempo o tienes alguna consulta, escríbenos con anticipación.
    </p>
    <a href="https://wa.me/593986721666" class="btn">Contactar por WhatsApp</a>

    <p style="margin-top:24px;font-size:0.9rem;color:#5A6C7D;">
      Esperamos que tu estancia haya sido maravillosa. ¡Hasta la próxima!
    </p>`;

  await transporte.sendMail({
    from: `"Estación del Sol" <${process.env.EMAIL_USER}>`,
    to: checkin.correo,
    subject: `☀ Recordatorio de check-out hoy — Estación del Sol`,
    html: plantillaBase(contenido),
  });
}

module.exports = {
  escaparHtml,
  formatearFecha,
  enviarSolicitudHuesped,
  enviarConfirmacionHuesped,
  enviarNotificacionHotel,
  enviarConfirmacionCheckin,
  enviarNotificacionCheckinHotel,
  enviarMensajeContacto,
  enviarRecordatorioCheckout,
};
