const jwt = require('jsonwebtoken');
const { db } = require('../db');
const config = require('../config');
const { buscarUsuario } = require('../servicios/usuarios');

async function autenticar(req, res, next) {
  try {
    const token = (req.headers.authorization || '').replace('Bearer ', '');
    const datos = jwt.verify(token, config.JWT_SECRET);

    if (await db.prepare('SELECT 1 FROM tokens_revocados WHERE jti = ?').get(datos.jti)) throw new Error('revocado');

    const usuario = await buscarUsuario(datos.sub);
    if (!usuario || !usuario.activo) throw new Error('cuenta no válida');

    req.user = usuario;
    req.jti = datos.jti;
    next();
  } catch {
    res.status(401).json({ error: 'Sesión no válida. Inicia sesión de nuevo.' });
  }
}

const requiereRol = (...roles) => async (req, res, next) =>
  roles.includes(req.user.rol) ? next() : res.status(403).json({ error: 'Acceso denegado' });

function exigirPase(req, res, next) {
  if (req.user.rol !== 'admin') return next();
  try {
    const pase = jwt.verify(req.headers['x-pase-admin'] || '', config.JWT_SECRET);
    if (pase.pase === 'admin' && pase.sub === req.user.id_usuario && pase.jti === req.jti) return next();
  } catch {}
  res.status(403).json({ error: 'Escribe el código de administrador para entrar.', codigoAdmin: true });
}

module.exports = { autenticar, requiereRol, exigirPase };