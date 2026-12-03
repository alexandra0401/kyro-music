process.env.DB_NAME = 'kyro_test_jamendo';
process.env.DB_REINICIAR = '1';
process.env.LIMITE_AUTH = '100000';
process.env.PASARELA = 'sandbox';
process.env.JAMENDO_CLIENT_ID = 'cliente-de-prueba';
const os = require('os');
const fs = require('fs');
const path = require('path');
process.env.AUDIO_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'kyro-audio-'));

const test = require('node:test');
const assert = require('node:assert');
const app = require('../src/app');
const config = require('../src/config');
const { db } = require('../src/db');

const AUDIO = Buffer.from('0123456789ABCDEFGHIJ');
const PISTAS = {
  101: { id: '101', name: 'Canción Uno', artist_name: 'Artista A', album_name: 'Álbum A', duration: 180, audio: 'https://prod-1.storage.jamendo.com/?trackid=101&format=mp32', image: 'https://usercontent.jamendo.com/x.jpg', shareurl: 'https://www.jamendo.com/track/101' },
  102: { id: '102', name: 'Canción Dos', artist_name: 'Artista B', album_name: 'Álbum A', duration: 200, audio: 'https://prod-1.storage.jamendo.com/?trackid=102&format=mp32', shareurl: 'https://www.jamendo.com/track/102' },
  666: { id: '666', name: 'Trampa', artist_name: 'X', album_name: 'Y', duration: 100, audio: 'https://sitio-malo.example.com/robo.mp3', shareurl: 'https://www.jamendo.com/track/666' },
};
const fetchReal = global.fetch;
const pedidosAJamendo = [];
global.fetch = async (url, opciones = {}) => {
  const u = String(url);
  if (u.startsWith('https://api.jamendo.com/v3.0/tracks/')) {
    const p = new URL(u).searchParams;
    pedidosAJamendo.push(Object.fromEntries(p));
    const lista = p.get('id') ? [PISTAS[p.get('id')]].filter(Boolean) : Object.values(PISTAS);
    return new Response(JSON.stringify({ headers: { status: 'success', code: 0, results_count: lista.length }, results: lista }), { status: 200 });
  }
  if (u.startsWith('https://prod-1.storage.jamendo.com/')) {
    const rango = opciones.headers && opciones.headers.range;
    if (rango) {
      const [, ini, fin] = /bytes=(\d+)-(\d*)/.exec(rango);
      const trozo = AUDIO.subarray(+ini, fin ? +fin + 1 : AUDIO.length);
      return new Response(trozo, { status: 206, headers: { 'content-type': 'audio/mpeg', 'content-range': `bytes ${ini}-${+ini + trozo.length - 1}/${AUDIO.length}`, 'accept-ranges': 'bytes' } });
    }
    return new Response(AUDIO, { status: 200, headers: { 'content-type': 'audio/mpeg', 'accept-ranges': 'bytes' } });
  }
  return fetchReal(url, opciones);
};

let servidor, BASE;
test.before(async () => { await require('../src/db').iniciar(); return new Promise((listo) => { servidor = app.listen(0, () => { BASE = 'http://127.0.0.1:' + servidor.address().port; listo(); }); }); });
test.after(async () => { servidor.close(); servidor.closeAllConnections?.(); await require('../src/db').db.cerrar(); });
async function api(ruta, { body, token, metodo } = {}) {
  const r = await fetch(BASE + ruta, {
    method: metodo || (body ? 'POST' : 'GET'),
    headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}), ...(pases.get(token) ? { 'x-pase-admin': pases.get(token) } : {}) },
    body: body && JSON.stringify(body),
  });
  return { s: r.status, j: await r.json().catch(() => null) };
}
const pases = new Map();
const tokenAdmin = async () => {
  const token = (await api('/api/auth/login', { body: { identificador: 'admin@kyro.com', password: 'Admin#2026' } })).j.token;
  pases.set(token, (await api('/api/admin/desbloquear', { body: { codigo: config.CODIGO_ADMIN }, token })).j.pase);
  return token;
};
const generoRock = async () => (await db.prepare("SELECT id_genero id FROM generos WHERE nombre = 'Rock'").get()).id;

