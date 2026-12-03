const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { db, transaccion, moverMonedas, configuracion } = require('../db');
const config = require('../config');
const { hoy, textosIguales } = require('../utils/ayudas');
const { ROLES, ROLES_CON_CODIGO, ROLES_ASIGNADOS } = require('../utils/roles');
const { crearError } = require('../utils/errores');

const buscarUsuario = (id) => db.prepare('SELECT * FROM usuarios WHERE id_usuario = ?').get(id);

const cuentaEnmascarada = (u) => (u.cuenta_ultimos ? '•••• ' + u.cuenta_ultimos : null);

const usuarioPublico = (u) => ({
  id: u.id_usuario,
  nombre: u.nombre,
  correo: u.correo,
  celular: u.celular,
  cuenta: cuentaEnmascarada(u),
  rol: u.rol,
  saldo: u.saldo_monedas,
  conGoogle: Boolean(u.google_sub),
});

const firmarSesion = (u) =>
  jwt.sign({ sub: u.id_usuario, jti: crypto.randomUUID() }, config.JWT_SECRET, { expiresIn: '12h' });

async function aplicarBonoDiario(usuario) {
  if (usuario.ultimo_bono === hoy()) return null;
  let aviso = null;
  await transaccion(async () => {
    await db.prepare('UPDATE usuarios SET ultimo_bono = ? WHERE id_usuario = ?').run(hoy(), usuario.id_usuario);
    const bono = (await configuracion()).bono_diario;
    await moverMonedas(usuario.id_usuario, bono, 'DIARIA', 'Moneda diaria');
    aviso = `+${bono} moneda por tu primer ingreso de hoy`;
  });
  return aviso;
}

function verificarEleccionDeRol(rol, codigo) {
  if (!ROLES.includes(rol)) throw crearError(400, 'Rol no válido.');
  if (ROLES_ASIGNADOS.includes(rol)) throw crearError(403, 'Los roles de Soporte y Finanzas los asigna el administrador.');
  if (!ROLES_CON_CODIGO.includes(rol)) return;
  const esperado = config.CODIGO_ADMIN;
  if (!esperado) throw crearError(403, 'Este rol no está disponible por ahora.');
  if (!codigo || !textosIguales(String(codigo).trim(), esperado)) throw crearError(403, 'El código de acceso no es correcto.');
}

const firmarPaseAdmin = (idUsuario, jti) =>
  jwt.sign({ sub: idUsuario, jti, pase: 'admin' }, config.JWT_SECRET, { expiresIn: '30m' });

const auditar = (idUsuario, accion, detalle = null) =>
  db.prepare('INSERT INTO auditoria(id_usuario, accion, detalle) VALUES(?,?,?)').run(idUsuario, accion, detalle);

module.exports = { verificarEleccionDeRol, firmarPaseAdmin, buscarUsuario, usuarioPublico, firmarSesion, aplicarBonoDiario, cuentaEnmascarada, auditar };
