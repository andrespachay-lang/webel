/**
 * Servicio de correo — Nodemailer vía SMTP de Hostinger
 */

const nodemailer = require('nodemailer');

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

// ── Correo de confirmación al huésped ─────────────────────────────────────────
async function enviarConfirmacionHuesped(reserva) {
  const transporte = crearTransporte();

  const contenido = `
    <p>Hola <strong>${reserva.nombre}</strong>,</p>
    <p>¡Tu reserva en Estación del Sol está confirmada! Te esperamos con las puertas abiertas.</p>

    <div class="caja-codigo">
      <div style="font-size:0.75rem;letter-spacing:0.2em;text-transform:uppercase;color:#5A6C7D;margin-bottom:8px;">Código de reserva</div>
      <div class="codigo">${reserva.codigo}</div>
      <div style="font-size:0.8rem;color:#5A6C7D;margin-top:8px;">Guarda este código para tu check-in</div>
    </div>

    <table class="tabla">
      <tr><td>Habitación</td><td>${reserva.habitacion}</td></tr>
      <tr><td>Llegada</td><td>${formatearFecha(reserva.fecha_entrada)}</td></tr>
      <tr><td>Salida</td><td>${formatearFecha(reserva.fecha_salida)}</td></tr>
      <tr><td>Noches</td><td>${reserva.noches}</td></tr>
      <tr><td>Huéspedes</td><td>${reserva.huespedes}</td></tr>
      <tr><td>Subtotal</td><td>$${reserva.subtotal.toFixed(2)}</td></tr>
      <tr><td>IVA (15%)</td><td>$${reserva.iva.toFixed(2)}</td></tr>
      <tr class="total-fila"><td>Total</td><td>$${reserva.total.toFixed(2)}</td></tr>
    </table>

    <p style="font-size:0.85rem;color:#5A6C7D;">
      Recuerda: el horario de <strong>check-in</strong> es a partir de las <strong>15:00</strong>
      y el <strong>check-out</strong> hasta las <strong>12:00</strong> mediodía.
    </p>

    <p style="margin-top:24px;font-size:0.9rem;color:#5A6C7D;">
      ¿Tienes preguntas? Escríbenos al
      <a href="https://wa.me/593986721666" style="color:#D4A574;">+593 98 672 1666</a>
      o a este correo. Con gusto te ayudamos.
    </p>

    <p style="margin-top:8px;">Agiliza tu llegada haciendo el check-in en línea:</p>
    <a href="https://hotelestaciondelsol.com/checkin.html?codigo=${reserva.codigo}" class="btn">Hacer check-in en línea</a>`;

  await transporte.sendMail({
    from: `"Estación del Sol" <${process.env.EMAIL_USER}>`,
    to: reserva.correo,
    subject: `✔ Reserva confirmada ${reserva.codigo} — Estación del Sol`,
    html: plantillaBase(contenido),
  });
}

// ── Notificación interna al hotel ─────────────────────────────────────────────
async function enviarNotificacionHotel(reserva, rutaComprobante = null) {
  const transporte = crearTransporte();

  const filaComprobante = reserva.comprobante_pago
    ? `<tr><td>Comprobante</td><td style="color:#27ae60;font-weight:600;">✔ Adjunto en este correo</td></tr>`
    : `<tr><td>Comprobante</td><td style="color:#e67e22;">Pendiente de envío</td></tr>`;

  const contenido = `
    <p><strong>Nueva reserva recibida.</strong></p>
    <table class="tabla">
      <tr><td>Código</td><td>${reserva.codigo}</td></tr>
      <tr><td>Huésped</td><td>${reserva.nombre} ${reserva.apellido}</td></tr>
      <tr><td>Cédula / Pasaporte</td><td>${reserva.cedula}</td></tr>
      <tr><td>Correo</td><td>${reserva.correo}</td></tr>
      <tr><td>Teléfono</td><td>${reserva.telefono}</td></tr>
      <tr><td>País</td><td>${reserva.pais}</td></tr>
      <tr><td>Habitación</td><td>${reserva.habitacion}</td></tr>
      <tr><td>Llegada</td><td>${formatearFecha(reserva.fecha_entrada)}</td></tr>
      <tr><td>Salida</td><td>${formatearFecha(reserva.fecha_salida)}</td></tr>
      <tr><td>Noches</td><td>${reserva.noches}</td></tr>
      <tr><td>Huéspedes</td><td>${reserva.huespedes}</td></tr>
      <tr><td>Método de pago</td><td>${reserva.metodo_pago}</td></tr>
      ${filaComprobante}
      <tr class="total-fila"><td>Total</td><td>$${reserva.total.toFixed(2)}</td></tr>
    </table>
    ${reserva.mensaje_anfitrion ? `<p><strong>Mensaje del huésped:</strong> ${reserva.mensaje_anfitrion}</p>` : ''}`;

  const adjuntos = [];
  if (rutaComprobante) {
    adjuntos.push({
      path: rutaComprobante,
      filename: `comprobante-${reserva.codigo}${require('path').extname(rutaComprobante)}`,
    });
  }

  await transporte.sendMail({
    from: `"Estación del Sol Sistema" <${process.env.EMAIL_USER}>`,
    to: process.env.EMAIL_USER,
    subject: `🏨 Nueva reserva ${reserva.codigo} — ${reserva.nombre} ${reserva.apellido}`,
    html: plantillaBase(contenido),
    attachments: adjuntos,
  });
}

