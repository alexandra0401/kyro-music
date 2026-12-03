process.env.DB_NAME = 'kyro_test_api';
process.env.DB_REINICIAR = '1';
process.env.LIMITE_AUTH = '100000';
process.env.DEV_MODE = '1';
process.env.GOOGLE_CLIENT_ID = 'cliente-de-prueba';
process.env.PASARELA = 'sandbox';
const fs = require('fs');
const os = require('os');
const path = require('path');
process.env.AUDIO_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'kyro-audio-'));

const test = require('node:test');
const assert = require('node:assert');
const app = require('../src/app');
const { db } = require('../src/db');
const google = require('../src/servicios/google');

let servidor, BASE;
async function api(ruta, { metodo, body, token, cabeceras = {}, crudo } = {}) {
  const r = await fetch(BASE + ruta, {
    method: metodo || (body || crudo ? 'POST' : 'GET'),
    headers: { ...(crudo ? {} : { 'content-type': 'application/json' }), ...(token ? { authorization: 'Bearer ' + token } : {}), ...(pases.get(token) ? { 'x-pase-admin': pases.get(token) } : {}), ...cabeceras },
    body: crudo || (body && JSON.stringify(body)),
  });
  return { s: r.status, j: await r.json().catch(() => null) };
}
test.before(async () => { await require('../src/db').iniciar(); return new Promise((listo) => { servidor = app.listen(0, () => { BASE = 'http://127.0.0.1:' + servidor.address().port; listo(); }); }); });
test.after(async () => { servidor.close(); servidor.closeAllConnections?.(); await require('../src/db').db.cerrar(); });

const CLAVE = 'Clave#2026';
const registrar = (nombre, correo, celular, extra = {}) =>
  api('/api/auth/registro', { body: { nombre, correo, celular, password: CLAVE, ...extra } });
const entrar = async (identificador, password = CLAVE) => (await api('/api/auth/login', { body: { identificador, password } })).j;
const pases = new Map();
const tokenAdmin = async () => {
  const token = (await entrar('admin@kyro.com', 'Admin#2026')).token;
  const r = await api('/api/admin/desbloquear', { body: { codigo: require('../src/config').CODIGO_ADMIN }, token });
  pases.set(token, r.j.pase);
  return token;
};

let contadorCelular = 0;
async function crearConRol(rol, n) {
  const r = await registrar('Persona ' + rol, `${rol}${n || ''}@kyro.com`, '317000' + String(1000 + contadorCelular++));
  assert.equal(r.s, 201, JSON.stringify(r.j));
  const ad = await tokenAdmin();
  if (rol !== 'oyente') assert.equal((await api(`/api/admin/usuarios/${r.j.usuario.id}/rol`, { metodo: 'PUT', body: { rol }, token: ad })).s, 200);
  return { id: r.j.usuario.id, token: r.j.token };
}

let tk;
const mail = 'ana@kyro.com';
const cel = '3001112233';

test('registro: pide celular, da 20 monedas una vez, guarda bcrypt y rechaza duplicados', async () => {
  assert.equal((await api('/api/auth/registro', { body: { nombre: 'Ana', correo: mail, password: CLAVE } })).s, 400, 'sin celular');
  assert.equal((await registrar('Ana', mail, '12345')).s, 400, 'celular inválido');
  let r = await registrar('Ana', mail, cel);
  assert.equal(r.s, 201);
  assert.equal(r.j.usuario.saldo, 20);
  assert.equal(r.j.usuario.rol, 'oyente');
  tk = r.j.token;
  assert.match((await db.prepare('SELECT password_hash h FROM usuarios WHERE correo=?').get(mail)).h, /^\$2[aby]\$/);
  assert.equal((await registrar('Ana', mail, '3009998877')).s, 409, 'correo repetido');
  assert.equal((await registrar('Otra', 'otra@kyro.com', '+57 300 111 2233')).s, 409, 'celular repetido (aunque venga con +57)');
  assert.equal((await registrar('X', 'juan@', '3001230000')).s, 400, 'correo mal escrito');
});

