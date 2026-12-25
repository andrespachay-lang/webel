/**
 * Modelo Reserva — inicializa la tabla y expone métodos de acceso a datos
 */

// Habitaciones del hotel con capacidad máxima
const HABITACIONES = {
  A1: { capacidad: 5, vista: 'mar',      piso: 'Segundo piso' },
  B1: { capacidad: 3, vista: 'piscina',  piso: 'Primer piso alto' },
  B2: { capacidad: 5, vista: 'piscina',  piso: 'Primer piso alto' },
  B3: { capacidad: 3, vista: 'montaña',  piso: 'Distintos niveles' },
  B4: { capacidad: 3, vista: 'montaña',  piso: 'Distintos niveles' },
  B5: { capacidad: 4, vista: 'montaña',  piso: 'Distintos niveles' },
  B6: { capacidad: 4, vista: 'mar',      piso: 'Segundo piso' },
};

const PRECIO_POR_PERSONA_NOCHE = 20;  // USD
const IVA = 0.15;

function crearTablaReservas(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS reservas (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      codigo           TEXT    NOT NULL UNIQUE,
      habitacion       TEXT    NOT NULL,
      fecha_entrada    TEXT    NOT NULL,
      fecha_salida     TEXT    NOT NULL,
      noches           INTEGER NOT NULL,
      huespedes        INTEGER NOT NULL,
      nombre           TEXT    NOT NULL,
      apellido         TEXT    NOT NULL,
      cedula           TEXT    NOT NULL,
      telefono         TEXT    NOT NULL,
      pais             TEXT    NOT NULL,
      correo           TEXT    NOT NULL,
      metodo_pago      TEXT    NOT NULL,
      subtotal         REAL    NOT NULL,
      iva              REAL    NOT NULL,
      total            REAL    NOT NULL,
      estado            TEXT    NOT NULL DEFAULT 'pendiente_confirmacion',
      mensaje_anfitrion TEXT,
      comprobante_pago  TEXT,
      acepta_marketing  INTEGER NOT NULL DEFAULT 0,
      grupo_id          TEXT,
      creado_en         TEXT    NOT NULL DEFAULT (datetime('now'))
    )
  `);

  // Migración: agrega columnas nuevas a bases de datos ya existentes
  const columnas = db.prepare(`PRAGMA table_info(reservas)`).all().map(c => c.name);
  const nuevas = {
    acepta_marketing: `ALTER TABLE reservas ADD COLUMN acepta_marketing INTEGER NOT NULL DEFAULT 0`,
    grupo_id:         `ALTER TABLE reservas ADD COLUMN grupo_id TEXT`,
    detalles:         `ALTER TABLE reservas ADD COLUMN detalles TEXT`,
    id_envio:         `ALTER TABLE reservas ADD COLUMN id_envio TEXT`,
  };
  for (const [columna, sql] of Object.entries(nuevas)) {
    if (!columnas.includes(columna)) db.exec(sql);
  }
}

function generarCodigo(db) {
  const año = new Date().getFullYear();
  // Busca el último número usado este año
  const fila = db.prepare(
    `SELECT codigo FROM reservas WHERE codigo LIKE 'EDS-${año}-%' ORDER BY id DESC LIMIT 1`
  ).get();

  let siguiente = 1;
  if (fila) {
    const partes = fila.codigo.split('-');
    siguiente = parseInt(partes[2], 10) + 1;
  }
  return `EDS-${año}-${String(siguiente).padStart(4, '0')}`;
}

const DESCUENTO_TRANSFERENCIA = 0.05;
const PRECIO_MINIMO_NOCHE = 25; // tarifa de quien viaja solo; también es el mínimo por habitación
const PRECIO_MASCOTA_NOCHE = 5;

// Una solicitud aparta la habitación este tiempo; después se libera si el hotel no la confirmó
const HORAS_APARTADO = 24;
const SQL_OCUPA = `(estado IN ('confirmada', 'pendiente')
  OR (estado = 'pendiente_confirmacion' AND creado_en > datetime('now', '-${HORAS_APARTADO} hours')))`;

const redondear = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

// Mismas reglas que calcularSubtotal() en frontend/index.html
function calcularTotal({ adultos, edades = [], mascota = false }, fechaEntrada, fechaSalida) {
  const noches = Math.round((new Date(fechaSalida) - new Date(fechaEntrada)) / 86400000);
  let porNoche = adultos * PRECIO_POR_PERSONA_NOCHE;
  let gratisUsado = false;
  for (const edad of edades) {
    if (edad !== null && edad <= 5 && !gratisUsado) gratisUsado = true;
    else if (edad !== null && edad <= 10) porNoche += PRECIO_POR_PERSONA_NOCHE / 2;
    else porNoche += PRECIO_POR_PERSONA_NOCHE;
  }
  porNoche = Math.max(PRECIO_MINIMO_NOCHE, porNoche) + (mascota ? PRECIO_MASCOTA_NOCHE : 0);
  const subtotal = redondear(porNoche * noches);
  const iva = redondear(subtotal * IVA);
  return { noches, subtotal, iva, total: redondear(subtotal + iva) };
}

function totalConTransferencia(subtotal) {
  return redondear(subtotal * (1 - DESCUENTO_TRANSFERENCIA) * (1 + IVA));
}

module.exports = {
  HABITACIONES,
  HORAS_APARTADO,
  SQL_OCUPA,
  crearTablaReservas,
  generarCodigo,
  calcularTotal,
  totalConTransferencia,
};
