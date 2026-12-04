const fs = require('fs');
const path = require('path');
const { AsyncLocalStorage } = require('node:async_hooks');
const mysql = require('mysql2/promise');
const config = require('../config');

let pool = null;
const contexto = new AsyncLocalStorage(); 

const opcionesBase = () => ({
  host: config.DB_HOST,
  port: config.DB_PORT,
  user: config.DB_USER,
  password: config.DB_PASSWORD,
  charset: 'utf8mb4',
  timezone: 'Z', 
  dateStrings: true, 
  decimalNumbers: true,
  multipleStatements: false,
  ...(config.DB_SSL ? { ssl: { rejectUnauthorized: true } } : {}),
});

const nombreSeguro = (n) => {
  if (!/^[A-Za-z0-9_]+$/.test(n)) throw new Error(`Nombre de base de datos no válido: "${n}" (usa solo letras, números y _)`);
  return n;
};

async function ejecutar(sql, params = []) {
  const conexion = contexto.getStore() || pool;
  const [resultado] = await conexion.query(sql, params);
  return resultado;
}

const db = {
  prepare(sql) {
    return {
      async get(...params) {
        const filas = await ejecutar(sql, params);
        return filas[0];
      },
      async all(...params) {
        return ejecutar(sql, params);
      },
      async run(...params) {
        const r = await ejecutar(sql, params);
        return { lastInsertRowid: r.insertId, changes: r.affectedRows };
      },
    };
  },
  async exec(sql) {
    await ejecutar(sql);
  },

  async transaccion(funcion) {
    if (contexto.getStore()) return funcion(); 
    const conexion = await pool.getConnection();
    try {
      await conexion.query('SET time_zone = "+00:00"');
      await conexion.beginTransaction();
      const resultado = await contexto.run(conexion, funcion);
      await conexion.commit();
      return resultado;
    } catch (error) {
      try { await conexion.rollback(); } catch {}
      throw error;
    } finally {
      conexion.release();
    }
  },
  
  esDuplicado(error) {
    return error && (error.code === 'ER_DUP_ENTRY' || error.errno === 1062);
  },
  async cerrar() {
    if (pool) await pool.end();
    pool = null;
  },
  archivoBD: '',
};

function sentencias(texto) {
  return texto
    .replace(/--.*$/gm, '') 
    .split(';').map((s) => s.trim()).filter(Boolean);
}

async function agregarColumna(tabla, columna, definicion) {
  const hay = await db.prepare(
    'SELECT 1 x FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?'
  ).get(tabla, columna);
  if (!hay) await db.exec(`ALTER TABLE ${tabla} ADD COLUMN ${columna} ${definicion}`);
}

async function iniciar() {
  if (pool) return db;
  const nombre = nombreSeguro(config.DB_NAME);

  let admin;
  try {
    admin = await mysql.createConnection(opcionesBase());
  } catch (error) {
    const denegado = error.code === 'ER_ACCESS_DENIED_ERROR' || error.code === 'ER_ACCESS_DENIED_NO_PASSWORD_ERROR';
    const e = new Error(
      denegado
        ? `MySQL rechazó el usuario "${config.DB_USER}" (${error.code}).\n   → Revisa DB_USER y DB_PASSWORD en el archivo .env (en XAMPP el usuario es "root" y la contraseña va vacía, salvo que la hayas cambiado).`
        : `No se pudo conectar a MySQL en ${config.DB_HOST}:${config.DB_PORT} (${error.code || error.message}).\n   → Abre el Panel de Control de XAMPP y pulsa "Start" en MySQL (debe ponerse en verde). Si usas otro puerto, cámbialo en DB_PORT del archivo .env.`
    );
    e.codigo = 'DB_NO_CONECTA';
    throw e;
  }
  try {
    if (config.DB_REINICIAR) await admin.query(`DROP DATABASE IF EXISTS \`${nombre}\``);
    await admin.query(`CREATE DATABASE IF NOT EXISTS \`${nombre}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  } finally {
    await admin.end();
  }

  pool = mysql.createPool({ ...opcionesBase(), database: nombre, connectionLimit: 10 });
  pool.on('connection', (c) => c.query('SET time_zone = "+00:00"'));
  db.archivoBD = `MySQL ${config.DB_HOST}:${config.DB_PORT}/${nombre}`;

  for (const s of sentencias(fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8'))) await db.exec(s);

  await agregarColumna('pagos', 'metodo', 'VARCHAR(10) NULL');
  await agregarColumna('usuarios', 'creado', 'DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP');
  await agregarColumna('usuarios', 'correo_clave', 'VARCHAR(254) NULL UNIQUE');
  return db;
}

module.exports = db;
module.exports.iniciar = iniciar;