test('buscar: solo el admin; no se envía la dirección del audio; validaciones', async () => {
  const ad = await tokenAdmin();
  const oyente = await api('/api/auth/registro', { body: { nombre: 'Oyente', correo: 'oye@kyro.com', celular: '3170001111', password: 'Clave#2026' } });
  assert.equal((await api('/api/jamendo/buscar?q=rock', { token: oyente.j.token })).s, 403);
  assert.equal((await api('/api/jamendo/buscar?q=rock')).s, 401);
  assert.equal((await api('/api/jamendo/buscar', { token: ad })).s, 400, 'sin texto no busca');

  const r = await api('/api/jamendo/buscar?q=rock', { token: ad });
  assert.equal(r.s, 200);
  assert.ok(!JSON.stringify(r.j).includes('storage.jamendo.com'), 'el audio no sale del servidor');
  assert.ok(!r.j.some((c) => c.idExterno === '666'), 'una canción con audio fuera de Jamendo se descarta');
  assert.equal(r.j.length, 2);
  assert.equal(pedidosAJamendo.at(-1).client_id, 'cliente-de-prueba');
  assert.equal(pedidosAJamendo.at(-1).search, 'rock');
});

test('importar: crea canciones, no duplica, rechaza audio ajeno y registra la actividad', async () => {
  const ad = await tokenAdmin();
  const r = await api('/api/jamendo/importar', { token: ad, body: { ids: [101, 102], generoId: await generoRock() } });
  assert.equal(r.s, 201);
  assert.deepEqual(r.j, { importadas: 2, omitidas: 0, noEncontradas: 0 });
  assert.equal((await db.prepare("SELECT COUNT(*) n FROM albumes WHERE titulo = 'Álbum A'").get()).n, 1, 'un solo álbum para las dos canciones');

  assert.deepEqual((await api('/api/jamendo/importar', { token: ad, body: { ids: [101], generoId: await generoRock() } })).j, { importadas: 0, omitidas: 1, noEncontradas: 0 });
  assert.equal((await api('/api/jamendo/importar', { token: ad, body: { ids: [666], generoId: await generoRock() } })).j.importadas, 0, 'audio fuera de Jamendo no se importa');
  assert.equal((await api('/api/jamendo/importar', { token: ad, body: { ids: ['1; DROP TABLE usuarios'], generoId: await generoRock() } })).s, 400);
  assert.equal((await api('/api/jamendo/importar', { token: ad, body: { ids: [101], generoId: 9999 } })).s, 400);
  assert.ok(await db.prepare("SELECT 1 FROM auditoria WHERE accion = 'JAMENDO'").get());

  const buscar = await api('/api/jamendo/buscar?q=rock', { token: ad });
  assert.ok(buscar.j.every((c) => c.yaImportada), 'la búsqueda marca las ya importadas');
});

test('el catálogo muestra crédito (fuente y enlace) pero nunca la dirección del audio', async () => {
  const ad = await tokenAdmin();
  const cat = await api('/api/catalogo', { token: ad });
  const c = cat.j.canciones.find((x) => x.titulo === 'Canción Uno');
  assert.equal(c.fuente, 'jamendo');
  assert.equal(c.enlaceExterno, 'https://www.jamendo.com/track/101');
  assert.ok(!JSON.stringify(cat.j).includes('storage.jamendo.com'));
});

test('rocola: el audio de Jamendo solo se entrega con pago y permite adelantar (Range)', async () => {
  const oy = (await api('/api/auth/login', { body: { identificador: 'oye@kyro.com', password: 'Clave#2026' } })).j.token;
  const id = (await db.prepare("SELECT id_cancion id FROM canciones WHERE id_externo = '101'").get()).id;

  const pago = await api('/api/reproducir', { token: oy, body: { cancionId: id, clave: 'clave-jamendo-001' } });
  assert.equal(pago.s, 200);
  assert.ok(!JSON.stringify(pago.j).includes('jamendo.com'), 'el navegador solo recibe el enlace de Kyro');

  const completo = await fetch(BASE + pago.j.streamUrl);
  assert.equal(completo.status, 200);
  assert.equal(completo.headers.get('content-type'), 'audio/mpeg');
  assert.deepEqual(Buffer.from(await completo.arrayBuffer()), AUDIO);

  const trozo = await fetch(BASE + pago.j.streamUrl, { headers: { range: 'bytes=5-9' } });
  assert.equal(trozo.status, 206);
  assert.equal(trozo.headers.get('content-range'), 'bytes 5-9/20');
  assert.equal(Buffer.from(await trozo.arrayBuffer()).toString(), '56789');

  assert.equal((await fetch(BASE + '/api/stream?t=invento')).status, 403, 'sin pago no hay audio');
});