test('login con correo o con celular; no repite la bienvenida', async () => {
  assert.equal((await entrar(mail)).usuario.saldo, 20);
  assert.equal((await entrar(cel)).usuario.saldo, 20, 'con celular');
  assert.equal((await entrar('+57 300-111-2233')).usuario.saldo, 20, 'celular con formato');
  assert.equal((await api('/api/auth/login', { body: { correo: mail, password: CLAVE } })).s, 200, 'campo antiguo "correo" sigue sirviendo');
  assert.equal((await api('/api/auth/login', { body: { identificador: mail, password: 'mala' } })).s, 401);
  assert.equal((await api('/api/auth/login', { body: { identificador: '3999999999', password: CLAVE } })).s, 401);
});

test('número de cuenta: se guarda cifrado, nunca completo en las respuestas', async () => {
  const r = await registrar('Beto', 'beto@kyro.com', '3012223344', { cuenta: '0123456789' });
  assert.equal(r.s, 201);
  assert.equal(r.j.usuario.cuenta, '•••• 6789');
  const fila = await db.prepare('SELECT cuenta_cifrada c FROM usuarios WHERE correo=?').get('beto@kyro.com');
  assert.ok(fila.c && !fila.c.includes('0123456789'), 'no está en claro');
  assert.ok(!JSON.stringify(r.j).includes('0123456789'));
  assert.equal((await registrar('Cy', 'cy@kyro.com', '3012223355', { cuenta: '12ab' })).s, 400);
  const p = await api('/api/perfil', { metodo: 'PUT', token: r.j.token, body: { celular: '3015556677', cuenta: '9988776655' } });
  assert.equal(p.j.usuario.celular, '3015556677');
  assert.equal(p.j.usuario.cuenta, '•••• 6655');
  assert.equal((await api('/api/perfil', { metodo: 'PUT', token: r.j.token, body: { celular: cel } })).s, 409, 'celular de otra cuenta');
});

test('moneda diaria al día siguiente', async () => {
  await db.prepare("UPDATE usuarios SET ultimo_bono='2000-01-01' WHERE correo=?").run(mail);
  const r = await entrar(mail);
  assert.equal(r.usuario.saldo, 21);
  tk = r.token;
});

test('cobro idempotente: doble envío cobra una sola vez', async () => {
  const body = { cancionId: 1, clave: 'clave-unica-123' };
  const a = await api('/api/reproducir', { body, token: tk });
  const c = await api('/api/reproducir', { body, token: tk });
  assert.equal(a.j.saldo, 20);
  assert.equal(c.j.saldo, 20);
  assert.equal(c.j.repetido, true);
  assert.equal((await fetch(BASE + a.j.streamUrl)).status, 200);
  assert.equal((await fetch(BASE + '/api/stream?t=falso')).status, 403);
});

test('saldo 0 no cobra ni reproduce (402) y nunca queda negativo', async () => {
  await db.prepare('UPDATE usuarios SET saldo_monedas=0 WHERE correo=?').run(mail);
  const r = await api('/api/reproducir', { body: { cancionId: 2, clave: 'otra-clave-456' }, token: tk });
  assert.equal(r.s, 402);
  assert.deepEqual(r.j.opciones, ['arena', 'recarga']);
  assert.equal((await db.prepare('SELECT saldo_monedas s FROM usuarios WHERE correo=?').get(mail)).s, 0);
});

test('token alterado, oyente sin acceso a rutas del personal, y logout', async () => {
  assert.equal((await api('/api/yo', { token: tk.slice(0, -3) + 'abc' })).s, 401);
  for (const ruta of ['/api/admin/config', '/api/admin/usuarios', '/api/admin/economia', '/api/admin/pagos', '/api/admin/auditoria', '/api/artista/canciones']) {
    assert.equal((await api(ruta, { token: tk })).s, 403, ruta);
  }
  await api('/api/auth/logout', { body: {}, token: tk });
  assert.equal((await api('/api/yo', { token: tk })).s, 401);
});

