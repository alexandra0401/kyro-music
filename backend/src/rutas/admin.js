const express = require('express');
const { db, transaccion, configuracion } = require('../db');
const { crearError } = require('../utils/errores');
const { ROLES } = require('../utils/roles');
const { descifrar } = require('../utils/ayudas');
const { autenticar, requiereRol, exigirPase } = require('../middleware/auth');
const { limitar } = require('../middleware/limite');
const { textosIguales } = require('../utils/ayudas');
const config = require('../config');
const { auditar, firmarPaseAdmin } = require('../servicios/usuarios');

const router = express.Router();

router.use(autenticar);

router.post('/desbloquear', requiereRol('admin'), limitar(), async (req, res) => {
  const codigo = String(req.body?.codigo || '').trim();
  if (!config.CODIGO_ADMIN || !codigo || !textosIguales(codigo, config.CODIGO_ADMIN)) {
    await auditar(req.user.id_usuario, 'CODIGO_ADMIN_FALLIDO', null);
    throw crearError(403, 'El código de administrador no es correcto.');
  }
  res.json({ pase: firmarPaseAdmin(req.user.id_usuario, req.jti) });
});

router.use(exigirPase);

const COLORES_GENERO = ['#8b2a2e', '#c14b7b', '#d98a1f', '#229c91', '#6b4fa0', '#4f7a2a'];

router.get('/config', requiereRol('admin', 'finanzas'), async (req, res) => res.json(await configuracion()));

router.put('/config', requiereRol('admin'), async (req, res) => {
  const ajustesActuales = await configuracion();
  const cambios = [];
  await transaccion(async () => {
    for (const [clave, valor] of Object.entries(req.body || {})) {
      if (clave in ajustesActuales && Number.isInteger(valor) && valor >= 0) {
        await db.prepare('UPDATE configuracion SET valor = ? WHERE clave = ?').run(valor, clave);
        if (valor !== ajustesActuales[clave]) cambios.push(`${clave}: ${ajustesActuales[clave]} → ${valor}`);
      }
    }
  });
  if (cambios.length) await auditar(req.user.id_usuario, 'CONFIG', cambios.join(', '));
  res.json(await configuracion());
});

router.post('/generos', requiereRol('admin'), async (req, res) => {
  const nombre = String(req.body?.nombre || '').trim();
  if (!nombre) throw crearError(400, 'Escribe el nombre del género.');
  if (await db.prepare('SELECT 1 FROM generos WHERE nombre = ?').get(nombre)) throw crearError(409, 'Ese género ya existe.');

  const color = COLORES_GENERO[Math.floor(Math.random() * COLORES_GENERO.length)];
  const genero = await db.prepare('INSERT INTO generos(nombre, color) VALUES(?,?)').run(nombre, color);
  await db.prepare('INSERT INTO albumes(id_genero, titulo) VALUES(?,?)').run(genero.lastInsertRowid, nombre + ' Vol. 1');
  res.status(201).json({ ok: true });
});

router.post('/canciones', requiereRol('admin'), async (req, res) => {
  const { titulo, artista, albumId, duracion } = req.body || {};
  const albumExiste = await db.prepare('SELECT 1 FROM albumes WHERE id_album = ?').get(+albumId);
  if (!titulo || !artista || !albumExiste) throw crearError(400, 'Completa título, artista y álbum.');

  await db.prepare('INSERT INTO canciones(titulo, artista, id_album, duracion) VALUES(?,?,?,?)').run(
    titulo,
    artista,
    +albumId,
    +duracion || 200
  );
  res.status(201).json({ ok: true });
});

router.get('/economia', requiereRol('admin', 'finanzas'), async (req, res) => {
  const suma = async (sql) => (await db.prepare(sql).get()).v || 0;
  res.json({
    emitidas: await suma("SELECT SUM(monto_monedas) v FROM transacciones WHERE monto_monedas > 0 AND tipo != 'COMPRA'"),
    gastadas: -(await suma('SELECT SUM(monto_monedas) v FROM transacciones WHERE monto_monedas < 0')),
    compradas: await suma("SELECT SUM(monto_monedas) v FROM transacciones WHERE tipo = 'COMPRA'"),
    ingresosCop: await suma("SELECT SUM(monto_cop) v FROM pagos WHERE estado = 'APROBADO'"),
  });
});

