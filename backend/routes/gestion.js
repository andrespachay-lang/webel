/**
 * Página privada del hotel para confirmar o rechazar una solicitud.
 *   GET  /api/gestion/:codigo?f=firma — muestra la solicitud (abrirla no cambia nada)
 *   POST /api/gestion/:codigo         — accion=confirmar | rechazar
 */

const express = require('express');
const router  = express.Router();
const { firmaValida, numeroWhatsApp, SITIO } = require('../services/enlaces');
const { totalConTransferencia } = require('../models/Reserva');
const email = require('../services/email');

const e = email.escaparHtml;
const ESTADOS = { pendiente_confirmacion: 'Por confirmar', pendiente: 'Pendiente', confirmada: 'Confirmada', cancelada: 'Rechazada' };

function pagina(titulo, cuerpo) {
  return `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow"><title>${e(titulo)}</title><style>
body{font-family:system-ui,sans-serif;background:#FAF6F0;color:#2C3E50;margin:0;padding:1.25rem;line-height:1.5}
main{max-width:480px;margin:0 auto;background:#fff;border-radius:12px;padding:1.5rem;box-shadow:0 2px 12px rgba(0,0,0,.08)}
h1{font:400 1.4rem Georgia,serif;color:#1B4965;margin:0 0 .25rem}.estado{display:inline-block;background:#F4ECDE;border-radius:99px;padding:.2rem .8rem;font-size:.85rem;margin-bottom:1rem}
.hab{border-top:1px solid #E8D5B7;padding:.75rem 0}.total{border-top:2px solid #1B4965;padding-top:.75rem;font-weight:600}
.aviso{background:#FDECEA;color:#922B21;border-radius:8px;padding:.75rem 1rem;margin:1rem 0}
button,.btn{display:block;box-sizing:border-box;width:100%;padding:.95rem;border:0;border-radius:99px;font:600 1rem system-ui;text-align:center;text-decoration:none;cursor:pointer;margin-top:.75rem}
.si{background:#1B4965;color:#fff}.no{background:none;color:#922B21;border:1px solid #922B21}.wa{background:#1DA851;color:#fff}
</style></head><body><main>${cuerpo}</main></body></html>`;
}

function buscar(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const codigo = req.params.codigo;
  const firma = req.method === 'POST' ? req.body.f : req.query.f;
  const filas = firmaValida(codigo, firma)
    ? req.app.get('db').prepare('SELECT * FROM reservas WHERE grupo_id = ? ORDER BY id').all(codigo) : [];
  if (!filas.length) {
    res.status(404).send(pagina('Enlace no válido', '<h1>Enlace no válido</h1><p>Abre el enlace completo desde el correo o WhatsApp de la solicitud.</p>'));
    return null;
  }
  return { codigo, firma, filas };
}

function detalle({ codigo, firma, filas }, aviso = '') {
  const r = filas[0];
  const total = filas.reduce((s, f) => s + f.total, 0);
  const conTransferencia = totalConTransferencia(filas.reduce((s, f) => s + f.subtotal, 0));
  const mensajes = {
    confirmada: `Hola ${r.nombre}, tu reserva ${codigo} en Estación del Sol está confirmada. Para agilizar tu llegada, completa tu check-in aquí: ${SITIO}/checkin.html`,
    cancelada: `Hola ${r.nombre}, gracias por escribir a Estación del Sol. No tenemos disponibilidad para tu solicitud ${codigo}. ¿Te ayudo a buscar otras fechas?`,
  };
  const saludo = mensajes[r.estado] || `Hola ${r.nombre}, recibimos tu solicitud ${codigo} en Estación del Sol. Total: $${total.toFixed(2)}, o $${conTransferencia.toFixed(2)} pagando por transferencia.`;
  const boton = (accion, clase, txt) => `<form method="post"><input type="hidden" name="f" value="${e(firma)}"><input type="hidden" name="accion" value="${accion}"><button class="${clase}">${txt}</button></form>`;

  return pagina(`Solicitud ${codigo}`, `
    <h1>${e(r.nombre)}</h1><div class="estado">${e(codigo)} · ${ESTADOS[r.estado] || e(r.estado)}</div>
    ${aviso ? `<div class="aviso">${e(aviso)}</div>` : ''}
    <p>Tel. ${e(r.telefono)}${r.correo ? `<br>${e(r.correo)}` : '<br>No dejó correo: avísale por WhatsApp'}</p>
    ${filas.map(f => `<div class="hab"><strong>Habitación ${e(f.habitacion)}</strong><br>${email.formatearFecha(f.fecha_entrada)} a ${email.formatearFecha(f.fecha_salida)} · ${f.noches} ${f.noches === 1 ? 'noche' : 'noches'}<br>${e(f.detalles || `${f.huespedes} huéspedes`)}</div>`).join('')}
    ${r.mensaje_anfitrion ? `<div class="hab"><em>${e(r.mensaje_anfitrion)}</em></div>` : ''}
    <div class="total">Total $${total.toFixed(2)} · por transferencia $${conTransferencia.toFixed(2)}</div>
    ${r.estado !== 'confirmada' ? boton('confirmar', 'si', 'Confirmar reserva') : ''}
    <a class="btn wa" href="https://wa.me/${numeroWhatsApp(r.telefono)}?text=${encodeURIComponent(saludo)}">Escribir por WhatsApp</a>
    ${r.estado !== 'cancelada' ? boton('rechazar', 'no', r.estado === 'confirmada' ? 'Cancelar reserva' : 'Rechazar') : ''}`);
}

router.get('/:codigo', (req, res) => {
  const s = buscar(req, res);
  if (s) res.send(detalle(s));
});

router.post('/:codigo', (req, res) => {
  const s = buscar(req, res);
  if (!s) return;
  const db = req.app.get('db');
  const estado = { confirmar: 'confirmada', rechazar: 'cancelada' }[req.body.accion];
  if (!estado) return res.status(400).send(detalle(s, 'Acción no reconocida.'));

  if (estado === 'confirmada') {
    for (const f of s.filas) {
      const choque = db.prepare(`
        SELECT codigo, nombre FROM reservas
        WHERE habitacion = ? AND estado IN ('confirmada', 'pendiente') AND grupo_id IS NOT ? AND fecha_entrada < ? AND fecha_salida > ?
      `).get(f.habitacion, s.codigo, f.fecha_salida, f.fecha_entrada);
      if (choque) return res.status(409).send(detalle(s, `No se confirmó: la habitación ${f.habitacion} ya está confirmada para ${choque.nombre} (${choque.codigo}) en esas fechas.`));
    }
  }

  const cambio = db.prepare('UPDATE reservas SET estado = ? WHERE grupo_id = ? AND estado != ?').run(estado, s.codigo, estado);
  s.filas = db.prepare('SELECT * FROM reservas WHERE grupo_id = ? ORDER BY id').all(s.codigo);
  if (cambio.changes) {
    console.log(`[Reserva] ${s.codigo} → ${estado}`);
    if (estado === 'confirmada' && s.filas[0].correo) {
      email.enviarConfirmacionHuesped(s.filas).catch(err => console.error('[Email]', err.message));
    }
  }
  res.send(detalle(s));
});

module.exports = router;