test('Memory Match: sin ruta para reclamar premio y el servidor acredita al ganar', async () => {
  const t = (await entrar(mail)).token;
  assert.equal((await api('/api/juego/reclamar', { body: {}, token: t })).s, 404);
  const p = (await api('/api/juego/iniciar', { body: { nivel: 'facil' }, token: t })).j;
  const tablero = JSON.parse((await db.prepare('SELECT tablero t FROM partidas WHERE id=?').get(p.id)).t);
  let ultima;
  for (const cara of new Set(tablero)) {
    const indices = tablero.map((x, i) => (x === cara ? i : -1)).filter((i) => i >= 0);
    for (const indice of indices) ultima = await api(`/api/juego/${p.id}/voltear`, { body: { indice }, token: t });
  }
  assert.equal(ultima.j.terminada, true);
  assert.equal(ultima.j.premio, 2);
  assert.equal(ultima.j.saldo, 2);
});

test('pasarela sandbox: aprobado acredita una vez, rechazado no, sin datos de tarjeta', async () => {
  const t = (await entrar(mail)).token;
  const saldo0 = (await api('/api/yo', { token: t })).j.usuario.saldo;
  const tarjeta = (numero) => ({ number: numero, exp: '12/30', cvv: '123' });
  let o = (await api('/api/pagos/checkout', { body: { paqueteId: 1 }, token: t })).j;
  assert.equal(o.sandbox, true);
  let g = await api('/sandbox-gateway/charge', { body: { ref: o.referencia, card: tarjeta('4000 0000 0000 0002') } });
  assert.equal(g.j.status, 'DECLINED');
  assert.equal((await api('/api/yo', { token: t })).j.usuario.saldo, saldo0);
  o = (await api('/api/pagos/checkout', { body: { paqueteId: 1 }, token: t })).j;
  g = await api('/sandbox-gateway/charge', { body: { ref: o.referencia, card: tarjeta('4242424242424242') } });
  assert.equal(g.j.status, 'APPROVED');
  assert.equal((await api('/api/yo', { token: t })).j.usuario.saldo, saldo0 + 10);
  assert.equal((await api('/sandbox-gateway/charge', { body: { ref: o.referencia, card: tarjeta('4242424242424242') } })).s, 404, 'no se paga dos veces');
  assert.equal((await api('/api/pagos/webhook', { body: { ref: o.referencia, status: 'APPROVED' } })).s, 401, 'webhook sin firma');
  assert.ok(!JSON.stringify(await db.prepare('SELECT * FROM pagos').all()).includes('4242'));
});

test('pasarela sandbox: Nequi y PSE aprueban/rechazan y acreditan una sola vez', async () => {
  const t = (await entrar(mail)).token;
  const s0 = (await api('/api/yo', { token: t })).j.usuario.saldo;
  const orden = async () => (await api('/api/pagos/checkout', { body: { paqueteId: 2 }, token: t })).j;
  const cobrar = (ref, x) => api('/sandbox-gateway/charge', { body: { ref, ...x } });
  let o = await orden();
  assert.equal((await cobrar(o.referencia, { metodo: 'NEQUI', nequi: { celular: '3000000000' } })).j.status, 'DECLINED');
  o = await orden();
  assert.equal((await cobrar(o.referencia, { metodo: 'NEQUI', nequi: { celular: '12345' } })).s, 400);
  assert.equal((await cobrar(o.referencia, { metodo: 'NEQUI', nequi: { celular: '3001234567' } })).j.status, 'APPROVED');
  assert.equal((await api('/api/yo', { token: t })).j.usuario.saldo, s0 + 25);
  o = await orden();
  const pse = (banco) => ({ metodo: 'PSE', pse: { banco, tipoPersona: 'PN', documento: '1012345678' } });
  assert.equal((await cobrar(o.referencia, pse('BANCO_CANCEL'))).j.status, 'DECLINED');
  o = await orden();
  assert.equal((await cobrar(o.referencia, pse('BANCO_OK'))).j.status, 'APPROVED');
  assert.equal((await api('/api/yo', { token: t })).j.usuario.saldo, s0 + 50);
  assert.equal((await db.prepare('SELECT metodo m FROM pagos WHERE referencia=?').get(o.referencia)).m, 'PSE');
  assert.ok(!JSON.stringify(await db.prepare('SELECT * FROM pagos').all()).match(/3001234567|1012345678/));
});

