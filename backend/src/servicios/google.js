const config = require('../config');
const { crearError } = require('../utils/errores');

const EMISORES_VALIDOS = ['accounts.google.com', 'https://accounts.google.com'];

async function verificarCredencial(credencial) {
  if (!config.GOOGLE_CLIENT_ID) throw crearError(503, 'El inicio con Google no está configurado.');
  if (typeof credencial !== 'string' || credencial.length < 20) throw crearError(400, 'Credencial de Google inválida.');

  let datos;
  try {
    const respuesta = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(credencial));
    if (!respuesta.ok) throw new Error('rechazado por Google');
    datos = await respuesta.json();
  } catch {
    throw crearError(401, 'No pudimos verificar tu cuenta de Google. Inténtalo de nuevo.');
  }

  const valido =
    datos.aud === config.GOOGLE_CLIENT_ID &&
    EMISORES_VALIDOS.includes(datos.iss) &&
    String(datos.email_verified) === 'true' &&
    datos.sub &&
    datos.email &&
    Number(datos.exp) * 1000 > Date.now();
  if (!valido) throw crearError(401, 'Tu cuenta de Google no pudo ser verificada.');

  return { sub: String(datos.sub), correo: String(datos.email).toLowerCase(), nombre: datos.name || datos.email.split('@')[0] };
}

module.exports = { verificarCredencial };
