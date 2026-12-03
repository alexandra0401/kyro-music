const config = require('../config');

function limitar({ ventanaMs = 15 * 60 * 1000, max = config.LIMITE_AUTH } = {}) {
  const golpes = new Map();

  setInterval(() => {
    const ahora = Date.now();
    for (const [ip, e] of golpes) if (e.hasta < ahora) golpes.delete(ip);
  }, ventanaMs).unref();

  return (req, res, next) => {
    const ahora = Date.now();
    const entrada = golpes.get(req.ip);
    if (!entrada || entrada.hasta < ahora) {
      golpes.set(req.ip, { n: 1, hasta: ahora + ventanaMs });
      return next();
    }
    entrada.n += 1;
    if (entrada.n > max) {
      res.set('Retry-After', String(Math.ceil((entrada.hasta - ahora) / 1000)));
      return res.status(429).json({ error: 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.' });
    }
    next();
  };
}

module.exports = { limitar };