test('administración: tope configurable, búsqueda segura y registro de actividad', async () => {
  const ad = await tokenAdmin();
  assert.equal((await api('/api/admin/config', { metodo: 'PUT', body: { tope_diario: 3 }, token: ad })).j.tope_diario, 3);
  assert.equal((await api('/api/buscar?q=' + encodeURIComponent("' OR 1=1 --"), { token: ad })).j.length, 0);
  assert.equal((await api('/api/buscar?q=Blind', { token: ad })).j.length, 1);
  const log = (await api('/api/admin/auditoria', { token: ad })).j;
  assert.ok(log.some((x) => x.accion === 'CONFIG' && x.detalle.includes('tope_diario')));
});

test('roles: cada rol puede solo lo suyo', async () => {
  const soporte = await crearConRol('soporte', 1);
  const finanzas = await crearConRol('finanzas', 1);
  const artista = await crearConRol('artista', 1);
  const oyente = await crearConRol('oyente', 1);
  const objetivo = oyente.id;
  const estado = async (rol, ruta, extra = {}) => (await api(ruta, { token: rol.token, ...extra })).s;

  const lista = (await api('/api/admin/usuarios', { token: soporte.token })).j;
  assert.ok(lista.every((u) => u.cuenta === null), 'soporte no ve cuentas');
  assert.ok(lista.some((u) => u.celular), 'soporte ve celulares');
  assert.equal(await estado(soporte, '/api/admin/economia'), 403);
  assert.equal(await estado(soporte, '/api/admin/pagos'), 403);
  assert.equal(await estado(soporte, '/api/admin/config', { metodo: 'PUT', body: { tope_diario: 99 } }), 403);
  assert.equal(await estado(soporte, `/api/admin/usuarios/${objetivo}/rol`, { metodo: 'PUT', body: { rol: 'admin' } }), 403);
  assert.equal(await estado(soporte, `/api/admin/usuarios/${objetivo}`, { metodo: 'PATCH', body: { activo: false } }), 200);
  assert.equal((await api('/api/yo', { token: oyente.token })).s, 401, 'un suspendido pierde la sesión al instante');
  assert.equal(await estado(soporte, `/api/admin/usuarios/${objetivo}`, { metodo: 'PATCH', body: { activo: true } }), 200);
  assert.equal(await estado(soporte, `/api/admin/usuarios/${finanzas.id}`, { metodo: 'PATCH', body: { activo: false } }), 403, 'soporte no toca al personal');
  assert.equal(await estado(soporte, '/api/artista/canciones'), 403);

  assert.equal(await estado(finanzas, '/api/admin/economia'), 200);
  assert.equal(await estado(finanzas, '/api/admin/pagos'), 200);
  assert.equal(await estado(finanzas, '/api/admin/usuarios'), 200);
  assert.equal(await estado(finanzas, `/api/admin/usuarios/${objetivo}`, { metodo: 'PATCH', body: { activo: false } }), 403);
  assert.equal(await estado(finanzas, '/api/admin/auditoria'), 403);
  assert.equal(await estado(finanzas, `/api/admin/usuarios/${objetivo}/rol`, { metodo: 'PUT', body: { rol: 'admin' } }), 403);

  assert.equal(await estado(artista, '/api/artista/canciones'), 200);
  assert.equal(await estado(artista, '/api/admin/usuarios'), 403);
  assert.equal(await estado(artista, '/api/admin/canciones', { body: { titulo: 'x', artista: 'y', albumId: 1 } }), 403);

  const ad = await tokenAdmin();
  const yoAdmin = (await api('/api/yo', { token: ad })).j.usuario.id;
  assert.equal((await api(`/api/admin/usuarios/${yoAdmin}/rol`, { metodo: 'PUT', body: { rol: 'oyente' }, token: ad })).s, 400);
  assert.equal((await api(`/api/admin/usuarios/${objetivo}/rol`, { metodo: 'PUT', body: { rol: 'superman' }, token: ad })).s, 400);
  assert.equal((await api(`/api/admin/usuarios/${objetivo}`, { metodo: 'PATCH', body: { activo: false }, token: ad })).s, 200);
  await api(`/api/admin/usuarios/${objetivo}`, { metodo: 'PATCH', body: { activo: true }, token: ad });
  assert.ok((await api('/api/admin/auditoria', { token: ad })).j.some((x) => x.accion === 'ROL'));

  assert.equal((await api(`/api/admin/usuarios/${artista.id}/rol`, { metodo: 'PUT', body: { rol: 'oyente' }, token: ad })).s, 200);
  assert.equal(await estado(artista, '/api/artista/canciones'), 403);

  const conCuenta = (await db.prepare("SELECT id_usuario id FROM usuarios WHERE correo='beto@kyro.com'").get()).id;
  assert.equal((await api(`/api/admin/usuarios/${conCuenta}/cuenta`, { token: finanzas.token })).j.cuenta, '9988776655');
  assert.equal((await api(`/api/admin/usuarios/${conCuenta}/cuenta`, { token: soporte.token })).s, 403);
  assert.ok((await api('/api/admin/auditoria', { token: ad })).j.some((x) => x.accion === 'VER_CUENTA'));
});

