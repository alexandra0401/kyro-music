/**
 * Pasa las cuentas y datos de la base de datos ANTIGUA (archivo kyro.db, SQLite) a MySQL (XAMPP).
 *
 * Uso:   npm run migrar                          (usa backend/kyro.db)
 *        node scripts/migrar-sqlite-a-mysql.js C:/ruta/a/kyro.db
 *        node scripts/migrar-sqlite-a-mysql.js kyro.db --reemplazar   (si MySQL ya tiene datos de Kyro, los borra primero)
 *
 * Copia todo: usuarios (con su saldo, rol y fecha de registro), canciones, historial, pagos, ajustes...
 * El archivo kyro.db NO se modifica ni se borra.
 */
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const config = require('../src/config');
const { correoClave } = require('../src/utils/ayudas');

const TABLAS = [
  'generos', 'albumes', 'canciones', 'usuarios', 'transacciones', 'reproducciones', 'paquetes',
  'pagos', 'partidas', 'ganancias_juego', 'configuracion', 'tokens_revocados', 'reset_tokens', 'auditoria',
];

async function migrar(archivo, { reemplazar = false } = {}) {
  if (!fs.existsSync(archivo)) throw new Error(`No encuentro el archivo ${archivo}`);
  const viejo = new DatabaseSync(archivo, { readOnly: true });
  if (reemplazar) config.DB_REINICIAR = true;

  const db = require('../src/db/conexion');
  await db.iniciar();
  config.DB_REINICIAR = false; // solo se borra una vez
  const hayDatos = await db.prepare('SELECT 1 x FROM usuarios LIMIT 1').get();
  if (hayDatos) {
    await db.cerrar();
    throw new Error('La base de datos MySQL ya tiene cuentas. Si quieres reemplazarlas, ejecuta de nuevo agregando --reemplazar');
  }

  const resumen = {};
  await db.transaccion(async () => {
    await db.exec('SET FOREIGN_KEY_CHECKS = 0');
    for (const tabla of TABLAS) {
      const existe = viejo.prepare("SELECT 1 x FROM sqlite_master WHERE type = 'table' AND name = ?").get(tabla);
      if (!existe) continue;
      const columnasNuevas = (await db.prepare(
        'SELECT column_name c FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ?'
      ).all(tabla)).map((f) => f.c);
      const columnasViejas = viejo.prepare(`PRAGMA table_info(${tabla})`).all().map((c) => c.name);
      const comunes = columnasViejas.filter((c) => columnasNuevas.includes(c));
      const filas = viejo.prepare(`SELECT * FROM ${tabla}`).all();

      for (const fila of filas) {
        if (tabla === 'usuarios') {
          fila.correo_clave = fila.correo_clave || correoClave(fila.correo);
          if (!fila.creado) {
            const primera = viejo.prepare('SELECT MIN(fecha) f FROM transacciones WHERE id_usuario = ?').get(fila.id_usuario);
            fila.creado = (primera && primera.f) || new Date().toISOString().slice(0, 19).replace('T', ' ');
          }
        }
        const cols = tabla === 'usuarios' ? [...new Set([...comunes, 'correo_clave', 'creado'])] : comunes;
        const sql = `INSERT INTO ${tabla}(${cols.map((c) => '`' + c + '`').join(',')}) VALUES(${cols.map(() => '?').join(',')})`;
        await db.prepare(sql).run(...cols.map((c) => (fila[c] === undefined ? null : fila[c])));
      }
      resumen[tabla] = filas.length;
    }
    await db.exec('SET FOREIGN_KEY_CHECKS = 1');
  });
  viejo.close();

  // Si la base vieja no tenía todos los ajustes o géneros, se completan.
  const { cargarDatosIniciales, asegurarGenerosAdicionales } = require('../src/db/datos-iniciales');
  await cargarDatosIniciales();
  await asegurarGenerosAdicionales();
  await db.cerrar();
  return resumen;
}

module.exports = { migrar };

if (require.main === module) {
  const args = process.argv.slice(2);
  const archivo = args.find((a) => !a.startsWith('--')) || path.join(__dirname, '..', 'kyro.db');
  migrar(archivo, { reemplazar: args.includes('--reemplazar') })
    .then((r) => {
      console.log('✅ Migración terminada. Filas copiadas:');
      for (const [t, n] of Object.entries(r)) console.log(`   ${t.padEnd(16)} ${n}`);
      console.log('\nAhora inicia Kyro con: npm start');
    })
    .catch((e) => {
      console.error('\n❌ ' + e.message + '\n');
      process.exit(1);
    });
}
