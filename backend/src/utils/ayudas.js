const crypto = require('crypto');
const config = require('../config');

const hoy = () => new Date().toLocaleDateString('en-CA');

function correoClave(correo) {
  const [usuario = '', dominio = ''] = String(correo).trim().toLowerCase().split('@');
  if (dominio === 'gmail.com' || dominio === 'googlemail.com') return usuario.split('+')[0].replace(/\./g, '') + '@gmail.com';
  return usuario + '@' + dominio;
}

const sha256 = (texto) => crypto.createHash('sha256').update(texto).digest('hex');

const mezclar = (lista) =>
  lista
    .map((x) => [Math.random(), x])
    .sort((a, b) => a[0] - b[0])
    .map((par) => par[1]);

const correoValido = (correo) =>
  String(correo).length <= 254 &&
  /^[a-z0-9._%+-]+@([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(correo) &&
  !String(correo).includes('..');

const firmaHmac = (secreto, contenido) =>
  crypto.createHmac('sha256', secreto).update(contenido).digest('hex');

const textosIguales = (a, b) => {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

function normalizarCelular(valor) {
  let numero = String(valor || '').replace(/[\s\-().]/g, '');
  if (numero.startsWith('+57')) numero = numero.slice(3);
  else if (/^57\d{10}$/.test(numero)) numero = numero.slice(2);
  return /^3\d{9}$/.test(numero) ? numero : null;
}

function normalizarCuenta(valor) {
  const numero = String(valor || '').replace(/[\s\-]/g, '');
  return /^\d{6,20}$/.test(numero) ? numero : null;
}


const llaveDatos = () => crypto.createHash('sha256').update(config.DATA_KEY).digest();

function cifrar(texto) {
  const iv = crypto.randomBytes(12);
  const cifrador = crypto.createCipheriv('aes-256-gcm', llaveDatos(), iv);
  const cifrado = Buffer.concat([cifrador.update(String(texto), 'utf8'), cifrador.final()]);
  return [iv, cifrador.getAuthTag(), cifrado].map((b) => b.toString('base64')).join('.');
}

function descifrar(paquete) {
  const [iv, etiqueta, cifrado] = String(paquete).split('.').map((p) => Buffer.from(p, 'base64'));
  const descifrador = crypto.createDecipheriv('aes-256-gcm', llaveDatos(), iv);
  descifrador.setAuthTag(etiqueta);
  return Buffer.concat([descifrador.update(cifrado), descifrador.final()]).toString('utf8');
}

module.exports = {
  hoy, sha256, mezclar, correoValido, correoClave, firmaHmac, textosIguales,
  normalizarCelular, normalizarCuenta, cifrar, descifrar,
};