test('artista: crea canciones propias, sube su MP3 y esa es la que suena', async () => {
  const artista = await crearConRol('artista', 2);
  const otro = await crearConRol('artista', 3);
  const album = (await db.prepare('SELECT id_album a FROM albumes LIMIT 1').get()).a;
  assert.equal((await api('/api/artista/canciones', { body: { titulo: 'Mía', albumId: album }, token: artista.token })).s, 400, 'sin declarar derechos');
  const c = await api('/api/artista/canciones', { body: { titulo: 'Mía', albumId: album, duracion: 180, derechos: true }, token: artista.token });
  assert.equal(c.s, 201);
  assert.equal((await db.prepare('SELECT artista a FROM canciones WHERE id_cancion=?').get(c.j.id)).a, 'Persona artista', 'queda a su nombre');

  const mp3 = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(2000, 7)]);
  const subir = (token, cuerpo, tipo = 'audio/mpeg') => api(`/api/artista/canciones/${c.j.id}/audio`, { metodo: 'PUT', token, crudo: cuerpo, cabeceras: { 'content-type': tipo } });
  assert.equal((await subir(otro.token, mp3)).s, 404, 'otro artista no puede');
  assert.equal((await subir(artista.token, Buffer.alloc(2000, 1))).s, 400, 'no es un MP3');
  assert.equal((await subir(artista.token, mp3, 'text/plain')).s, 400);
  assert.equal((await subir(artista.token, mp3)).s, 200);

  const oyente = (await entrar('beto@kyro.com' )) ;
  const play = await api('/api/reproducir', { body: { cancionId: c.j.id, clave: 'artista-clave-1' }, token: oyente.token });
  const audio = Buffer.from(await (await fetch(BASE + play.j.streamUrl)).arrayBuffer());
  assert.ok(audio.equals(mp3));
  const propias = (await api('/api/artista/canciones', { token: artista.token })).j;
  assert.equal(propias.length, 1);
  assert.equal(propias[0].plays, 1);
  assert.equal(propias[0].tieneAudio, 1);
});

