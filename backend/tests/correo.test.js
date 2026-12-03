process.env.DB_NAME = 'kyro_test_correo';
process.env.DB_REINICIAR = '1';
process.env.LIMITE_AUTH = '100000';
process.env.PASARELA = 'sandbox';
process.env.SMTP_USER = 'kyro@example.com';
process.env.SMTP_PASS = 'abcd efgh ijkl mnop';
process.env.MAIL_FROM = 'Kyro Music <kyro@example.com>';
process.env.APP_URL = 'http://localhost:3000';

const test = require('node:test');
const assert = require('node:assert');
const config = require('../src/config');
const app = require('../src/app');
const correo = require('../src/servicios/correo');

const enviados = [];
correo.usarTransporte({ sendMail: async (m) => enviados.push(m) });

let servidor, BASE;
const api = async (ruta, body) => {
  const r = await fetch(BASE + ruta, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { s: r.status, j: await r.json().catch(() => null) };
};
test.before(async () => { await require('../src/db').iniciar(); return new Promise((ok) => { servidor = app.listen(0, () => { BASE = 'http://127.0.0.1:' + servidor.address().port; ok(); }); }); });
test.after(async () => { servidor.close(); servidor.closeAllConnections?.(); await require('../src/db').db.cerrar(); });

test('la contraseña de aplicación de Gmail se acepta con espacios', () => {
  assert.equal(config.SMTP_PASS, 'abcdefghijklmnop');
});

test('registro y login informan cuántas monedas se regalaron (para la animación)', async () => {
  const r = await api('/api/auth/registro', { nombre: 'Ana Pérez', correo: 'ana@correo.com', celular: '3001112233', password: 'Clave#2026' });
  assert.equal(r.s, 201);
  assert.equal(r.j.bono, 20);
  const l = await api('/api/auth/login', { identificador: 'ana@correo.com', password: 'Clave#2026' });
  assert.equal(l.j.bono, 0, 'el mismo día no hay segundo bono');
});

test('olvidé mi contraseña: manda un correo con enlace que sirve una sola vez', async () => {
  enviados.length = 0;
  const r = await api('/api/auth/olvide', { correo: 'ANA@correo.com ' });
  assert.equal(r.s, 200);
  assert.equal(r.j.correoConfigurado, true);
  assert.equal(r.j.devToken, undefined, 'en producción/sin DEV_MODE el token no viaja al navegador');
  assert.equal(enviados.length, 1);
  assert.equal(enviados[0].to, 'ana@correo.com');
  const token = enviados[0].html.match(/#reset=([a-f0-9]+)/)[1];
  assert.ok(enviados[0].text.includes('#reset='), 'también va en texto plano');

  assert.equal((await api('/api/auth/reset', { token, password: 'corta' })).s, 400);
  assert.equal((await api('/api/auth/reset', { token, password: 'NuevaClave#77' })).s, 200);
  assert.equal((await api('/api/auth/reset', { token, password: 'OtraClave#88' })).s, 400, 'el enlace ya se usó');
  assert.equal((await api('/api/auth/login', { identificador: 'ana@correo.com', password: 'NuevaClave#77' })).s, 200);
});

test('olvidé mi contraseña con un correo que no existe: avisa que no está registrada y no envía nada', async () => {
  enviados.length = 0;
  const r = await api('/api/auth/olvide', { correo: 'nadie@correo.com' });
  assert.equal(r.s, 404);
  assert.equal(r.j.error, 'Esta cuenta no está registrada en Kyro.');
  assert.equal(r.j.noRegistrada, true);
  assert.equal(enviados.length, 0);
});

test('los correos deben tener @ y dominio válidos (registro, login y recuperación)', async () => {
  for (const malo of ['abc', 'abc@', 'abc@gmail', 'abc@gmail.', '@gmail.com', 'a b@gmail.com', 'a@@gmail.com', 'a..b@gmail.com', 'a@gmail.c']) {
    assert.equal((await api('/api/auth/olvide', { correo: malo })).s, 400, 'olvide ' + malo);
    assert.equal((await api('/api/auth/registro', { nombre: 'X', correo: malo, celular: '3001119999', password: 'Clave#2026' })).s, 400, 'registro ' + malo);
  }
  assert.equal((await api('/api/auth/login', { identificador: 'abc@gmail', password: 'x' })).s, 400);
  assert.equal((await api('/api/auth/login', { identificador: 'hola', password: 'x' })).s, 400);
  assert.equal((await api('/api/auth/login', { identificador: 'ana@correo.com', password: 'mal' })).s, 401, 'correo válido + clave mala sigue siendo 401');
});

test('una misma persona no puede abrir otra cuenta (ni con variantes del Gmail) ni volver a cobrar las 20 monedas', async () => {
  const base = { nombre: 'Jenny', celular: '3004445566', password: 'Clave#2026' };
  const a = await api('/api/auth/registro', { ...base, correo: 'jenny.bautista@gmail.com' });
  assert.equal(a.s, 201);
  assert.equal(a.j.bono, 20);
  for (const variante of ['jennybautista@gmail.com', 'jenny.bautista+kyro@gmail.com', 'JennyBautista@Gmail.com', 'j.e.n.n.y.bautista@googlemail.com']) {
    const r = await api('/api/auth/registro', { ...base, celular: '3009990000', correo: variante });
    assert.equal(r.s, 409, variante);
  }
  const l = await api('/api/auth/login', { identificador: 'jennybautista@gmail.com', password: 'Clave#2026' });
  assert.equal(l.s, 200);
  assert.equal(l.j.usuario.id, a.j.usuario.id);
  assert.equal(l.j.bono, 0);
  assert.equal(l.j.usuario.saldo, 20);
  const perfil = await (await fetch(BASE + '/api/perfil', { headers: { authorization: 'Bearer ' + l.j.token } })).json();
  assert.match(perfil.miembroDesde, /^\d{4}-\d{2}-\d{2}/);
});
