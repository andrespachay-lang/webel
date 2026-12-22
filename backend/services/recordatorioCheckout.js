/**
 * Recordatorio de checkout: correo a las 10:00 (hora de Ecuador) del día de salida.
 *
 * Hostinger apaga la app tras 5 minutos sin visitas, así que un temporizador interno
 * no basta: una tarea programada (cron) de Hostinger llama a GET /api/recordatorios/checkout
 * cada 15 minutos. Fuera de la ventana de 10:00 a 10:59 la llamada no hace nada.
 */

const email = require('./email');

const HORA_RECORDATORIO = 10; // 1 hora antes del checkout (11:00)

// Ecuador continental: UTC-5 todo el año, sin horario de verano
function ahoraEcuador() {
  const d = new Date(Date.now() - 5 * 60 * 60 * 1000);
  return { fecha: d.toISOString().slice(0, 10), hora: d.getUTCHours() };
}

async function verificarYEnviar(db) {
  const { fecha, hora } = ahoraEcuador();
  if (hora !== HORA_RECORDATORIO) return { enviados: 0, fueraDeHorario: true };

  const pendientes = db.prepare(`
    SELECT * FROM checkins
    WHERE fecha_salida = ? AND correo IS NOT NULL AND correo != '' AND recordatorio_enviado = 0
  `).all(fecha);

  let enviados = 0;
  for (const checkin of pendientes) {
    // Se marca antes de enviar: si dos procesos corren a la vez, solo uno lo envía
    const reservado = db.prepare(`UPDATE checkins SET recordatorio_enviado = 1 WHERE id = ? AND recordatorio_enviado = 0`).run(checkin.id);
    if (reservado.changes !== 1) continue;
    try {
      await email.enviarRecordatorioCheckout(checkin);
      enviados++;
      console.log(`[Recordatorio] Enviado a ${checkin.correo} (${checkin.nombre} ${checkin.apellido})`);
    } catch (err) {
      db.prepare(`UPDATE checkins SET recordatorio_enviado = 0 WHERE id = ?`).run(checkin.id);
      console.error(`[Recordatorio] Error enviando a ${checkin.correo}:`, err.message);
    }
  }
  return { enviados };
}

function iniciarRecordatorios(db) {
  const revisar = () => verificarYEnviar(db).catch(e => console.error('[Recordatorio]', e.message));
  revisar();
  setInterval(revisar, 5 * 60 * 1000);
}

module.exports = { iniciarRecordatorios, verificarYEnviar, ahoraEcuador };