test('Google: crea cuenta, vincula por correo, no confía en tokens ajenos', async () => {
  const original = google.verificarCredencial;
  try {
    google.verificarCredencial = async (c) => {
      if (c === 'nuevo-usuario-google-credencial') return { sub: 'g-111', correo: 'lucia@gmail.com', nombre: 'Lucía' };
      if (c === 'usuario-existente-credencial-xx') return { sub: 'g-222', correo: mail, nombre: 'Ana G' };
      throw Object.assign(new Error('No verificable'), { status: 401 });
    };
    let r = await api('/api/auth/google', { body: { credential: 'nuevo-usuario-google-credencial' } });
    assert.equal(r.s, 200);
    assert.equal(r.j.usuario.saldo, 20);
    assert.equal(r.j.usuario.celular, null, 'el celular se pide después');
    assert.equal(r.j.usuario.conGoogle, true);
    r = await api('/api/auth/google', { body: { credential: 'nuevo-usuario-google-credencial' } });
    assert.equal(r.j.usuario.saldo, 20);
    assert.equal((await db.prepare("SELECT COUNT(*) n FROM usuarios WHERE correo='lucia@gmail.com'").get()).n, 1);
    assert.equal((await api('/api/auth/login', { body: { identificador: 'lucia@gmail.com', password: '' } })).s, 401);
    const p = await api('/api/perfil', { metodo: 'PUT', token: r.j.token, body: { celular: '3024445566' } });
    assert.equal(p.j.usuario.celular, '3024445566');
    r = await api('/api/auth/google', { body: { credential: 'usuario-existente-credencial-xx' } });
    assert.equal(r.s, 200);
    assert.equal(r.j.usuario.correo, mail);
    assert.equal((await db.prepare('SELECT google_sub g FROM usuarios WHERE correo=?').get(mail)).g, 'g-222');
    assert.equal((await api('/api/auth/google', { body: { credential: 'falsa-falsa-falsa-falsa-falsa' } })).s, 401);
    await db.prepare("UPDATE usuarios SET activo=0 WHERE correo='lucia@gmail.com'").run();
    assert.equal((await api('/api/auth/google', { body: { credential: 'nuevo-usuario-google-credencial' } })).s, 401);
  } finally {
    google.verificarCredencial = original;
  }
  assert.equal((await api('/api/auth/config')).j.googleClientId, 'cliente-de-prueba');
});

test('Google: la verificación real exige el Client ID correcto (aud) y correo verificado', async () => {
  const fetchOriginal = global.fetch;
  const respuesta = (datos, ok = true) => async (url) => (String(url).includes('oauth2.googleapis.com') ? { ok, json: async () => datos } : fetchOriginal(url));
  const valido = { aud: 'cliente-de-prueba', iss: 'https://accounts.google.com', email_verified: 'true', sub: '1', email: 'A@B.com', name: 'A', exp: String(Math.floor(Date.now() / 1000) + 600) };
  try {
    global.fetch = respuesta(valido);
    assert.deepEqual(await google.verificarCredencial('x'.repeat(30)), { sub: '1', correo: 'a@b.com', nombre: 'A' });
    for (const malo of [{ aud: 'otra-app' }, { email_verified: 'false' }, { iss: 'https://evil.com' }, { exp: '1' }]) {
      global.fetch = respuesta({ ...valido, ...malo });
      await assert.rejects(google.verificarCredencial('x'.repeat(30)), (e) => e.status === 401);
    }
    global.fetch = respuesta({}, false);
    await assert.rejects(google.verificarCredencial('x'.repeat(30)), (e) => e.status === 401);
  } finally {
    global.fetch = fetchOriginal;
  }
});

test('recuperar contraseña: el enlace sirve una vez y cambia la clave', async () => {
  const r = await api('/api/auth/olvide', { body: { correo: mail } });
  assert.ok(r.j.devToken, 'modo desarrollo devuelve el token');
  const sinCuenta = await api('/api/auth/olvide', { body: { correo: 'noexiste@kyro.com' } });
  assert.equal(sinCuenta.s, 404, 'un correo sin cuenta recibe aviso claro');
  assert.equal(sinCuenta.j.error, 'Esta cuenta no está registrada en Kyro.');
  assert.equal((await api('/api/auth/reset', { body: { token: r.j.devToken, password: 'corta' } })).s, 400);
  assert.equal((await api('/api/auth/reset', { body: { token: r.j.devToken, password: 'NuevaClave#1' } })).s, 200);
  assert.equal((await api('/api/auth/reset', { body: { token: r.j.devToken, password: 'OtraClave#22' } })).s, 400, 'un solo uso');
  assert.equal((await api('/api/auth/login', { body: { identificador: mail, password: CLAVE } })).s, 401);
  assert.equal((await api('/api/auth/login', { body: { identificador: mail, password: 'NuevaClave#1' } })).s, 200);
});