// ── Confirmación de check-in al huésped ───────────────────────────────────────
function escaparHtml(texto) {
  return String(texto ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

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

// ── Correo con datos bancarios al huésped ─────────────────────────────────────
async function enviarDatosBancarios({ correo, nombre, total, codigo }) {
  const transporte = crearTransporte();

  const banco1 = {
    nombre:   process.env.BANCO_1_NOMBRE       || '',
    tipo:     process.env.BANCO_1_TIPO_CUENTA  || '',
    cuenta:   process.env.BANCO_1_CUENTA       || '',
    titular:  process.env.BANCO_1_TITULAR      || '',
    cedula:   process.env.BANCO_1_CEDULA       || '',
  };
  const banco2 = {
    nombre:   process.env.BANCO_2_NOMBRE       || '',
    tipo:     process.env.BANCO_2_TIPO_CUENTA  || '',
    cuenta:   process.env.BANCO_2_CUENTA       || '',
    titular:  process.env.BANCO_2_TITULAR      || '',
    cedula:   process.env.BANCO_2_CEDULA       || '',
  };

  function blocoB(label, b) {
    return `
      <div style="background:#F4ECDE;border-radius:6px;padding:1.1rem 1.3rem;margin-bottom:0.85rem;font-size:0.92rem;line-height:1.9;">
        <div style="font-weight:700;color:#1B4965;margin-bottom:0.4rem;">${label}</div>
        <table style="border-collapse:collapse;width:100%;">
          <tr><td style="color:#5A6C7D;width:40%;">Banco</td><td style="font-weight:600;color:#2C3E50;">${b.nombre}</td></tr>
          <tr><td style="color:#5A6C7D;">Tipo de cuenta</td><td style="font-weight:600;color:#2C3E50;">${b.tipo}</td></tr>
          <tr><td style="color:#5A6C7D;">Número</td><td style="font-weight:600;color:#2C3E50;">${b.cuenta}</td></tr>
          <tr><td style="color:#5A6C7D;">Titular</td><td style="font-weight:600;color:#2C3E50;">${b.titular}</td></tr>
          <tr><td style="color:#5A6C7D;">Cédula</td><td style="font-weight:600;color:#2C3E50;">${b.cedula}</td></tr>
        </table>
      </div>`;
  }

  const contenido = `
    <p>Hola <strong>${nombre}</strong>,</p>
    <p>Aquí tienes los datos para completar tu pago por transferencia bancaria
       de tu reserva <strong>${codigo}</strong> por un total de <strong>$${Number(total).toFixed(2)}</strong>:</p>

    ${blocoB('Opción 1', banco1)}
    ${blocoB('Opción 2', banco2)}

    <p style="font-size:0.85rem;color:#5A6C7D;margin-top:1rem;">
      Una vez realizada la transferencia, vuelve al sitio y adjunta tu
      comprobante para confirmar tu reserva. El hotel verificará el pago
      y te enviará la confirmación final.
    </p>
    <p>¿Necesitas ayuda? Escríbenos al
      <a href="https://wa.me/593986721666" style="color:#D4A574;">+593 98 672 1666</a>.
    </p>`;

  await transporte.sendMail({
    from: `"Estación del Sol" <${process.env.EMAIL_USER}>`,
    to: correo,
    subject: `Datos para tu transferencia — Estación del Sol (${codigo})`,
    html: plantillaBase(contenido),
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
      <p><strong>Nombre:</strong> ${nombre}</p>
      <p><strong>Correo:</strong> ${correo}</p>
      <p><strong>Mensaje:</strong></p>
      <p>${mensaje}</p>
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
  enviarConfirmacionHuesped,
  enviarNotificacionHotel,
  enviarConfirmacionCheckin,
  enviarNotificacionCheckinHotel,
  enviarMensajeContacto,
  enviarDatosBancarios,
  enviarRecordatorioCheckout,
};
