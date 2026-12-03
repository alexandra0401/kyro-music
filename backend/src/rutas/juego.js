const express = require('express');
const crypto = require('crypto');
const { db, transaccion, moverMonedas, configuracion } = require('../db');
const { crearError } = require('../utils/errores');
const { hoy, mezclar } = require('../utils/ayudas');
const { autenticar } = require('../middleware/auth');
const { buscarUsuario } = require('../servicios/usuarios');

const router = express.Router();

const DIBUJOS = ['🎸', '🎤', '🎧', '🎹', '🥁', '🎷', '🎺', '💿'];
const PAREJAS_POR_NIVEL = { facil: 4, medio: 6, dificil: 8 };

router.post('/iniciar', autenticar, async (req, res) => {
  const nivel = req.body?.nivel;
  const parejas = PAREJAS_POR_NIVEL[nivel];
  if (!parejas) throw crearError(400, 'Nivel no válido.');

  const elegidas = mezclar([...DIBUJOS]).slice(0, parejas);
  const tablero = mezclar([...elegidas, ...elegidas]);

  const id = crypto.randomUUID();
  await db.prepare('INSERT INTO partidas(id, id_usuario, nivel, tablero, encontradas, inicio) VALUES(?,?,?,?,?,?)').run(
    id,
    req.user.id_usuario,
    nivel,
    JSON.stringify(tablero),
    '[]',
    Date.now()
  );

  res.json({ id, cartas: parejas * 2, nivel });
});

router.post('/:id/voltear', autenticar, async (req, res) => {
  const indice = req.body?.indice;
  res.json(await transaccion(async () => voltearCarta(req.user.id_usuario, req.params.id, indice)));
});

async function voltearCarta(idUsuario, idPartida, indice) {
  const partida = await db.prepare('SELECT * FROM partidas WHERE id = ? AND id_usuario = ?').get(idPartida, idUsuario);
  if (!partida || partida.estado !== 'EN_CURSO') throw crearError(400, 'Partida no válida.');

  const tablero = JSON.parse(partida.tablero);
  const encontradas = JSON.parse(partida.encontradas);

  const indiceValido = Number.isInteger(indice) && indice >= 0 && indice < tablero.length;
  if (!indiceValido || encontradas.includes(indice) || indice === partida.abierta) {
    throw crearError(400, 'Carta no válida.');
  }

  if (partida.abierta === null) {
    await db.prepare('UPDATE partidas SET abierta = ? WHERE id = ?').run(indice, partida.id);
    return { cara: tablero[indice], coincide: null };
  }

  const primera = partida.abierta;
  const intentos = partida.intentos + 1;

  if (tablero[primera] !== tablero[indice]) {
    await db.prepare('UPDATE partidas SET abierta = NULL, intentos = ? WHERE id = ?').run(intentos, partida.id);
    return { cara: tablero[indice], coincide: false, anterior: tablero[primera], intentos };
  }

  encontradas.push(primera, indice);
  const quedanCartas = encontradas.length < tablero.length;
  if (quedanCartas) {
    await db.prepare('UPDATE partidas SET abierta = NULL, intentos = ?, encontradas = ? WHERE id = ?').run(
      intentos,
      JSON.stringify(encontradas),
      partida.id
    );
    return { cara: tablero[indice], coincide: true, intentos };
  }

  return terminarPartida(partida, tablero, encontradas, intentos, indice);
}

async function terminarPartida(partida, tablero, encontradas, intentos, indice) {
  const idUsuario = partida.id_usuario;
  const ajustes = await configuracion();
  const segundos = Math.round((Date.now() - partida.inicio) / 1000);
  const parejas = tablero.length / 2;

  let premio = ajustes['premio_' + partida.nivel];
  let explicacion = `Nivel ${partida.nivel}: ${premio} monedas base`;
  if (partida.nivel !== 'facil') {
    if (intentos <= parejas * 1.5) {
      premio++;
      explicacion += ` +1 por pocos intentos (${intentos})`;
    }
    if (segundos <= parejas * 8) {
      premio++;
      explicacion += ` +1 por rapidez (${segundos} s)`;
    }
  }

  const fila = await db.prepare('SELECT monedas FROM ganancias_juego WHERE id_usuario = ? AND fecha = ?').get(idUsuario, hoy());
  const ganadoHoy = fila ? fila.monedas : 0;
  const acreditado = Math.min(premio, Math.max(0, ajustes.tope_diario - ganadoHoy));

  if (acreditado > 0) {
    await moverMonedas(idUsuario, acreditado, 'JUEGO', 'Memory Match ' + partida.nivel, 'game:' + partida.id);
    await db.prepare(
      `INSERT INTO ganancias_juego VALUES(?,?,?)
       ON DUPLICATE KEY UPDATE monedas = monedas + VALUES(monedas)`
    ).run(idUsuario, hoy(), acreditado);
  }

  await db.prepare("UPDATE partidas SET estado = 'GANADA', abierta = NULL, intentos = ?, encontradas = ?, premio = ? WHERE id = ?").run(
    intentos,
    JSON.stringify(encontradas),
    acreditado,
    partida.id
  );

  const topeAlcanzado = acreditado < premio;
  return {
    cara: tablero[indice],
    coincide: true,
    intentos,
    terminada: true,
    premio: acreditado,
    topeAlcanzado,
    explicacion: explicacion + (topeAlcanzado ? '. Se aplicó el tope diario.' : ''),
    saldo: (await buscarUsuario(idUsuario)).saldo_monedas,
  };
}

router.get('/estado', autenticar, async (req, res) => {
  const ajustes = await configuracion();
  const fila = await db.prepare('SELECT monedas FROM ganancias_juego WHERE id_usuario = ? AND fecha = ?').get(req.user.id_usuario, hoy());
  res.json({
    ganadoHoy: fila ? fila.monedas : 0,
    tope: ajustes.tope_diario,
    premios: { facil: ajustes.premio_facil, medio: ajustes.premio_medio, dificil: ajustes.premio_dificil },
  });
});

module.exports = router;
