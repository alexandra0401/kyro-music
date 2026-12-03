const express = require('express');
const { db } = require('../db');
const { autenticar } = require('../middleware/auth');

const router = express.Router();

const CONSULTA_CANCIONES = `
  SELECT c.id_cancion      id,
         c.titulo          titulo,
         c.artista         artista,
         c.duracion        duracion,
         c.reproducciones  plays,
         a.id_album        idAlbum,
         a.titulo          album,
         g.id_genero       idGenero,
         g.nombre          genero,
         g.color           color,
         c.fuente          fuente,
         c.enlace_externo  enlaceExterno
    FROM canciones c
    JOIN albumes a USING (id_album)
    JOIN generos g USING (id_genero)`;

router.get('/catalogo', autenticar, async (req, res) => {
  const generos = await db
    .prepare(
      `SELECT id_genero id, nombre, color,
              (SELECT COUNT(*) FROM albumes WHERE id_genero = generos.id_genero) albumes
         FROM generos`
    )
    .all();
  const canciones = await db.prepare(CONSULTA_CANCIONES + ' ORDER BY c.titulo').all();
  const albumes = await db
    .prepare(
      `SELECT a.id_album id, a.titulo, g.color, g.nombre genero
         FROM albumes a
         JOIN generos g USING (id_genero)`
    )
    .all();
  res.json({ generos, canciones, albumes });
});

router.get('/furor', autenticar, async (req, res) => {
  res.json(await db.prepare(CONSULTA_CANCIONES + ' ORDER BY c.reproducciones DESC, c.titulo LIMIT 10').all());
});

router.get('/buscar', autenticar, async (req, res) => {
  const texto = String(req.query.q || '').trim().replace(/[%_|]/g, (c) => '|' + c);
  const patron = '%' + texto + '%';
  const resultados = await db
    .prepare(
      CONSULTA_CANCIONES +
        ` WHERE c.titulo  LIKE ? ESCAPE '|'
             OR c.artista LIKE ? ESCAPE '|'
             OR a.titulo  LIKE ? ESCAPE '|'
          LIMIT 30`
    )
    .all(patron, patron, patron);
  res.json(resultados);
});

router.get('/paquetes', autenticar, async (req, res) => {
  res.json(await db.prepare('SELECT id, monedas, precio_cop precio FROM paquetes').all());
});

module.exports = router;
