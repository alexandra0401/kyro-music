const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { DatabaseSync } = require('node:sqlite');
const config = require('../src/config');

const base = {
  ES_PRODUCCION: true, APP_URL: 'https://kyro.example.com', JWT_SECRET: 'a'.repeat(40), DATA_KEY: 'b'.repeat(40), CODIGO_ADMIN: 'Codigo-Admin-77',
  ADMIN_PASSWORD: 'UnaClaveMuyLarga#77', PASARELA: 'wompi', WOMPI_PUBLIC_KEY: 'pub', WOMPI_INTEGRITY_SECRET: 'i', WOMPI_EVENTS_SECRET: 'e',
  GOOGLE_CLIENT_ID: 'x', RESEND_API_KEY: 'x', TRUST_PROXY: '1',
};

test('producción: una configuración completa no da errores ni avisos', () => {
  const r = config.validarConfiguracion(base);
  assert.deepEqual(r, { errores: [], avisos: [] });
});

test('producción: se niega a arrancar con secretos faltantes, clave de ejemplo, sandbox o http', () => {
  const errores = (cambios) => config.validarConfiguracion({ ...base, ...cambios }).errores.length;
  assert.ok(errores({ JWT_SECRET: '' }));
  assert.ok(errores({ DATA_KEY: 'corta' }));
  assert.ok(errores({ ADMIN_PASSWORD: 'Admin#2026' }));
  assert.ok(errores({ PASARELA: 'sandbox' }), 'la pasarela de prueba necesita permiso explícito en producción');
  assert.equal(errores({ PASARELA: 'sandbox', PERMITIR_PASARELA_PRUEBA: true }), 0, 'con el permiso explícito sí arranca');
  assert.ok(errores({ WOMPI_EVENTS_SECRET: '' }));
  assert.ok(errores({ APP_URL: 'http://kyro.example.com' }));
  assert.equal(config.validarConfiguracion({ ...base, GOOGLE_CLIENT_ID: '', RESEND_API_KEY: '' }).avisos.length, 2);
  assert.deepEqual(config.validarConfiguracion({ ES_PRODUCCION: false }), { errores: [], avisos: [] });
});

test('migración: las cuentas del kyro.db antiguo (SQLite) pasan a MySQL sin perder datos', async () => {
  process.env.DB_NAME = 'kyro_test_migracion';
  config.DB_NAME = 'kyro_test_migracion';
  config.DB_REINICIAR = true;
  const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'kyro-mig-'));
  const archivo = path.join(carpeta, 'kyro.db');
  const viejo = new DatabaseSync(archivo);
  viejo.exec(fs.readFileSync(path.join(__dirname, 'fixtures', 'schema-sqlite-v18.sql'), 'utf8'));
  viejo.exec(`
    ALTER TABLE usuarios ADD COLUMN creado TEXT;
    ALTER TABLE usuarios ADD COLUMN correo_clave TEXT;
    INSERT INTO usuarios(id_usuario, nombre, correo, password_hash, rol, saldo_monedas, ultimo_bono, creado)
      VALUES(1, 'Ana', 'ana.p@gmail.com', 'hash1', 'oyente', 17, '2026-11-01', '2026-10-05 14:30:00');
    INSERT INTO usuarios(id_usuario, nombre, correo, password_hash, rol, saldo_monedas) VALUES(2, 'Admin', 'admin@kyro.com', 'hash2', 'admin', 3);
    INSERT INTO transacciones(id_usuario, tipo, monto_monedas, motivo, referencia, fecha) VALUES(1, 'BIENVENIDA', 20, 'Monedas de bienvenida', NULL, '2026-10-05 14:30:00');
    INSERT INTO configuracion VALUES('costo_cancion', 1), ('tope_diario', 6);
  `);
  viejo.close();

  const { migrar } = require('../scripts/migrar-sqlite-a-mysql');
  const resumen = await migrar(archivo);
  assert.equal(resumen.usuarios, 2);

  const db = require('../src/db/conexion');
  await db.iniciar();
  const ana = await db.prepare("SELECT * FROM usuarios WHERE nombre = 'Ana'").get();
  assert.equal(ana.saldo_monedas, 17);
  assert.equal(ana.creado, '2026-10-05 14:30:00', 'conserva la fecha en que se registró');
  assert.equal(ana.correo_clave, 'anap@gmail.com', 'calcula la huella del correo');
  const admin = await db.prepare("SELECT creado c FROM usuarios WHERE id_usuario = 2").get();
  assert.ok(admin.c, 'una cuenta sin fecha recibe una');
  assert.equal((await db.prepare('SELECT COUNT(*) n FROM transacciones').get()).n, 1);
  const r = await db.prepare("INSERT INTO usuarios(nombre, correo, correo_clave, password_hash) VALUES('N','n@k.com','n@k.com','h')").run();
  assert.equal(r.lastInsertRowid, 3);
  await assert.rejects(() => db.prepare("INSERT INTO usuarios(nombre, correo, correo_clave, password_hash) VALUES('M','n@k.com','x','h')").run(), (e) => db.esDuplicado(e));
  await db.cerrar();
});
