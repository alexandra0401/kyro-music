process.env.DB_NAME = 'kyro_test_wompi';
process.env.DB_REINICIAR = '1';
process.env.LIMITE_AUTH = '100000';
process.env.PASARELA = 'wompi';
process.env.WOMPI_PUBLIC_KEY = 'pub_test_123';
process.env.WOMPI_INTEGRITY_SECRET = 'integridad_secreta';
process.env.WOMPI_EVENTS_SECRET = 'eventos_secretos';
process.env.APP_URL = 'https://kyro.example.com';

const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const app = require('../src/app');
const { db } = require('../src/db');

let servidor, BASE;
const api = async (ruta, { body, token, cabeceras } = {}) => {
  const r = await fetch(BASE + ruta, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}), ...cabeceras }, body: body && JSON.stringify(body) });
  return { s: r.status, j: await r.json().catch(() => null) };
};
test.before(async () => { await require('../src/db').iniciar(); return new Promise((ok) => { servidor = app.listen(0, () => { BASE = 'http://127.0.0.1:' + servidor.address().port; ok(); }); }); });
test.after(async () => { servidor.close(); servidor.closeAllConnections?.(); await require('../src/db').db.cerrar(); });

const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');
function evento(referencia, estado, centavos, id = 'tx-1') {
  const data = { transaction: { id, status: estado, amount_in_cents: centavos, reference: referencia, currency: 'COP', payment_method_type: 'NEQUI' } };
  const timestamp = 1700000000;
  const propiedades = ['transaction.id', 'transaction.status', 'transaction.amount_in_cents'];
  const checksum = sha(id + estado + centavos + timestamp + 'eventos_secretos');
  return { event: 'transaction.updated', data, timestamp, signature: { properties: propiedades, checksum } };
}

test('Wompi: checkout lleva a la pasarela real con firma de integridad y sin sandbox', async () => {
  const r = await api('/api/auth/registro', { body: { nombre: 'Pago', correo: 'pago@kyro.com', celular: '3001230000', password: 'Clave#2026' } });
  const token = r.j.token;
  const o = (await api('/api/pagos/checkout', { body: { paqueteId: 1 }, token })).j;
  const url = new URL(o.urlPago);
  assert.equal(url.origin + url.pathname, 'https://checkout.wompi.co/p/');
  assert.equal(url.searchParams.get('amount-in-cents'), '500000');
  assert.equal(url.searchParams.get('public-key'), 'pub_test_123');
  assert.equal(url.searchParams.get('signature:integrity'), sha(`${o.referencia}500000COP` + 'integridad_secreta'));
  assert.equal(url.searchParams.get('redirect-url'), `https://kyro.example.com/#pago=${o.referencia}`);
  assert.equal(o.sandbox, undefined);
  assert.equal((await api('/sandbox-gateway/bancos')).s, 404, 'el sandbox no existe');
  assert.equal((await api('/api/pagos/webhook', { body: { ref: o.referencia, status: 'APPROVED' } })).s, 404, 'tampoco su webhook');

  const malo = evento(o.referencia, 'APPROVED', 500000);
  malo.signature.checksum = 'f'.repeat(64);
  assert.equal((await api('/api/pagos/wompi', { body: malo })).s, 401);
  assert.equal((await api('/api/pagos/wompi', { body: { event: 'transaction.updated' } })).s, 401);
  assert.equal((await api('/api/yo', { token })).j.usuario.saldo, 20);

  const poco = (await api('/api/pagos/checkout', { body: { paqueteId: 1 }, token })).j;
  assert.equal((await api('/api/pagos/wompi', { body: evento(poco.referencia, 'APPROVED', 100) })).s, 200);
  assert.equal((await api('/api/yo', { token })).j.usuario.saldo, 20);
  assert.equal((await db.prepare('SELECT estado e FROM pagos WHERE referencia=?').get(poco.referencia)).e, 'RECHAZADO');

  assert.equal((await api('/api/pagos/wompi', { body: evento(o.referencia, 'PENDING', 500000) })).s, 200);
  assert.equal((await api(`/api/pagos/${o.referencia}`, { token })).j.estado, 'PENDIENTE');
  for (let i = 0; i < 3; i++) assert.equal((await api('/api/pagos/wompi', { body: evento(o.referencia, 'APPROVED', 500000) })).s, 200);
  assert.equal((await api('/api/yo', { token })).j.usuario.saldo, 30);
  const pago = (await api(`/api/pagos/${o.referencia}`, { token })).j;
  assert.equal(pago.estado, 'APROBADO');
  assert.equal((await db.prepare('SELECT metodo m FROM pagos WHERE referencia=?').get(o.referencia)).m, 'NEQUI');

  const otra = (await api('/api/pagos/checkout', { body: { paqueteId: 2 }, token })).j;
  await api('/api/pagos/wompi', { body: evento(otra.referencia, 'DECLINED', 1000000, 'tx-2') });
  assert.equal((await api(`/api/pagos/${otra.referencia}`, { token })).j.estado, 'RECHAZADO');
  assert.equal((await api('/api/yo', { token })).j.usuario.saldo, 30);
});