test('si Jamendo falla al entregar el audio: 502 claro, sin romper el servidor', async () => {
  const oy = (await api('/api/auth/login', { body: { identificador: 'oye@kyro.com', password: 'Clave#2026' } })).j.token;
  const id = (await db.prepare("SELECT id_cancion id FROM canciones WHERE id_externo = '102'").get()).id;
  const pago = await api('/api/reproducir', { token: oy, body: { cancionId: id, clave: 'clave-jamendo-002' } });
  const anterior = global.fetch;
  global.fetch = async (url, o) => (String(url).includes('storage.jamendo.com') ? new Response('no', { status: 500 }) : anterior(url, o));
  const r = await fetch(BASE + pago.j.streamUrl);
  global.fetch = anterior;
  assert.equal(r.status, 502);
});

test('disponibilidad: sin client_id → 503; en producción sin licencia comercial → bloqueado', async () => {
  const ad = await tokenAdmin();
  const id = config.JAMENDO_CLIENT_ID;

  config.JAMENDO_CLIENT_ID = '';
  assert.equal((await api('/api/jamendo/buscar?q=rock', { token: ad })).s, 503);
  assert.equal((await api('/api/jamendo/estado', { token: ad })).j.ok, false);
  config.JAMENDO_CLIENT_ID = id;

  config.ES_PRODUCCION = true;
  assert.equal((await api('/api/jamendo/buscar?q=rock', { token: ad })).s, 403);
  config.JAMENDO_LICENCIA_COMERCIAL = true;
  assert.equal((await api('/api/jamendo/estado', { token: ad })).j.ok, true);
  config.ES_PRODUCCION = false;
  config.JAMENDO_LICENCIA_COMERCIAL = false;
});

test('arranque en producción: Jamendo activo sin licencia comercial impide arrancar', () => {
  const base = {
    ES_PRODUCCION: true, APP_URL: 'https://kyro.example.com', JWT_SECRET: 'a'.repeat(40), DATA_KEY: 'b'.repeat(40), CODIGO_ADMIN: 'Codigo-Admin-77',
    ADMIN_PASSWORD: 'UnaClaveMuyLarga#77', PASARELA: 'wompi', WOMPI_PUBLIC_KEY: 'p', WOMPI_INTEGRITY_SECRET: 'i', WOMPI_EVENTS_SECRET: 'e',
    GOOGLE_CLIENT_ID: 'x', RESEND_API_KEY: 'x', TRUST_PROXY: '1',
  };
  const conClientId = config.validarConfiguracion({ ...base, JAMENDO_CLIENT_ID: 'abc', JAMENDO_LICENCIA_COMERCIAL: false });
  assert.ok(conClientId.errores.some((e) => e.includes('Jamendo')));
  assert.deepEqual(config.validarConfiguracion({ ...base, JAMENDO_CLIENT_ID: 'abc', JAMENDO_LICENCIA_COMERCIAL: true }).errores, []);
  assert.deepEqual(config.validarConfiguracion({ ...base, JAMENDO_CLIENT_ID: '' }).errores, []);
});

test('géneros adicionales: existen, cada uno con su álbum, y no se duplican al reiniciar', async () => {
  const { asegurarGenerosAdicionales, GENEROS_ADICIONALES } = require('../src/db/datos-iniciales');
  const contar = async () => (await db.prepare('SELECT COUNT(*) n FROM generos').get()).n;
  const antes = await contar();
  await asegurarGenerosAdicionales();
  assert.equal(await contar(), antes, 'segunda ejecución: nada nuevo');
  for (const [nombre] of GENEROS_ADICIONALES) {
    const g = await db.prepare('SELECT id_genero id FROM generos WHERE nombre = ?').get(nombre);
    assert.ok(g, nombre + ' existe');
    assert.ok(await db.prepare('SELECT 1 FROM albumes WHERE id_genero = ?').get(g.id), nombre + ' tiene álbum');
  }
  for (const n of ['Rap', 'Hip Hop', 'Jazz']) assert.ok(await db.prepare('SELECT 1 FROM generos WHERE nombre = ?').get(n));
});

test('buscar por estilo: se envía la etiqueta a Jamendo (sin texto)', async () => {
  const ad = await tokenAdmin();
  const r = await api('/api/jamendo/buscar?q=&tags=HipHop', { token: ad });
  assert.equal(r.s, 200);
  assert.equal(pedidosAJamendo.at(-1).tags, 'hiphop');
  assert.equal(pedidosAJamendo.at(-1).search, undefined);
});
