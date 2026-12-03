const express = require('express');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { db, transaccion, moverMonedas, configuracion } = require('../db');
const config = require('../config');
const { crearError, asincrono } = require('../utils/errores');
const { hoy, sha256, correoValido, correoClave, normalizarCelular, normalizarCuenta, cifrar } = require('../utils/ayudas');
const { autenticar } = require('../middleware/auth');
const { limitar } = require('../middleware/limite');
const { buscarUsuario, usuarioPublico, firmarSesion, aplicarBonoDiario, verificarEleccionDeRol, firmarPaseAdmin } = require('../servicios/usuarios');
const { ROLES, ETIQUETAS_ROL, DESCRIPCIONES_ROL, ROLES_CON_CODIGO, ROLES_ASIGNADOS } = require('../utils/roles');
const jwt = require('jsonwebtoken');
const { enviarCorreo, correoConfigurado, plantillaCorreo } = require('../servicios/correo');
const google = require('../servicios/google');

const router = express.Router();
const limite = limitar();

const MINUTOS_VIGENCIA_RECUPERACION = 15;
const MENSAJE_CLAVE_CORTA = 'La contraseña debe tener mínimo 8 caracteres.';

const MENSAJE_CORREO_INVALIDO = 'Escribe un correo válido, con @ y su dominio (por ejemplo nombre@gmail.com).';

const normalizarCorreo = (correo) => String(correo || '').trim().toLowerCase();

router.get('/config', async (req, res) =>
  res.json({
    googleClientId: config.GOOGLE_CLIENT_ID || null,
    roles: ROLES.map((id) => ({
      id,
      etiqueta: ETIQUETAS_ROL[id],
      descripcion: DESCRIPCIONES_ROL[id],
      requiereCodigo: ROLES_CON_CODIGO.includes(id),
      disponible: !ROLES_ASIGNADOS.includes(id) && (!ROLES_CON_CODIGO.includes(id) || Boolean(config.CODIGO_ADMIN)),
    })),
  })
);

router.post('/registro', limite, async (req, res) => {
  const { nombre, correo, celular, cuenta, password, codigo } = req.body || {};
  const rol = req.body?.rol || 'oyente';
  const correoLimpio = normalizarCorreo(correo);

  if (!nombre || !correo || !celular || !password) throw crearError(400, 'Completa nombre, correo, celular y contraseña.');
  if (!correoValido(correoLimpio)) throw crearError(400, MENSAJE_CORREO_INVALIDO);
  const celularLimpio = normalizarCelular(celular);
  if (!celularLimpio) throw crearError(400, 'Escribe un celular colombiano válido de 10 dígitos (empieza por 3).');
  let cuentaLimpia = null;
  if (cuenta) {
    cuentaLimpia = normalizarCuenta(cuenta);
    if (!cuentaLimpia) throw crearError(400, 'El número de cuenta debe tener entre 6 y 20 dígitos.');
  }
  if (String(password).length < 8) throw crearError(400, MENSAJE_CLAVE_CORTA);
  verificarEleccionDeRol(rol, codigo);
  if (await db.prepare('SELECT 1 FROM usuarios WHERE correo_clave = ?').get(correoClave(correoLimpio))) {
    throw crearError(409, 'Ese correo ya está registrado. Inicia sesión (o recupera tu contraseña).', { ofrecerLogin: true });
  }
  if (await db.prepare('SELECT 1 FROM usuarios WHERE celular = ?').get(celularLimpio)) {
    throw crearError(409, 'Ese celular ya está registrado. Inicia sesión.', { ofrecerLogin: true });
  }

  const bono = (await configuracion()).bono_bienvenida;
  const idNuevo = await transaccion(async () => {
    const resultado = await db
      .prepare(
        `INSERT INTO usuarios(nombre, correo, correo_clave, celular, cuenta_cifrada, cuenta_ultimos, password_hash, ultimo_bono, rol, creado)
         VALUES(?,?,?,?,?,?,?,?,?,UTC_TIMESTAMP())`
      )
      .run(
        String(nombre).trim(),
        correoLimpio,
        correoClave(correoLimpio),
        celularLimpio,
        cuentaLimpia ? cifrar(cuentaLimpia) : null,
        cuentaLimpia ? cuentaLimpia.slice(-4) : null,
        bcrypt.hashSync(password, 10),
        hoy(),
        rol
      );
    await moverMonedas(resultado.lastInsertRowid, bono, 'BIENVENIDA', 'Monedas de bienvenida');
    return resultado.lastInsertRowid;
  });

  const usuario = await buscarUsuario(idNuevo);
  const token = firmarSesion(usuario);
  res.status(201).json({
    token,
    pase: rol === 'admin' ? firmarPaseAdmin(usuario.id_usuario, jwt.decode(token).jti) : null,
    usuario: usuarioPublico(usuario),
    aviso: `¡Bienvenido! Recibiste ${bono} monedas.`,
    bono,
  });
});

router.post('/login', limite, async (req, res) => {
  const { identificador, correo, password } = req.body || {};
  const dato = String(identificador ?? correo ?? '').trim();
  if (dato.includes('@') && !correoValido(dato.toLowerCase())) throw crearError(400, MENSAJE_CORREO_INVALIDO);
  if (!dato.includes('@') && !normalizarCelular(dato)) throw crearError(400, 'Escribe tu correo (con @) o tu celular de 10 dígitos.');

  const usuario = dato.includes('@')
    ? await db.prepare('SELECT * FROM usuarios WHERE correo_clave = ?').get(correoClave(dato))
    : await db.prepare('SELECT * FROM usuarios WHERE celular = ?').get(normalizarCelular(dato) || '-');

  if (!usuario || !usuario.activo || !bcrypt.compareSync(String(password || ''), usuario.password_hash)) {
    throw crearError(401, 'Correo/celular o contraseña incorrectos.');
  }

  const aviso = await aplicarBonoDiario(usuario);
  const actualizado = await buscarUsuario(usuario.id_usuario);
  res.json({
    token: firmarSesion(actualizado),
    usuario: usuarioPublico(actualizado),
    aviso,
    bono: actualizado.saldo_monedas - usuario.saldo_monedas,
  });
});

