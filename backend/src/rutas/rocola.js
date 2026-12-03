const express = require('express');
const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');
const jwt = require('jsonwebtoken');
const { db, transaccion, moverMonedas, configuracion } = require('../db');
const config = require('../config');
const { crearError } = require('../utils/errores');
const { esUrlDeJamendo } = require('../servicios/jamendo');
const { autenticar } = require('../middleware/auth');
const { buscarUsuario } = require('../servicios/usuarios');
const { generarWav } = require('../servicios/audio');
const { DIRECTORIO_AUDIO } = require('./artista');

const router = express.Router();

const MINUTOS_VIGENCIA_ENLACE = 15;

router.post('/reproducir', autenticar, async (req, res) => {
  const { cancionId, clave } = req.body || {};
  const idUsuario = req.user.id_usuario;

  if (typeof clave !== 'string' || clave.length < 8 || clave.length > 80) {
    throw crearError(400, 'Falta la clave de la operación.');
  }
  const referencia = `play:${idUsuario}:${clave}`;

  const resultado = await transaccion(async () => {
    const yaPagada = await db.prepare('SELECT * FROM reproducciones WHERE referencia = ?').get(referencia);
    if (yaPagada) return { reproduccion: yaPagada, repetido: true };

    const cancion = await db.prepare('SELECT * FROM canciones WHERE id_cancion = ?').get(+cancionId);
    if (!cancion) throw crearError(404, 'La canción no existe.');

    await moverMonedas(idUsuario, -(await configuracion()).costo_cancion, 'REPRODUCCION', 'Canción: ' + cancion.titulo, referencia);
    const insertada = await db
      .prepare('INSERT INTO reproducciones(id_usuario, id_cancion, referencia) VALUES(?,?,?)')
      .run(idUsuario, cancion.id_cancion, referencia);
    await db.prepare('UPDATE canciones SET reproducciones = reproducciones + 1 WHERE id_cancion = ?').run(cancion.id_cancion);

    return { reproduccion: { id: insertada.lastInsertRowid, id_cancion: cancion.id_cancion }, repetido: false };
  });

  const enlace = jwt.sign(
    { pid: resultado.reproduccion.id, uid: idUsuario, cid: resultado.reproduccion.id_cancion },
    config.JWT_SECRET,
    { expiresIn: `${MINUTOS_VIGENCIA_ENLACE}m` }
  );

  res.json({
    ok: true,
    repetido: resultado.repetido,
    saldo: (await buscarUsuario(idUsuario)).saldo_monedas,
    streamUrl: `/api/stream?t=${enlace}`,
  });
});

async function entregarAudioExterno(req, res, cancion) {
  if (!esUrlDeJamendo(cancion.url_audio_externa)) throw crearError(502, 'Fuente de audio no permitida.');

  const control = new AbortController();
  const limite = setTimeout(() => control.abort(), 15000);
  let origen;
  try {
    origen = await fetch(cancion.url_audio_externa, {
      headers: req.headers.range ? { range: req.headers.range } : {},
      signal: control.signal,
    });
  } catch {
    throw crearError(502, 'La fuente de audio no respondió. Intenta de nuevo.');
  } finally {
    clearTimeout(limite);
  }
  if (!origen.ok || !origen.body) throw crearError(502, 'La fuente de audio no respondió. Intenta de nuevo.');

  res.status(origen.status);
  res.type(origen.headers.get('content-type') || 'audio/mpeg');
  for (const cabecera of ['content-length', 'content-range', 'accept-ranges']) {
    const valor = origen.headers.get(cabecera);
    if (valor) res.set(cabecera, valor);
  }
  res.on('close', () => control.abort());
  Readable.fromWeb(origen.body).on('error', () => res.destroy()).pipe(res);
}

router.get('/stream', async (req, res, next) => {
  let cancion;
  try {
    const permiso = jwt.verify(String(req.query.t || ''), config.JWT_SECRET);
    cancion = await db.prepare('SELECT * FROM canciones WHERE id_cancion = ?').get(permiso.cid);
    const pagada = await db.prepare('SELECT 1 FROM reproducciones WHERE id = ? AND id_usuario = ?').get(permiso.pid, permiso.uid);
    if (!cancion || !pagada) throw new Error('no pagada');
  } catch {
    return res.status(403).json({ error: 'Reproducción no pagada o enlace vencido.' });
  }

  try {
    if (cancion.url_audio_externa) return await entregarAudioExterno(req, res, cancion);

    const archivo = cancion.archivo_audio && path.join(DIRECTORIO_AUDIO, path.basename(cancion.archivo_audio));
    if (archivo && fs.existsSync(archivo)) return res.type('audio/mpeg').sendFile(archivo);

    res.type('audio/wav').send(generarWav(cancion));
  } catch (error) {
    if (res.headersSent) return res.destroy();
    next(error);
  }
});

module.exports = router;