test('cifrado de cuenta: ida y vuelta, y el texto cifrado cambia siempre', () => {
  const { cifrar, descifrar, normalizarCelular } = require('../src/utils/ayudas');
  const a = cifrar('123456789');
  assert.notEqual(a, cifrar('123456789'));
  assert.equal(descifrar(a), '123456789');
  assert.throws(() => descifrar(a.slice(0, -4) + 'AAAA'), 'detecta alteraciones');
  assert.equal(normalizarCelular('+57 (300) 123-4567'), '3001234567');
  assert.equal(normalizarCelular('2001234567'), null);
});

test('perfil: estadísticas propias y requiere sesión', async () => {
  assert.equal((await api('/api/perfil')).s, 401);
  const r = await registrar('Luis Perfil', 'luis.perfil@kyro.com', '3109998877');
  assert.equal(r.s, 201);
  const p = await api('/api/perfil', { token: r.j.token });
  assert.equal(p.s, 200);
  assert.equal(p.j.canciones, 0);
  assert.equal(p.j.partidasGanadas, 0);
  assert.equal(p.j.monedasGanadas, 20, 'cuenta las 20 monedas de bienvenida');
  assert.ok(p.j.miembroDesde, 'fecha de ingreso');
});

test('roles: se elige al registrarse y soporte/finanzas/admin piden su código', async () => {
  const cfg = require('../src/config');
  const art = await registrar('Ari Artista', 'ari@correo.com', '3001110001', { rol: 'artista' });
  assert.equal(art.j.usuario.rol, 'artista');
  assert.equal((await registrar('Sol', 'sol@correo.com', '3001110002', { rol: 'soporte' })).s, 403);
  assert.equal((await registrar('Sol', 'sol@correo.com', '3001110002', { rol: 'finanzas', codigo: cfg.CODIGO_ADMIN })).s, 403);
  assert.equal((await registrar('Sol', 'sol@correo.com', '3001110002', { rol: 'superman' })).s, 400);
  assert.equal((await registrar('Sol', 'sol@correo.com', '3001110002', { rol: 'admin', codigo: 'mal' })).s, 403);
  const sol = await registrar('Sol', 'sol@correo.com', '3001110002');
  assert.equal(sol.j.usuario.rol, 'oyente');
  assert.equal((await api('/api/rol', { body: { rol: 'finanzas' }, token: sol.j.token })).s, 403);
  assert.equal((await api('/api/rol', { body: { rol: 'admin', codigo: 'mal' }, token: sol.j.token })).s, 403);
  const ad0 = await tokenAdmin();
  assert.equal((await api(`/api/admin/usuarios/${sol.j.usuario.id}/rol`, { metodo: 'PUT', body: { rol: 'soporte' }, token: ad0 })).s, 200);
  assert.equal((await api('/api/rol', { body: { rol: 'soporte' }, token: sol.j.token })).j.usuario.rol, 'soporte');
  assert.equal((await api('/api/rol', { body: { rol: 'oyente' }, token: sol.j.token })).j.usuario.rol, 'oyente');
  const adm = await registrar('Ada Admin', 'ada@correo.com', '3001110003', { rol: 'admin', codigo: cfg.CODIGO_ADMIN });
  assert.ok(adm.j.pase, 'quien se registra con el código ya entra');
  assert.equal((await api('/api/admin/usuarios', { token: adm.j.token })).s, 403, 'sin pase no entra');
  assert.equal((await api('/api/admin/usuarios', { token: adm.j.token, cabeceras: { 'x-pase-admin': adm.j.pase } })).s, 200);
  assert.equal((await api('/api/admin/desbloquear', { body: { codigo: 'mal' }, token: adm.j.token })).s, 403);
  const otro = (await api('/api/admin/desbloquear', { body: { codigo: cfg.CODIGO_ADMIN }, token: adm.j.token })).j.pase;
  assert.equal((await api('/api/admin/usuarios', { token: adm.j.token, cabeceras: { 'x-pase-admin': otro } })).s, 200);
  const tAdmin = (await entrar('admin@kyro.com', 'Admin#2026')).token;
  assert.equal((await api('/api/admin/usuarios', { token: tAdmin, cabeceras: { 'x-pase-admin': otro } })).s, 403);
  const roles = (await api('/api/auth/config')).j.roles;
  assert.equal(roles.length, 5);
  assert.equal(roles.find((r) => r.id === 'admin').requiereCodigo, true);
});
