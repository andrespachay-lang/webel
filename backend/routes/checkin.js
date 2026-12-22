/**
 * Rutas de check-in en línea
 *   POST /api/checkin   — registra el check-in con foto de cédula
 */

const express = require('express');
const multer  = require('multer');
const path    = require('path');
const fs      = require('fs');
const router  = express.Router();
const email     = require('../services/email');
const whatsapp  = require('../services/whatsapp');
const ocr       = require('../services/ocr');
const { UPLOADS_DIR } = require('../config/rutas');

// ── Configuración de Multer (subida de foto de cédula) ────────────────────────
const almacenamiento = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(UPLOADS_DIR, 'cedulas');
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const ext  = path.extname(file.originalname).toLowerCase();
    const nombre = `${Date.now()}-${req.body.codigo_reserva || 'sincodigo'}${ext}`;
    cb(null, nombre);
  },
});

const filtroArchivos = (req, file, cb) => {
  const tiposPermitidos = /jpeg|jpg|png|pdf/;
  const ext = tiposPermitidos.test(path.extname(file.originalname).toLowerCase());
  const mime = tiposPermitidos.test(file.mimetype);
  if (ext && mime) return cb(null, true);
  cb(new Error('Solo se permiten archivos JPG, PNG o PDF'));
};

const subida = multer({
  storage: almacenamiento,
  limits: { fileSize: 15 * 1024 * 1024 }, // 15 MB máximo
  fileFilter: filtroArchivos,
});

// Si la foto no sirve, no se rechaza el check-in: la página lo reenvía sin foto
function recibirFoto(req, res, next) {
  subida.single('foto_cedula')(req, res, (err) => {
    if (!err) return next();
    console.warn('[Checkin] Foto rechazada:', err.code || err.message);
    return res.status(422).json({
      reintentarSinFoto: true,
      motivo: err.code === 'LIMIT_FILE_SIZE' ? 'foto de más de 15 MB' : 'formato de foto no compatible',
    });
  });
}

// Resultado de la verificación de edad, en palabras para el hotel
function resumenVerificacion(v, fotoFallida) {
  if (!v) return { alerta: true, texto: `Sin foto${fotoFallida ? ` (${fotoFallida})` : ''}: pedir cédula al llegar` };
  if (v.ilegible) return { alerta: true, texto: 'No se pudo leer la fecha de nacimiento: revisar la foto' };
  if (!v.ok) return { alerta: true, texto: `POSIBLE MENOR DE EDAD (${v.edad} años según la foto): verificar en recepción` };
  return { alerta: false, texto: `Mayor de edad (${v.edad} años)` };
}

// ── POST /api/checkin ─────────────────────────────────────────────────────────
router.post('/', recibirFoto, async (req, res) => {
  const db = req.app.get('db');
  const b = req.body;
  const texto = (v) => String(v ?? '').trim();

  // Solo lo mínimo para saber quién es; todo lo demás se acepta como venga
  if (!texto(b.nombre) || !texto(b.cedula) || !texto(b.telefono)) {
    return res.status(400).json({ error: 'Necesitamos al menos tu nombre, cédula o pasaporte y teléfono.' });
  }

  const codigoFinal = texto(b.codigo_reserva) || `DIRECTO-${Date.now()}`;
  const reserva = (b.codigo_reserva &&
    db.prepare(`SELECT * FROM reservas WHERE codigo = ? AND estado != 'cancelada'`).get(b.codigo_reserva))
    || { habitacion: '-', fecha_entrada: '-', correo: null };

  // Un segundo envío de la misma reserva no es un error: el huésped ya está registrado
  const existente = db.prepare('SELECT id FROM checkins WHERE codigo_reserva = ?').get(codigoFinal);
  if (existente) {
    return res.status(200).json({ mensaje: '¡Tu check-in ya estaba registrado!', codigo_reserva: codigoFinal });
  }

  const fotoCedula = req.file ? req.file.filename : null;
  const fechaSalida = /^\d{4}-\d{2}-\d{2}$/.test(texto(b.fecha_salida)) ? texto(b.fecha_salida) : null;

  try {
    db.prepare(`
      INSERT INTO checkins (codigo_reserva, nombre, apellido, cedula, direccion, telefono, contacto_emergencia, hora_llegada, personas, solicitudes, foto_cedula, acepto_terminos, correo, fecha_salida)
      VALUES (@codigo_reserva, @nombre, @apellido, @cedula, @direccion, @telefono, @contacto_emergencia, @hora_llegada, @personas, @solicitudes, @foto_cedula, @acepto_terminos, @correo, @fecha_salida)
    `).run({
      codigo_reserva: codigoFinal,
      nombre: texto(b.nombre),
      apellido: texto(b.apellido),
      cedula: texto(b.cedula),
      direccion: texto(b.direccion),
      telefono: texto(b.telefono),
      contacto_emergencia: texto(b.contacto_emergencia),
      hora_llegada: texto(b.hora_llegada) || '15:00',
      personas: parseInt(b.personas, 10) || 1,
      solicitudes: texto(b.solicitudes) || null,
      foto_cedula: fotoCedula,
      acepto_terminos: b.acepto_terminos === 'true' || b.acepto_terminos === '1' ? 1 : 0,
      correo: texto(b.correo) || null,
      fecha_salida: fechaSalida,
    });
  } catch (err) {
    console.error('[Checkin] Error guardando:', err);
    return res.status(500).json({ error: 'No pudimos guardar tu check-in.' });
  }

  const checkin = db.prepare('SELECT * FROM checkins WHERE codigo_reserva = ?').get(codigoFinal);
  console.log(`[Checkin] Registrado ${codigoFinal}: ${checkin.nombre} ${checkin.apellido}${fotoCedula ? '' : ' (sin foto)'}`);

  // El huésped recibe la respuesta ya; la verificación y los avisos siguen después
  res.status(201).json({
    mensaje: '¡Check-in registrado! El anfitrión ya tiene tu información.',
    codigo_reserva: codigoFinal,
    hora_llegada: checkin.hora_llegada,
  });

  const correoHuesped = checkin.correo || reserva.correo;
  if (correoHuesped) {
    email.enviarConfirmacionCheckin(checkin, reserva, correoHuesped).catch(e => console.error('[Email checkin]', e.message));
  }

  const rutaFoto = fotoCedula ? path.join(UPLOADS_DIR, 'cedulas', fotoCedula) : null;
  const verificacion = rutaFoto ? await ocr.verificarCedula(rutaFoto) : null;
  const resumen = resumenVerificacion(verificacion, texto(b.foto_fallida));
  if (resumen.alerta) console.warn(`[Checkin] Revisar ${codigoFinal}: ${resumen.texto}`);

  email.enviarNotificacionCheckinHotel(checkin, reserva, rutaFoto, resumen).catch(e => console.error('[Email checkin hotel]', e.message));
  whatsapp.enviarWhatsApp(whatsapp.mensajeCheckin(checkin, reserva, resumen)).catch(e => console.error('[WA checkin]', e.message));
});

module.exports = router;
