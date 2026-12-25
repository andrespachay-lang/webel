/**
 * Rutas de reservas
 *   POST /api/reservas                — recibe la solicitud y avisa al hotel por correo y WhatsApp
 *   GET  /api/reservas/disponibilidad/ocupadas — rangos ocupados de una habitación
 *
 * No hay cobro en línea: el hotel confirma con el enlace que recibe (routes/gestion.js)
 * y coordina el pago por WhatsApp.
 */

const express  = require('express');
const router   = express.Router();
const { HABITACIONES, HORAS_APARTADO, SQL_OCUPA, generarCodigo, calcularTotal } = require('../models/Reserva');
const { ahoraEcuador } = require('../services/recordatorioCheckout');
const { enlaceGestion } = require('../services/enlaces');
const whatsapp = require('../services/whatsapp');
const email    = require('../services/email');

const MAX_NOCHES = 60;
const MAX_HABITACIONES = 7;
const ES_FECHA = /^\d{4}-\d{2}-\d{2}$/;
const texto = (v, max = 200) => String(v ?? '').trim().slice(0, max);

// Devuelve { fila } o { error }
function validarItem(item, hoy) {
  const hab = Object.hasOwn(HABITACIONES, item?.habitacion) ? HABITACIONES[item.habitacion] : null;
  if (!hab) return { error: 'La habitación elegida no existe.' };

  const { habitacion, fecha_entrada, fecha_salida } = item;
  if (!ES_FECHA.test(fecha_entrada) || !ES_FECHA.test(fecha_salida)
      || isNaN(new Date(fecha_entrada)) || isNaN(new Date(fecha_salida)) || fecha_salida <= fecha_entrada) {
    return { error: 'Revisa las fechas: la salida debe ser después de la llegada.' };
  }
  if (fecha_entrada < hoy) return { error: 'La fecha de llegada ya pasó. Elige otra.' };

  const adultos = parseInt(item.adultos, 10);
  const edades = (Array.isArray(item.edades) ? item.edades : [])
    .map(e => (Number.isInteger(e) && e >= 0 && e <= 17 ? e : null));
  const huespedes = adultos + edades.length;
  if (!(adultos >= 1) || huespedes > hab.capacidad) {
    return { error: `La habitación ${habitacion} acepta máximo ${hab.capacidad} huéspedes.` };
  }

  const mascota = item.mascota === true;
  const precios = calcularTotal({ adultos, edades, mascota }, fecha_entrada, fecha_salida);
  if (precios.noches > MAX_NOCHES) return { error: `Para más de ${MAX_NOCHES} noches escríbenos por WhatsApp.` };

  const detalles = [
    `${adultos} ${adultos === 1 ? 'adulto' : 'adultos'}`,
    edades.length && `${edades.length} ${edades.length === 1 ? 'niño' : 'niños'} (${edades.map(e => e === null ? 'edad sin indicar' : `${e} años`).join(', ')})`,
    mascota && 'con mascota',
  ].filter(Boolean).join(' · ');

  return { fila: { habitacion, fecha_entrada, fecha_salida, huespedes, detalles, ...precios } };
}

