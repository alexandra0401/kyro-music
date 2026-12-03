const db = require('./conexion');
const { transaccion, configuracion, moverMonedas } = require('./monedero');
const { cargarDatosIniciales, asegurarGenerosAdicionales } = require('./datos-iniciales');

async function iniciar() {
  await db.iniciar();
  await cargarDatosIniciales();
  await asegurarGenerosAdicionales(); 
  return db;
}

module.exports = { db, iniciar, transaccion, configuracion, moverMonedas, esDuplicado: db.esDuplicado };