router.post('/google', limite, asincrono(async (req, res) => {
  const cuentaGoogle = await google.verificarCredencial(req.body?.credential);

  let usuario = await db.prepare('SELECT * FROM usuarios WHERE google_sub = ?').get(cuentaGoogle.sub);
  let aviso = null;
  let saldoAntes = usuario ? usuario.saldo_monedas : 0;

  if (!usuario) {
    usuario = await db.prepare('SELECT * FROM usuarios WHERE correo_clave = ?').get(correoClave(cuentaGoogle.correo));
    if (usuario) {
      saldoAntes = usuario.saldo_monedas;
      await db.prepare('UPDATE usuarios SET google_sub = ? WHERE id_usuario = ?').run(cuentaGoogle.sub, usuario.id_usuario);
    } else {
      const bono = (await configuracion()).bono_bienvenida;
      const idNuevo = await transaccion(async () => {
        const clave = bcrypt.hashSync(crypto.randomBytes(32).toString('hex'), 10);
        const resultado = await db
          .prepare("INSERT INTO usuarios(nombre, correo, correo_clave, google_sub, password_hash, ultimo_bono, creado) VALUES(?,?,?,?,?,?,UTC_TIMESTAMP())")
          .run(cuentaGoogle.nombre, cuentaGoogle.correo, correoClave(cuentaGoogle.correo), cuentaGoogle.sub, clave, hoy());
        await moverMonedas(resultado.lastInsertRowid, bono, 'BIENVENIDA', 'Monedas de bienvenida');
        return resultado.lastInsertRowid;
      });
      usuario = await buscarUsuario(idNuevo);
      aviso = `¡Bienvenido! Recibiste ${bono} monedas.`;
    }
  }

  if (!usuario.activo) throw crearError(401, 'Esta cuenta está suspendida.');
  aviso = aviso || await aplicarBonoDiario(usuario);

  const actualizado = await buscarUsuario(usuario.id_usuario);
  res.json({
    token: firmarSesion(actualizado),
    usuario: usuarioPublico(actualizado),
    aviso,
    bono: actualizado.saldo_monedas - saldoAntes,
  });
}));

router.post('/logout', autenticar, async (req, res) => {
  await db.prepare('INSERT IGNORE INTO tokens_revocados VALUES(?)').run(req.jti);
  res.json({ ok: true });
});

router.post('/olvide', limite, asincrono(async (req, res) => {
  const correoLimpio = normalizarCorreo(req.body?.correo);
  if (!correoValido(correoLimpio)) throw crearError(400, MENSAJE_CORREO_INVALIDO);

  const usuario = await db.prepare('SELECT * FROM usuarios WHERE correo_clave = ?').get(correoClave(correoLimpio));
  let tokenDev;

  if (!usuario) throw crearError(404, 'Esta cuenta no está registrada en Kyro.', { noRegistrada: true });

  {
    const token = crypto.randomBytes(24).toString('hex');
    const expira = Date.now() + MINUTOS_VIGENCIA_RECUPERACION * 60000;
    await db.prepare('INSERT INTO reset_tokens VALUES(?,?,?)').run(sha256(token), usuario.id_usuario, expira);

    const enlace = `${config.APP_URL}/#reset=${token}`;
    try {
      await enviarCorreo({
        a: usuario.correo,
        asunto: 'Recupera tu contraseña de Kyro Music',
        html: plantillaCorreo({
          titulo: `Hola ${usuario.nombre},`,
          texto: `Recibimos una solicitud para cambiar la contraseña de tu cuenta. El enlace vale ${MINUTOS_VIGENCIA_RECUPERACION} minutos y solo se puede usar una vez.`,
          boton: 'Elegir contraseña nueva',
          enlace,
          pie: 'Si no fuiste tú, ignora este mensaje: tu contraseña sigue igual.',
        }),
      });
    } catch (error) {
      console.error('No se pudo enviar el correo de recuperación:', error.message);
    }
    if (config.DEV_MODE) tokenDev = token;
  }

  res.json({
    mensaje: `Si el correo existe, recibirás un enlace de recuperación (vigente ${MINUTOS_VIGENCIA_RECUPERACION} min). Revisa también la carpeta de spam.`,
    correoConfigurado: correoConfigurado(),
    devToken: tokenDev,
  });
}));

router.post('/reset', limite, async (req, res) => {
  const { token, password } = req.body || {};
  const registro = await db.prepare('SELECT * FROM reset_tokens WHERE hash = ?').get(sha256(String(token || '')));

  if (!registro || registro.expira < Date.now()) throw crearError(400, 'El enlace expiró. Solicita uno nuevo.');
  if (String(password || '').length < 8) throw crearError(400, MENSAJE_CLAVE_CORTA);

  await db.prepare('UPDATE usuarios SET password_hash = ? WHERE id_usuario = ?').run(
    bcrypt.hashSync(password, 10),
    registro.id_usuario
  );
  await db.prepare('DELETE FROM reset_tokens WHERE hash = ?').run(registro.hash);
  res.json({ ok: true });
});

module.exports = router;