router.post('/', async (req, res) => {
  const db = req.app.get('db');
  const b = req.body || {};

  const nombre   = texto(b.nombre, 120);
  const telefono = texto(b.telefono, 40);
  const correo   = texto(b.correo, 120);
  if (!nombre || telefono.replace(/\D/g, '').length < 7) {
    return res.status(400).json({ error: 'Necesitamos tu nombre y un número de WhatsApp válido.' });
  }
  if (correo && !/^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]{2,}$/.test(correo)) {
    return res.status(400).json({ error: 'El correo no parece válido. Corrígelo o déjalo vacío.' });
  }
  if (!Array.isArray(b.items) || !b.items.length || b.items.length > MAX_HABITACIONES) {
    return res.status(400).json({ error: 'Elige al menos una habitación.' });
  }

  const { fecha: hoy } = ahoraEcuador();
  const filas = [];
  for (const item of b.items) {
    const { fila, error } = validarItem(item, hoy);
    if (error) return res.status(400).json({ error });
    if (filas.some(f => f.habitacion === fila.habitacion && f.fecha_entrada < fila.fecha_salida && f.fecha_salida > fila.fecha_entrada)) {
      return res.status(400).json({ error: `La habitación ${fila.habitacion} está repetida en las mismas fechas.` });
    }
    filas.push(fila);
  }

  // Si la página reintenta el mismo envío, se devuelve la solicitud ya guardada
  const idEnvio = texto(b.id_envio, 64) || null;

  const guardar = db.transaction(() => {
    const previa = idEnvio && db.prepare('SELECT grupo_id FROM reservas WHERE id_envio = ? LIMIT 1').get(idEnvio);
    if (previa) return { codigo: previa.grupo_id, repetida: true };

    for (const f of filas) {
      const ocupada = db.prepare(`
        SELECT id FROM reservas
        WHERE habitacion = ? AND ${SQL_OCUPA} AND fecha_entrada < ? AND fecha_salida > ?
      `).get(f.habitacion, f.fecha_salida, f.fecha_entrada);
      if (ocupada) return { ocupada: f.habitacion };
    }

    const codigo = generarCodigo(db);
    filas.forEach((f, i) => {
      db.prepare(`
        INSERT INTO reservas
          (codigo, grupo_id, id_envio, habitacion, fecha_entrada, fecha_salida, noches, huespedes, detalles,
           nombre, apellido, cedula, telefono, pais, correo, metodo_pago,
           subtotal, iva, total, mensaje_anfitrion, estado, acepta_marketing)
        VALUES
          (@codigo, @grupo_id, @id_envio, @habitacion, @fecha_entrada, @fecha_salida, @noches, @huespedes, @detalles,
           @nombre, '', '', @telefono, '', @correo, 'Por coordinar',
           @subtotal, @iva, @total, @mensaje, 'pendiente_confirmacion', @marketing)
      `).run({
        ...f,
        codigo: filas.length === 1 ? codigo : `${codigo}-${i + 1}`,
        grupo_id: codigo, id_envio: idEnvio, nombre, telefono, correo,
        mensaje: texto(b.mensaje, 1000) || null,
        marketing: b.acepta_marketing === true && correo ? 1 : 0,
      });
    });
    return { codigo };
  });

  let resultado;
  try {
    resultado = guardar.immediate();
  } catch (err) {
    console.error('[Reserva] Error guardando:', err);
    return res.status(500).json({ error: 'No pudimos guardar tu solicitud.' });
  }
  if (resultado.ocupada) {
    return res.status(409).json({ error: `La habitación ${resultado.ocupada} ya no está disponible en esas fechas. Elige otras fechas u otra habitación.` });
  }

  const { codigo, repetida } = resultado;
  res.status(repetida ? 200 : 201).json({ codigo, estado: 'pendiente_confirmacion', horas_apartado: HORAS_APARTADO });
  if (repetida) return;

  const reservas = db.prepare('SELECT * FROM reservas WHERE grupo_id = ? ORDER BY id').all(codigo);
  console.log(`[Reserva] Solicitud ${codigo}: ${reservas.length} habitación(es)`);

  const url = enlaceGestion(codigo);
  email.enviarNotificacionHotel(reservas, url).catch(e => console.error('[Email hotel]', e.message));
  whatsapp.enviarWhatsApp(whatsapp.mensajeNuevaReserva(reservas, url)).catch(e => console.error('[WA]', e.message));
  if (correo) email.enviarSolicitudHuesped(reservas).catch(e => console.error('[Email]', e.message));
});

// ── GET /api/reservas/disponibilidad/ocupadas ─────────────────────────────────
router.get('/disponibilidad/ocupadas', (req, res) => {
  const db = req.app.get('db');
  const { habitacion } = req.query;
  if (!Object.hasOwn(HABITACIONES, habitacion)) {
    return res.status(400).json({ error: 'La habitación no existe' });
  }
  const rangos = db.prepare(`
    SELECT fecha_entrada, fecha_salida FROM reservas
    WHERE habitacion = ? AND ${SQL_OCUPA} AND fecha_salida >= ?
    ORDER BY fecha_entrada
  `).all(habitacion, ahoraEcuador().fecha);
  return res.json({ habitacion, rangos });
});

module.exports = router;
