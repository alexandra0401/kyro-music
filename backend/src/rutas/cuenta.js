const express = require('express');
const { db, configuracion } = require('../db');
const { crearError } = require('../utils/errores');
const { normalizarCelular, normalizarCuenta, cifrar } = require('../utils/ayudas');
const { autenticar } = require('../middleware/auth');
const { buscarUsuario, usuarioPublico, verificarEleccionDeRol, firmarPaseAdmin, auditar } = require('../servicios/usuarios');
const { limitar } = require('../middleware/limite');

const router = express.Router();

router.get('/yo', autenticar, async (req, res) => {
  const ajustes = await configuracion();
  res.json({
    usuario: usuarioPublico(req.user),
    config: { costo: ajustes.costo_cancion, tope: ajustes.tope_diario },
  });
});

router.get('/perfil', autenticar, async (req, res) => {
  const id = req.user.id_usuario;
  const una = async (sql) => (await db.prepare(sql).get(id)).n;
  res.json({
    miembroDesde: (await db.prepare('SELECT creado f FROM usuarios WHERE id_usuario = ?').get(id)).f,
    canciones: await una('SELECT COUNT(*) n FROM reproducciones WHERE id_usuario = ?'),
    partidasGanadas: await una("SELECT COUNT(*) n FROM partidas WHERE id_usuario = ? AND estado = 'GANADA'"),
    monedasGanadas: await una('SELECT COALESCE(SUM(monto_monedas), 0) n FROM transacciones WHERE id_usuario = ? AND monto_monedas > 0'),
  });
});

router.put('/perfil', autenticar, async (req, res) => {
  const { nombre, celular, cuenta } = req.body || {};
  const cambios = {};

  if (nombre !== undefined) {
    if (!String(nombre).trim()) throw crearError(400, 'El nombre no puede estar vacío.');
    cambios.nombre = String(nombre).trim();
  }
  if (celular !== undefined) {
    const limpio = normalizarCelular(celular);
    if (!limpio) throw crearError(400, 'Escribe un celular colombiano válido de 10 dígitos (empieza por 3).');
    const otro = await db.prepare('SELECT 1 FROM usuarios WHERE celular = ? AND id_usuario != ?').get(limpio, req.user.id_usuario);
    if (otro) throw crearError(409, 'Ese celular ya pertenece a otra cuenta.');
    cambios.celular = limpio;
  }
  if (cuenta) {
    const limpia = normalizarCuenta(cuenta);
    if (!limpia) throw crearError(400, 'El número de cuenta debe tener entre 6 y 20 dígitos.');
    cambios.cuenta_cifrada = cifrar(limpia);
    cambios.cuenta_ultimos = limpia.slice(-4);
  }

  const columnas = Object.keys(cambios);
  if (columnas.length) {
    await db.prepare(`UPDATE usuarios SET ${columnas.map((c) => c + ' = ?').join(', ')} WHERE id_usuario = ?`).run(
      ...Object.values(cambios),
      req.user.id_usuario
    );
  }
  res.json({ usuario: usuarioPublico(await buscarUsuario(req.user.id_usuario)) });
});

router.post('/rol', autenticar, limitar(), async (req, res) => {
  const { rol, codigo } = req.body || {};
  const actual = req.user.rol;
  if (rol !== actual) verificarEleccionDeRol(rol, codigo);

  if (rol !== actual) {
    if (actual === 'admin') {
      const quedan = (await db.prepare("SELECT COUNT(*) n FROM usuarios WHERE rol = 'admin' AND activo = 1").get()).n;
      if (quedan <= 1) throw crearError(400, 'Eres el único administrador: nombra a otro antes de cambiar tu rol.');
    }
    await db.prepare('UPDATE usuarios SET rol = ? WHERE id_usuario = ?').run(rol, req.user.id_usuario);
    if (['soporte', 'finanzas', 'admin'].includes(rol) || actual === 'admin') await auditar(req.user.id_usuario, 'ROL_PROPIO', `${req.user.correo}: ${actual} → ${rol}`);
  }
  res.json({
    usuario: usuarioPublico(await buscarUsuario(req.user.id_usuario)),
    pase: rol === 'admin' ? firmarPaseAdmin(req.user.id_usuario, req.jti) : null,
  });
});

router.get('/historial', autenticar, async (req, res) => {
  const movimientos = await db
    .prepare(
      `SELECT tipo, monto_monedas monto, motivo, fecha
         FROM transacciones
        WHERE id_usuario = ?
        ORDER BY id_transaccion DESC`
    )
    .all(req.user.id_usuario);
  res.json(movimientos);
});

module.exports = router;
