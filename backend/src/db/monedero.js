const db = require('./conexion');
const { crearError } = require('../utils/errores');

const transaccion = (funcion) => db.transaccion(funcion);

async function configuracion() {
  const filas = await db.prepare('SELECT clave, valor FROM configuracion').all();
  return Object.fromEntries(filas.map((f) => [f.clave, f.valor]));
}

function moverMonedas(idUsuario, monto, tipo, motivo, referencia = null) {
  return transaccion(async () => {
    if (referencia && (await db.prepare('SELECT 1 x FROM transacciones WHERE referencia = ?').get(referencia))) {
      return { repetido: true };
    }

    const fila = await db.prepare('SELECT saldo_monedas s FROM usuarios WHERE id_usuario = ? FOR UPDATE').get(idUsuario);
    const saldoActual = fila.s;

    if (saldoActual + monto < 0) {
      throw crearError(402, 'Saldo insuficiente. Juega en la Arena o recarga con dinero real.', {
        opciones: ['arena', 'recarga'],
      });
    }

    await db.prepare('UPDATE usuarios SET saldo_monedas = saldo_monedas + ? WHERE id_usuario = ?').run(monto, idUsuario);
    try {
      await db.prepare(
        'INSERT INTO transacciones(id_usuario, tipo, monto_monedas, motivo, referencia) VALUES(?,?,?,?,?)'
      ).run(idUsuario, tipo, monto, motivo, referencia);
    } catch (e) {
      if (db.esDuplicado(e)) return { repetido: true }; 
      throw e;
    }
    return { repetido: false, saldo: saldoActual + monto };
  });
}

module.exports = { transaccion, configuracion, moverMonedas };
