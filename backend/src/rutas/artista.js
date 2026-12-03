const express = require('express');
const fs = require('fs');
const path = require('path');
const { db } = require('../db');
const config = require('../config');
const { crearError } = require('../utils/errores');
const { autenticar, requiereRol } = require('../middleware/auth');

const router = express.Router();
router.use(autenticar, requiereRol('artista', 'admin'));

const DIRECTORIO_AUDIO = config.AUDIO_DIR || path.join(__dirname, '..', '..', 'audio');
const MAXIMO_MB = 15;

router.get('/canciones', async (req, res) => {
  res.json(
    await db
      .prepare(
        `SELECT c.id_cancion id, c.titulo, c.duracion, c.reproducciones plays, a.titulo album,
                c.archivo_audio IS NOT NULL tieneAudio
           FROM canciones c JOIN albumes a USING (id_album)
          WHERE c.id_artista = ?
          ORDER BY c.id_cancion DESC`
      )
      .all(req.user.id_usuario)
  );
});

router.post('/canciones', async (req, res) => {
  const { titulo, albumId, duracion, derechos } = req.body || {};
  if (derechos !== true) throw crearError(400, 'Debes confirmar que tienes los derechos de esta canción.');
  const albumExiste = await db.prepare('SELECT 1 FROM albumes WHERE id_album = ?').get(+albumId);
  if (!String(titulo || '').trim() || !albumExiste) throw crearError(400, 'Completa el título y el álbum.');

  const segundos = Math.min(Math.max(parseInt(duracion, 10) || 200, 10), 3600);
  const r = await db
    .prepare('INSERT INTO canciones(titulo, artista, id_album, duracion, id_artista) VALUES(?,?,?,?,?)')
    .run(String(titulo).trim(), req.user.nombre, +albumId, segundos, req.user.id_usuario);
  res.status(201).json({ ok: true, id: Number(r.lastInsertRowid) });
});

router.put(
  '/canciones/:id/audio',
  express.raw({ type: ['audio/mpeg', 'audio/mp3'], limit: MAXIMO_MB + 'mb' }),
  async (req, res) => {
    const cancion = await db.prepare('SELECT * FROM canciones WHERE id_cancion = ? AND id_artista = ?').get(+req.params.id, req.user.id_usuario);
    if (!cancion) throw crearError(404, 'Canción no encontrada (solo puedes subir audio a tus canciones).');

    const datos = req.body;
    if (!Buffer.isBuffer(datos) || datos.length < 1000) throw crearError(400, `Envía un archivo MP3 (máximo ${MAXIMO_MB} MB).`);
    const esMp3 = datos.subarray(0, 3).toString('latin1') === 'ID3' || (datos[0] === 0xff && (datos[1] & 0xe0) === 0xe0);
    if (!esMp3) throw crearError(400, 'El archivo no parece un MP3 válido.');

    fs.mkdirSync(DIRECTORIO_AUDIO, { recursive: true });
    const nombre = `cancion-${cancion.id_cancion}.mp3`;
    fs.writeFileSync(path.join(DIRECTORIO_AUDIO, nombre), datos);
    await db.prepare('UPDATE canciones SET archivo_audio = ? WHERE id_cancion = ?').run(nombre, cancion.id_cancion);
    res.json({ ok: true });
  }
);

module.exports = router;
module.exports.DIRECTORIO_AUDIO = DIRECTORIO_AUDIO;