router.get('/pagos', requiereRol('admin', 'finanzas'), async (req, res) => {
  res.json(
    await db
      .prepare(
        `SELECT p.referencia, p.monto_cop monto, p.estado, p.metodo, p.fecha, u.nombre, u.correo
           FROM pagos p JOIN usuarios u ON u.id_usuario = p.id_usuario
          ORDER BY p.fecha DESC, p.referencia LIMIT 100`
      )
      .all()
  );
});

router.get('/usuarios', requiereRol('admin', 'soporte', 'finanzas'), async (req, res) => {
  const veCuenta = ['admin', 'finanzas'].includes(req.user.rol);
  const filas = await db
    .prepare(
      `SELECT id_usuario id, nombre, correo, celular, rol, saldo_monedas saldo, activo,
              cuenta_ultimos, google_sub IS NOT NULL conGoogle
         FROM usuarios ORDER BY id_usuario`
    )
    .all();
  res.json(
    filas.map(({ cuenta_ultimos, ...u }) => ({ ...u, cuenta: veCuenta && cuenta_ultimos ? '•••• ' + cuenta_ultimos : null }))
  );
});

router.patch('/usuarios/:id', requiereRol('admin', 'soporte'), async (req, res) => {
  const objetivo = await db.prepare('SELECT * FROM usuarios WHERE id_usuario = ?').get(+req.params.id);
  if (!objetivo) throw crearError(404, 'Usuario no encontrado.');
  if (objetivo.rol === 'admin') throw crearError(403, 'No se puede suspender a un administrador.');
  if (req.user.rol === 'soporte' && !['oyente', 'artista'].includes(objetivo.rol)) {
    throw crearError(403, 'El soporte solo puede suspender oyentes y artistas.');
  }

  const activo = req.body?.activo ? 1 : 0;
  await db.prepare('UPDATE usuarios SET activo = ? WHERE id_usuario = ?').run(activo, objetivo.id_usuario);
  await auditar(req.user.id_usuario, activo ? 'ACTIVAR' : 'SUSPENDER', objetivo.correo);
  res.json({ ok: true });
});

router.put('/usuarios/:id/rol', requiereRol('admin'), async (req, res) => {
  const rol = req.body?.rol;
  if (!ROLES.includes(rol)) throw crearError(400, 'Rol no válido.');
  const objetivo = await db.prepare('SELECT * FROM usuarios WHERE id_usuario = ?').get(+req.params.id);
  if (!objetivo) throw crearError(404, 'Usuario no encontrado.');
  if (objetivo.id_usuario === req.user.id_usuario) throw crearError(400, 'No puedes cambiar tu propio rol.');

  await db.prepare('UPDATE usuarios SET rol = ? WHERE id_usuario = ?').run(rol, objetivo.id_usuario);
  await auditar(req.user.id_usuario, 'ROL', `${objetivo.correo}: ${objetivo.rol} → ${rol}`);
  res.json({ ok: true });
});

router.get('/usuarios/:id/cuenta', requiereRol('admin', 'finanzas'), async (req, res) => {
  const objetivo = await db.prepare('SELECT * FROM usuarios WHERE id_usuario = ?').get(+req.params.id);
  if (!objetivo) throw crearError(404, 'Usuario no encontrado.');
  if (!objetivo.cuenta_cifrada) throw crearError(404, 'Este usuario no registró número de cuenta.');
  await auditar(req.user.id_usuario, 'VER_CUENTA', objetivo.correo);
  res.json({ nombre: objetivo.nombre, cuenta: descifrar(objetivo.cuenta_cifrada) });
});

router.get('/auditoria', requiereRol('admin'), async (req, res) => {
  res.json(
    await db
      .prepare(
        `SELECT a.accion, a.detalle, a.fecha, u.correo quien
           FROM auditoria a JOIN usuarios u ON u.id_usuario = a.id_usuario
          ORDER BY a.id DESC LIMIT 30`
      )
      .all()
  );
});

module.exports = router;
