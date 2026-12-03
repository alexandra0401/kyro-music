const express = require('express');
const { db, transaccion } = require('../db');
const { crearError, asincrono } = require('../utils/errores');
const { autenticar, requiereRol, exigirPase } = require('../middleware/auth');
const { auditar } = require('../servicios/usuarios');
const { buscarCanciones, obtenerCancion, disponibilidad, esUrlDeJamendo } = require('../servicios/jamendo');

const router = express.Router();
router.use(autenticar, requiereRol('admin'), exigirPase);

const MAXIMO_POR_IMPORTACION = 10;

router.get('/estado', async (req, res) => {
  const d = disponibilidad();
  res.json({ ok: d.ok, motivo: d.ok ? null : d.motivo });
});

router.get(
  '/buscar',
  asincrono(async (req, res) => {
    const texto = String(req.query.q || '').trim().slice(0, 80);
    const tags = String(req.query.tags || '').trim().toLowerCase().slice(0, 40);
    if (!texto && !tags) throw crearError(400, 'Escribe qué quieres buscar.');

    const canciones = await buscarCanciones({ texto, tags });
    const yaImportadas = new Set((await db.prepare("SELECT id_externo FROM canciones WHERE fuente = 'jamendo'").all()).map((f) => f.id_externo));
    res.json(
      canciones.map(({ audio, ...visibles }) => ({ ...visibles, yaImportada: yaImportadas.has(visibles.idExterno) }))
    );
  })
);

router.post(
  '/importar',
  asincrono(async (req, res) => {
    const { ids, generoId } = req.body || {};
    if (!Array.isArray(ids) || !ids.length) throw crearError(400, 'Elige al menos una canción.');
    if (ids.length > MAXIMO_POR_IMPORTACION) throw crearError(400, `Máximo ${MAXIMO_POR_IMPORTACION} canciones por vez.`);
    if (!ids.every((id) => /^\d{1,12}$/.test(String(id)))) throw crearError(400, 'Identificadores no válidos.');
    const genero = await db.prepare('SELECT * FROM generos WHERE id_genero = ?').get(+generoId);
    if (!genero) throw crearError(400, 'Elige el género donde se guardarán.');

    const cancionesJamendo = [];
    for (const id of [...new Set(ids.map(String))]) {
      const c = await obtenerCancion(id);
      if (c && c.titulo && esUrlDeJamendo(c.audio)) cancionesJamendo.push(c);
    }

    let importadas = 0;
    let omitidas = 0;
    await transaccion(async () => {
      for (const c of cancionesJamendo) {
        if (await db.prepare("SELECT 1 FROM canciones WHERE fuente = 'jamendo' AND id_externo = ?").get(c.idExterno)) {
          omitidas++;
          continue;
        }
        const tituloAlbum = c.album || 'Jamendo';
        const album =
          await db.prepare('SELECT id_album FROM albumes WHERE id_genero = ? AND titulo = ?').get(genero.id_genero, tituloAlbum) ||
          { id_album: (await db.prepare('INSERT INTO albumes(id_genero, titulo) VALUES(?,?)').run(genero.id_genero, tituloAlbum)).lastInsertRowid };

        await db.prepare(
          `INSERT INTO canciones(id_album, titulo, artista, duracion, fuente, id_externo, url_audio_externa, enlace_externo)
           VALUES(?,?,?,?,?,?,?,?)`
        ).run(album.id_album, c.titulo, c.artista || 'Artista de Jamendo', c.duracion || 200, 'jamendo', c.idExterno, c.audio, c.enlace);
        importadas++;
      }
    });

    await auditar(req.user.id_usuario, 'JAMENDO', `${importadas} importadas, ${omitidas} omitidas (género ${genero.nombre})`);
    res.status(201).json({ importadas, omitidas, noEncontradas: new Set(ids.map(String)).size - cancionesJamendo.length });
  })
);

module.exports = router;
